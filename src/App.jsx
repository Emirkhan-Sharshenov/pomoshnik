import { useCallback, useEffect, useRef, useState } from "react";
import { Button, Card, Input, TextField } from "@heroui/react";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import Settings from "./components/Settings.jsx";
import { Background, Orb, SwapText, WordReveal, weatherEmoji } from "./components/Motion.jsx";
import { AlertSheet, ContactsSheet, HealthSheet, RemindersSheet, SosSheet } from "./components/Sheets.jsx";
import { DEFAULT_SETTINGS, load, save, todayStr, timeStr } from "./lib/storage.js";
import { askAI, friendlyError, imageToBase64, searchAnswer } from "./lib/ai.js";
import { onSpeakingChange, speak, startListening, stopSpeaking, speechInputSupported } from "./lib/speech.js";
import { notifyChildren, sendTelegram } from "./lib/telegram.js";
import { getWeather, weatherForAI } from "./lib/weather.js";
import { describeReminders, dueReminders, newId, nextReminder, normalizeTime } from "./lib/reminders.js";
import { classify, describe, healthForAI, makeRecord } from "./lib/health.js";

const ESCALATE_MIN = 30; // не отметили лекарство → сообщить детям
const REPEAT_MIN = 5; // повтор напоминания голосом
const CHECKIN_ESCALATE_MIN = 60; // не отметились «Я в порядке» → сообщить детям
const DEFAULT_CHIPS = ["Что у меня сегодня?", "Какая завтра погода?", "Расскажите интересное", "Давайте загадку"];

function greeting(h) {
  if (h < 5) return "Доброй ночи";
  if (h < 12) return "Доброе утро";
  if (h < 18) return "Добрый день";
  return "Добрый вечер";
}

function findChild(children, name) {
  if (!children.length) return null;
  const n = (name || "").toLowerCase().trim();
  if (n) {
    const hit = children.find((c) => {
      const cn = c.name.toLowerCase();
      return cn && (cn.includes(n.slice(0, 4)) || n.includes(cn.slice(0, 4)));
    });
    if (hit) return hit;
  }
  return children.length === 1 ? children[0] : null;
}

const phoneDigits = (p) => (p || "").replace(/[^\d+]/g, "");

export default function App() {
  const [settings, setSettings] = useState(() => ({ ...DEFAULT_SETTINGS, ...load("settings", {}) }));
  const [showSettings, setShowSettings] = useState(false);
  const [history, setHistory] = useState(() => load("history", []));
  const [reminders, setReminders] = useState(() => load("reminders", []));
  const [fired, setFired] = useState(() => load("fired", {}));
  const [done, setDone] = useState(() => load("done", {}));
  const [memory, setMemory] = useState(() => load("memory", [])); // { id, text, at }
  const [healthLog, setHealthLog] = useState(() => load("health", []));
  const [daily, setDaily] = useState(() => load("daily", { date: todayStr() }));
  const [alerts, setAlerts] = useState([]);
  const [now, setNow] = useState(new Date());
  const [weather, setWeather] = useState(null);
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState("");
  const [busy, setBusy] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [answer, setAnswer] = useState(null); // { you, say, scam, suggestions, error }
  const [typed, setTyped] = useState("");
  const [sheet, setSheet] = useState(null); // "contacts" | "reminders" | "health"
  const [sos, setSos] = useState(null);
  const recRef = useRef(null);
  const fileRef = useRef(null);
  const alertsRef = useRef(alerts);
  alertsRef.current = alerts;
  const dailyRef = useRef(daily);
  dailyRef.current = daily;
  const autoListenRef = useRef(false);
  const onMicRef = useRef(null);

  useEffect(() => save("settings", settings), [settings]);
  useEffect(() => save("history", history.slice(-30)), [history]);
  useEffect(() => save("reminders", reminders), [reminders]);
  useEffect(() => save("fired", fired), [fired]);
  useEffect(() => save("done", done), [done]);
  useEffect(() => save("memory", memory), [memory]);
  useEffect(() => save("health", healthLog.slice(-300)), [healthLog]);
  useEffect(() => save("daily", daily), [daily]);
  useEffect(() => {
    document.documentElement.style.setProperty("--app-scale", `${settings.scale}%`);
  }, [settings.scale]);

  // Ночная тема: авто — с 21:00 до 6:00
  const hour = now.getHours();
  const dark = settings.theme === "dark" || (settings.theme === "auto" && (hour >= 21 || hour < 6));
  useEffect(() => {
    const el = document.documentElement;
    el.classList.toggle("dark", dark);
    el.classList.toggle("light", !dark);
    el.dataset.theme = dark ? "dark" : "light";
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", dark ? "#1d2130" : "#fbf6ee");
  }, [dark]);

  // Говорит / замолчал → если помощник задал вопрос, слушаем ответ сами
  useEffect(
    () =>
      onSpeakingChange((v) => {
        setSpeaking(v);
        if (!v && autoListenRef.current) {
          autoListenRef.current = false;
          setTimeout(() => onMicRef.current?.(), 350);
        }
      }),
    []
  );

  // Погода: при запуске и раз в 30 минут
  useEffect(() => {
    let alive = true;
    const run = () => getWeather(settings.city).then((w) => alive && setWeather(w)).catch(() => {});
    run();
    const id = setInterval(run, 30 * 60 * 1000);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, [settings.city]);

  const parent = settings.parentName || "Родитель";

  // Часы, напоминания, ежедневная отметка — каждые 15 секунд
  const tick = useCallback(() => {
    const t = new Date();
    setNow(t);
    const d = todayStr(t);

    const due = dueReminders(reminders, fired, done, t);
    if (due.length) {
      setFired((f) => ({ [d]: { ...(f[d] || {}), ...Object.fromEntries(due.map((r) => [r.id, t.toISOString()])) } }));
      setAlerts((a) => [...a, ...due.map((r) => ({ ...r, firedAt: t.getTime(), escalated: false, spokenAt: 0 }))]);
      if (document.hidden && "Notification" in window && Notification.permission === "granted") {
        navigator.serviceWorker?.ready
          .then((reg) => reg.showNotification("Помощник", { body: `Пора: ${due[0].text}`, requireInteraction: true }))
          .catch(() => new Notification("Помощник", { body: `Пора: ${due[0].text}` }));
      }
    }

    const late = alertsRef.current.filter((a) => !a.escalated && t.getTime() - a.firedAt > ESCALATE_MIN * 60000);
    if (late.length) {
      late.forEach((a) => notifyChildren(settings, `⚠️ ${parent} пока не отметил(а): «${a.text}» (${a.time}). Возможно, стоит позвонить.`));
      const ids = new Set(late.map((a) => a.id));
      setAlerts((list) => list.map((a) => (ids.has(a.id) ? { ...a, escalated: true } : a)));
    }

    // Ежедневная отметка «Я в порядке»
    const dy = dailyRef.current;
    if (dy.date !== d) {
      setDaily({ date: d });
    } else if (!dy.checkedAt && settings.checkInBy && timeStr(t) >= settings.checkInBy) {
      if (!dy.asked) {
        speak(`${settings.parentName ? settings.parentName + ", к" : "К"}ак вы себя чувствуете? Если всё хорошо, нажмите зелёную кнопку «Я в порядке».`, settings.speechRate);
        setDaily({ ...dy, asked: t.getTime() });
      } else if (!dy.escalated && t.getTime() - dy.asked > CHECKIN_ESCALATE_MIN * 60000) {
        notifyChildren(settings, `ℹ️ ${parent} сегодня ещё не отметил(ась) «Я в порядке». Позвоните, пожалуйста.`);
        setDaily({ ...dy, escalated: true });
      }
    }
  }, [reminders, fired, done, settings, parent]);

  useEffect(() => {
    tick();
    const id = setInterval(tick, 15000);
    return () => clearInterval(id);
  }, [tick]);

  // Озвучка активного напоминания и повтор
  const current = alerts[0];
  useEffect(() => {
    if (!current) return;
    const nowMs = Date.now();
    if (nowMs - current.spokenAt > REPEAT_MIN * 60000) {
      speak(`${settings.parentName ? settings.parentName + ", " : ""}пора: ${current.text}. Нажмите «Готово», когда сделаете.`, settings.speechRate);
      setAlerts((list) => list.map((a, i) => (i === 0 ? { ...a, spokenAt: nowMs } : a)));
    }
  }, [current, now, settings.parentName, settings.speechRate]);

  function confirmAlert() {
    const a = alerts[0];
    if (!a) return; // окно уже закрывается — повторное нажатие игнорируем
    const d = todayStr();
    const at = timeStr();
    setDone((p) => ({ [d]: { ...(p[d] || {}), [a.id]: at } }));
    setAlerts((list) => list.filter((x) => x.id !== a.id));
    if (a.date) setReminders((rs) => rs.filter((r) => r.id !== a.id));
    stopSpeaking();
    speak("Отлично, отметил.", settings.speechRate);
    if (a.escalated) notifyChildren(settings, `✅ ${parent} отметил(а): «${a.text}».`);
  }

  function snoozeAlert() {
    const a = alerts[0];
    if (!a) return;
    stopSpeaking();
    setAlerts((l) => l.filter((x) => x.id !== a.id));
    const later = new Date(Date.now() + 10 * 60000);
    setReminders((rs) => [...rs, { id: newId(), text: a.text, time: timeStr(later), date: todayStr(later) }]);
  }

  function addReminder(text, time, date) {
    const t = normalizeTime(time);
    if (!t || !text) return false;
    setReminders((rs) => [...rs, { id: newId(), text, time: t, date: date || null }]);
    if ("Notification" in window && Notification.permission === "default") Notification.requestPermission();
    return true;
  }

  function addHealth(r) {
    setHealthLog((l) => [...l, r]);
    const lv = classify(r);
    if (lv === "danger") notifyChildren(settings, `❗ ${parent}: ${describe(r)} — это опасные цифры. Позвоните, пожалуйста.`);
    return lv;
  }

  async function checkIn(fromAI = false) {
    const at = timeStr();
    setDaily({ ...dailyRef.current, date: todayStr(), checkedAt: at });
    const ok = await notifyChildren(settings, `☀️ ${parent}: у меня всё хорошо! (${at})`);
    if (!fromAI) {
      const say = ok ? "Я передал детям, что у вас всё хорошо. Хорошего дня!" : "Отметил. Хорошего вам дня!";
      setAnswer({ you: "Я в порядке", say, scam: "none", suggestions: [] });
      speak(say, settings.speechRate);
    }
    return ok;
  }

  function applyMemory(res) {
    const forget = new Set(res.forget_ids || []);
    const add = (res.remember || []).map((t) => t.trim()).filter(Boolean);
    if (!forget.size && !add.length) return;
    setMemory((m) => {
      const kept = m.filter((x) => !forget.has(x.id));
      const known = new Set(kept.map((x) => x.text.toLowerCase()));
      const fresh = add.filter((t) => !known.has(t.toLowerCase())).map((text) => ({ id: newId(), text, at: new Date().toISOString() }));
      return [...kept, ...fresh].slice(-80);
    });
  }

  async function applyAction(res) {
    const child = findChild(settings.children, res.child_name);
    switch (res.action) {
      case "add_reminder":
        return addReminder(res.reminder_text, res.reminder_time, res.reminder_date) ? "" : " Не получилось сохранить напоминание, назовите время ещё раз.";
      case "delete_reminder":
        setReminders((rs) => rs.filter((r) => r.id !== res.reminder_id));
        return "";
      case "message_child": {
        if (!child) return " Не понял, кому отправить. Скажите имя.";
        const text = `💬 Сообщение от: ${parent}\n${res.message_text || ""}`;
        if (child.tgChatId && settings.tgToken) {
          const ok = await sendTelegram(settings.tgToken, child.tgChatId, text);
          return ok ? "" : " Но отправить не получилось, проверьте интернет.";
        }
        if (child.phone) {
          setTimeout(() => {
            window.location.href = `https://wa.me/${phoneDigits(child.phone).replace("+", "")}?text=${encodeURIComponent(res.message_text || "")}`;
          }, 2500);
          return " Сейчас откроется WhatsApp, там нажмите зелёную кнопку «Отправить».";
        }
        return " У меня нет контактов этого человека.";
      }
      case "call_child":
        if (child?.phone) {
          setTimeout(() => (window.location.href = `tel:${phoneDigits(child.phone)}`), 2500);
          return "";
        }
        setSheet("contacts");
        return " Выберите, кому позвонить.";
      case "sos":
        setSos("ask");
        return "";
      case "log_health": {
        const r = makeRecord(res.health_type, res.health_type === "bp" ? res.health_sys : res.health_value, res.health_dia);
        if (!r) return " Не расслышал цифры, повторите, пожалуйста.";
        addHealth(r);
        return " Записал.";
      }
      case "check_in":
        await checkIn(true);
        return settings.children.some((c) => c.tgChatId) ? " Я передал детям." : "";
      default:
        return "";
    }
  }

  function buildCtx() {
    const d = todayStr();
    return {
      parentName: settings.parentName,
      city: settings.city.name,
      now: new Date().toLocaleString("ru-RU", { weekday: "long", day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" }),
      weather: weatherForAI(weather, settings.city.name),
      children: settings.children.map((c) => c.name).filter(Boolean).join(", "),
      notes: settings.notes,
      memory: memory.map((m) => `[id ${m.id}] ${m.text}`).join("; "),
      reminders: describeReminders(reminders),
      doneToday:
        Object.entries(done[d] || {})
          .map(([id, at]) => `${reminders.find((r) => r.id === id)?.text || "напоминание"} в ${at}`)
          .join("; ") + (daily.checkedAt ? `; отметка «Я в порядке» в ${daily.checkedAt}` : ""),
      health: healthForAI(healthLog),
    };
  }

  async function handleUser({ text, image, viaVoice = false }) {
    if (!text && !image) return;
    stopSpeaking();
    autoListenRef.current = false;
    setBusy(true);
    const you = text || "📷 Фото";
    setAnswer({ you, say: "", scam: "none", suggestions: [] });
    const ctx = buildCtx();
    try {
      const res = await askAI({ settings, history, text, image, ctx });
      applyMemory(res);
      let say = res.say || "";
      if (res.action === "search" && res.search_query) {
        setAnswer({ you, say: "", searching: true, scam: "none", suggestions: [] });
        try {
          say = await searchAnswer({ settings, query: res.search_query, question: text || res.search_query, ctx });
        } catch {
          say = "Не получилось найти это в интернете. Попробуйте спросить чуть позже.";
        }
      } else {
        say += await applyAction(res);
      }
      setAnswer({ you, say, scam: res.scam || "none", suggestions: (res.suggestions || []).slice(0, 3) });
      autoListenRef.current = Boolean(settings.autoListen && viaVoice && speechInputSupported() && /\?\s*$/.test(say));
      speak(say, settings.speechRate);
      setHistory((h) => [...h, { role: "user", text: text || "[фото]" }, { role: "model", text: say }]);
      if (res.scam === "danger" && settings.children.some((c) => c.tgChatId)) {
        notifyChildren(settings, `🛡 ${parent} проверял(а) подозрительное сообщение — Помощник считает, что это мошенники. Стоит позвонить и поговорить.`);
      }
    } catch (e) {
      const msg = friendlyError(e);
      setAnswer({ you, say: msg, scam: "none", suggestions: [], error: true });
      speak(msg, settings.speechRate);
    } finally {
      setBusy(false);
    }
  }

  function onMic() {
    if (listening) {
      recRef.current?.stop();
      return;
    }
    stopSpeaking();
    setInterim("");
    const rec = startListening({
      onInterim: setInterim,
      onFinal: (t) => handleUser({ text: t, viaVoice: true }),
      onEnd: () => {
        setListening(false);
        setInterim("");
      },
      onError: (err) => {
        if (err === "not-allowed") setAnswer({ say: "Разрешите доступ к микрофону, чтобы я вас слышал.", error: true });
        else if (err === "no-speech") setAnswer({ say: "Я ничего не услышал. Нажмите на шар и говорите.", error: true });
      },
    });
    if (rec) {
      recRef.current = rec;
      setListening(true);
    }
  }
  onMicRef.current = onMic;

  async function onPhoto(e) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const image = await imageToBase64(file);
      handleUser({ image });
    } catch {
      setAnswer({ say: "Не получилось открыть фото.", error: true });
    }
  }

  async function sendSos() {
    setSos("sending");
    let where = "";
    try {
      const pos = await new Promise((ok, fail) => navigator.geolocation.getCurrentPosition(ok, fail, { timeout: 7000, enableHighAccuracy: true }));
      where = `\n📍 Где: https://maps.google.com/?q=${pos.coords.latitude},${pos.coords.longitude}`;
    } catch {
      /* без геолокации тоже отправим */
    }
    const ok = await notifyChildren(settings, `🆘 ${parent} нажал(а) «Мне плохо»! Срочно перезвоните.${where}`);
    setSos(ok ? "sent" : "failed");
    speak(ok ? "Я отправил сигнал детям. Они скоро позвонят. Если очень плохо — звоните в скорую, 103." : "Не получилось отправить сигнал. Позвоните сами — нажмите кнопку ниже.", settings.speechRate);
  }

  if (showSettings) {
    return (
      <MotionConfig reducedMotion="user">
        <Background />
        <Settings
          initial={settings}
          memory={memory}
          onForget={(id) => setMemory((m) => m.filter((x) => x.id !== id))}
          onClose={() => setShowSettings(false)}
          onSave={(s) => {
            setSettings(s);
            setShowSettings(false);
          }}
        />
      </MotionConfig>
    );
  }

  const configured = Boolean(settings.geminiKey);
  const canSpeak = speechInputSupported();
  const next = nextReminder(reminders, done, now, fired);
  const callable = settings.children.filter((c) => c.phone);
  const lastBp = [...healthLog].reverse().find((r) => r.type === "bp");
  const checkedToday = daily.date === todayStr(now) && daily.checkedAt;
  const chips = answer?.suggestions?.length ? answer.suggestions : DEFAULT_CHIPS;

  const orbState = !configured || !canSpeak ? "disabled" : busy ? "thinking" : listening ? "listening" : speaking ? "speaking" : "idle";
  const orbLabel = {
    disabled: !configured ? "Помощник ещё не настроен" : "Голос не поддерживается — напишите ниже",
    idle: "Нажмите и говорите",
    listening: "Говорите, я слушаю…",
    thinking: answer?.searching ? "Ищу в интернете…" : "Думаю…",
    speaking: "Отвечаю… нажмите, чтобы остановить",
  }[orbState];
  const [hh, mm] = timeStr(now).split(":");

  const tiles = [
    { key: "call", icon: "📞", label: "Позвонить", sub: "детям, в скорую", tint: "var(--tint-teal)", onPress: () => setSheet("contacts") },
    { key: "photo", icon: "📷", label: "Показать фото", sub: "прочитаю и объясню", tint: "var(--tint-indigo)", onPress: () => fileRef.current?.click(), disabled: !configured || busy },
    { key: "pills", icon: "💊", label: "Лекарства", sub: next ? `следующее в ${next.time}` : "напоминания", tint: "var(--tint-peach)", onPress: () => setSheet("reminders") },
    { key: "health", icon: "❤️", label: "Здоровье", sub: lastBp ? `давление ${lastBp.sys}/${lastBp.dia}` : "давление, сахар", tint: "var(--tint-rose)", onPress: () => setSheet("health") },
    checkedToday
      ? { key: "ok", icon: "✅", label: "Отмечено", sub: `сегодня в ${daily.checkedAt}`, tint: "var(--tint-green)", onPress: () => checkIn() }
      : { key: "ok", icon: "☀️", label: "Я в порядке", sub: "сообщить детям", success: true, onPress: () => checkIn() },
    { key: "sos", icon: "🆘", label: "Мне плохо", sub: "срочно позвать", danger: true, onPress: () => setSos("ask") },
  ];

  return (
    <MotionConfig reducedMotion="user">
      <Background />
      <div className="mx-auto flex min-h-dvh max-w-xl flex-col gap-5 px-4 pt-6 pb-10">
        {/* Шапка */}
        <motion.header className="flex flex-col gap-1" initial={{ opacity: 0, y: -16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}>
          <div className="flex items-center justify-between gap-2">
            <p className="text-xl font-semibold text-muted">
              {greeting(hour)}
              {settings.parentName ? `, ${settings.parentName}` : ""}! {dark ? "🌙" : "👋"}
            </p>
            <Button isIconOnly variant="ghost" aria-label="Настройки для детей" onPress={() => setShowSettings(true)} className="text-2xl opacity-60">
              ⚙️
            </Button>
          </div>
          <div className="flex items-end justify-between gap-3">
            <p className="shrink-0 text-6xl leading-none font-extrabold tracking-tight tabular-nums">
              {hh}
              <span className="colon-blink">:</span>
              {mm}
            </p>
            {weather && (
              <motion.div
                className="glass flex min-w-0 items-center gap-2 rounded-3xl px-3 py-2"
                initial={{ opacity: 0, scale: 0.85 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ delay: 0.25, type: "spring", stiffness: 220, damping: 18 }}
              >
                <span className="float-slow text-3xl">{dark && weatherEmoji(weather.text) === "☀️" ? "🌙" : weatherEmoji(weather.text)}</span>
                <span className="text-3xl font-extrabold whitespace-nowrap">
                  {weather.temp > 0 ? "+" : ""}
                  {weather.temp}°
                </span>
              </motion.div>
            )}
          </div>
          <p className="text-lg font-semibold text-muted first-letter:uppercase">
            {now.toLocaleDateString("ru-RU", { weekday: "long", day: "numeric", month: "long" })}
            {weather?.text ? ` · ${weather.text}` : ""}
          </p>
          <AnimatePresence>
            {weather?.air && weather.pm25 > 35 && (
              <motion.p className="mt-1 rounded-2xl bg-warning-soft px-4 py-2 text-lg text-warning-soft-foreground" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }}>
                🌫 Воздух {weather.air}
              </motion.p>
            )}
          </AnimatePresence>
        </motion.header>

        <AnimatePresence>
          {!configured && (
            <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -12 }}>
              <Card>
                <Card.Header>
                  <Card.Title className="text-xl">Помощник ещё не настроен</Card.Title>
                  <Card.Description>Попросите детей открыть настройки и вставить бесплатный ключ ИИ.</Card.Description>
                </Card.Header>
                <Card.Footer>
                  <Button onPress={() => setShowSettings(true)}>Открыть настройки</Button>
                </Card.Footer>
              </Card>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Шар */}
        <motion.section className="flex flex-col items-center gap-1" initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: 0.15, type: "spring", stiffness: 160, damping: 16 }}>
          <Orb
            state={orbState}
            label={orbLabel}
            onPress={() => {
              if (orbState === "speaking") {
                autoListenRef.current = false;
                stopSpeaking();
              } else if (orbState === "idle" || orbState === "listening") onMic();
            }}
          />
          <SwapText className="text-center text-2xl font-bold">{orbLabel}</SwapText>
          <AnimatePresence>
            {listening && interim && (
              <motion.p className="text-center text-xl text-muted italic" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
                «{interim}»
              </motion.p>
            )}
          </AnimatePresence>
        </motion.section>

        {/* Подсказки */}
        {configured && !busy && (
          <motion.div key={chips.join("|")} className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none]" initial="hidden" animate="show" variants={{ hidden: {}, show: { transition: { staggerChildren: 0.06 } } }}>
            {chips.map((c) => (
              <motion.button
                key={c}
                type="button"
                variants={{ hidden: { opacity: 0, y: 10, scale: 0.9 }, show: { opacity: 1, y: 0, scale: 1 } }}
                whileTap={{ scale: 0.94 }}
                onClick={() => handleUser({ text: c })}
                className="glass shrink-0 rounded-full px-4 py-2.5 text-lg font-semibold whitespace-nowrap text-foreground"
              >
                {c}
              </motion.button>
            ))}
          </motion.div>
        )}

        {/* Ответ */}
        <AnimatePresence mode="popLayout">
          {answer && (answer.say || busy) && (
            <motion.div
              key={answer.you + (answer.say ? "a" : "q")}
              layout
              initial={{ opacity: 0, y: 30, scale: 0.97 }}
              animate={answer.scam === "danger" ? { opacity: 1, y: 0, scale: 1, x: [0, -10, 10, -6, 6, 0] } : { opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -20, scale: 0.97 }}
              transition={{ type: "spring", stiffness: 240, damping: 24 }}
            >
              <Card
                className={
                  answer.scam === "danger"
                    ? "border-2 border-danger shadow-[0_0_0_6px_color-mix(in_oklab,var(--danger)_15%,transparent)]"
                    : answer.scam === "suspicious"
                      ? "border-2 border-warning"
                      : ""
                }
              >
                <Card.Header>
                  {answer.you && <Card.Description className="text-lg">Вы: «{answer.you}»</Card.Description>}
                  {answer.scam === "danger" && <Card.Title className="text-2xl text-danger">⛔ Похоже на мошенников!</Card.Title>}
                  {answer.scam === "suspicious" && <Card.Title className="text-2xl text-warning">⚠️ Будьте осторожны</Card.Title>}
                </Card.Header>
                <Card.Content>
                  {answer.say ? (
                    <WordReveal text={answer.say} className="text-2xl leading-snug font-semibold" />
                  ) : (
                    <div className="flex flex-col gap-2 py-1">
                      {answer.searching && <p className="text-lg text-muted">🔎 Ищу свежую информацию…</p>}
                      {[100, 85, 60].map((w, i) => (
                        <motion.span key={i} className="h-5 rounded-full bg-surface-tertiary" style={{ width: `${w}%` }} animate={{ opacity: [0.4, 1, 0.4] }} transition={{ duration: 1.4, repeat: Infinity, delay: i * 0.2 }} />
                      ))}
                    </div>
                  )}
                </Card.Content>
                {answer.say && (
                  <Card.Footer className="flex flex-wrap gap-2">
                    <Button size="lg" variant="secondary" onPress={() => speak(answer.say, settings.speechRate)}>
                      🔁 Повторить
                    </Button>
                    <Button size="lg" variant="tertiary" onPress={() => speak(answer.say, 0.7)}>
                      🐢 Медленнее
                    </Button>
                  </Card.Footer>
                )}
              </Card>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Плитки */}
        <motion.section className="grid grid-cols-2 gap-3" initial="hidden" animate="show" variants={{ hidden: {}, show: { transition: { staggerChildren: 0.07, delayChildren: 0.3 } } }}>
          {tiles.map((t) => (
            <motion.div
              key={t.key + t.label}
              className={`relative min-w-0 rounded-[1.75rem] ${t.danger ? "sos-pulse" : ""}`}
              variants={{ hidden: { opacity: 0, y: 24, scale: 0.9 }, show: { opacity: 1, y: 0, scale: 1 } }}
              transition={{ type: "spring", stiffness: 260, damping: 20 }}
              whileHover={{ y: -3 }}
              whileTap={{ scale: 0.95 }}
            >
              <Button
                size="lg"
                variant={t.danger ? "danger" : "secondary"}
                isDisabled={t.disabled}
                onPress={t.onPress}
                className={`h-auto min-h-36 w-full min-w-0 flex-col gap-1.5 rounded-[1.75rem] px-2 py-4 text-center leading-tight whitespace-normal ${
                  t.danger ? "" : t.success ? "tile-success" : "glass text-foreground"
                }`}
              >
                <span className="grid size-14 place-items-center rounded-2xl text-3xl" style={{ background: t.danger || t.success ? "oklch(1 0 0 / 0.22)" : t.tint }}>
                  {t.icon}
                </span>
                <span className="text-xl font-extrabold">{t.label}</span>
                <span className={`text-sm font-semibold ${t.danger || t.success ? "opacity-90" : "text-muted"}`}>{t.sub}</span>
              </Button>
            </motion.div>
          ))}
        </motion.section>
        <input ref={fileRef} type="file" accept="image/*" hidden onChange={onPhoto} />

        {/* Написать текстом */}
        <form
          className="flex items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            const t = typed.trim();
            if (t) {
              setTyped("");
              handleUser({ text: t });
            }
          }}
        >
          <TextField className="min-w-0 flex-1" aria-label="Написать вопрос" value={typed} onChange={setTyped}>
            <Input className="h-14 text-lg shadow-[var(--surface-shadow)]" placeholder="Или напишите вопрос…" />
          </TextField>
          <Button type="submit" size="lg" className="h-14" isDisabled={!configured || busy || !typed.trim()}>
            Спросить
          </Button>
        </form>

        <ContactsSheet isOpen={sheet === "contacts"} onOpenChange={(o) => !o && setSheet(null)} children={settings.children} />
        <RemindersSheet
          isOpen={sheet === "reminders"}
          onOpenChange={(o) => !o && setSheet(null)}
          reminders={reminders}
          done={done}
          onAdd={addReminder}
          onDelete={(id) => setReminders((rs) => rs.filter((x) => x.id !== id))}
        />
        <HealthSheet
          isOpen={sheet === "health"}
          onOpenChange={(o) => !o && setSheet(null)}
          log={healthLog}
          onAdd={(r) => {
            const lv = addHealth(r);
            const say =
              lv === "danger"
                ? `Записал: ${describe(r)}. Это опасные цифры. Сядьте и отдохните. Если плохо — звоните 103. Я сообщил детям.`
                : lv === "ok"
                  ? `Записал: ${describe(r)}. Это в пределах нормы.`
                  : `Записал: ${describe(r)}. Немного ${lv === "high" ? "выше" : "ниже"} нормы, следите за самочувствием.`;
            speak(say, settings.speechRate);
          }}
          onDelete={(at) => setHealthLog((l) => l.filter((x) => x.at !== at))}
        />
        <SosSheet state={sos} onClose={() => setSos(null)} onSend={sendSos} firstChild={callable[0]} />
        <AlertSheet alert={current} onDone={confirmAlert} onSnooze={snoozeAlert} />
      </div>
    </MotionConfig>
  );
}
