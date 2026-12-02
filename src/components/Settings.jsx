import { useState } from "react";
import { Button, Card, Description, Input, Label, TextArea, TextField } from "@heroui/react";
import Field from "./Field.jsx";
import { askAI, friendlyError } from "../lib/ai.js";
import { findChats, sendTelegram } from "../lib/telegram.js";
import { geocode } from "../lib/weather.js";
import { speak } from "../lib/speech.js";

const RATES = [
  { v: 0.75, label: "Медленно" },
  { v: 0.9, label: "Обычно" },
  { v: 1.05, label: "Быстрее" },
];
const SCALES = [
  { v: 112, label: "Крупный" },
  { v: 125, label: "Очень крупный" },
  { v: 140, label: "Огромный" },
];

function Section({ title, description, children }) {
  return (
    <Card>
      <Card.Header>
        <Card.Title>{title}</Card.Title>
        {description && <Card.Description>{description}</Card.Description>}
      </Card.Header>
      <Card.Content className="flex flex-col gap-4">{children}</Card.Content>
    </Card>
  );
}

const MODELS = [
  { v: "gemini-flash-latest", label: "Быстрый", hint: "Отвечает быстро, большой бесплатный лимит" },
  { v: "gemini-pro-latest", label: "Самый умный", hint: "Думает глубже, но бесплатных запросов меньше. При лимите сам переключится на запасную модель" },
];
const THEMES = [
  { v: "auto", label: "Авто (ночью тёмная)" },
  { v: "light", label: "Светлая" },
  { v: "dark", label: "Тёмная" },
];

export default function Settings({ initial, onSave, onClose, memory = [], onForget }) {
  const [s, setS] = useState(() => structuredClone(initial));
  const [aiStatus, setAiStatus] = useState("");
  const [chats, setChats] = useState(null);
  const [tgStatus, setTgStatus] = useState("");
  const [cityInput, setCityInput] = useState(initial.city.name);
  const [cityStatus, setCityStatus] = useState("");

  const set = (k, v) => setS((p) => ({ ...p, [k]: v }));
  const setChild = (i, k, v) =>
    setS((p) => ({ ...p, children: p.children.map((c, j) => (j === i ? { ...c, [k]: v } : c)) }));

  async function testAI() {
    setAiStatus("Проверяю…");
    try {
      const r = await askAI({
        settings: s,
        history: [],
        text: "Скажи одним предложением, что ты работаешь.",
        ctx: { now: new Date().toLocaleString("ru-RU"), weather: "" },
      });
      setAiStatus("✅ Работает: " + r.say);
    } catch (e) {
      setAiStatus("❌ " + friendlyError(e) + (e.detail ? ` (${e.detail})` : ""));
    }
  }

  async function loadChats() {
    setTgStatus("Ищу…");
    try {
      const list = await findChats(s.tgToken.trim());
      setChats(list);
      setTgStatus(
        list.length ? "" : "Никто ещё не написал боту. Откройте бота в Telegram, нажмите «Старт» и попробуйте снова."
      );
    } catch (e) {
      setTgStatus("❌ " + e.message);
    }
  }

  async function testTg(child) {
    const ok = await sendTelegram(
      s.tgToken.trim(),
      child.tgChatId,
      `✅ Проверка: Помощник (${s.parentName || "родитель"}) подключён.`
    );
    setTgStatus(ok ? `✅ Сообщение отправлено: ${child.name}` : `❌ Не получилось отправить: ${child.name}`);
  }

  async function findCity() {
    setCityStatus("Ищу…");
    try {
      const c = await geocode(cityInput);
      if (c) {
        set("city", c);
        setCityStatus(`✅ ${c.name}`);
      } else setCityStatus("❌ Город не найден");
    } catch {
      setCityStatus("❌ Нет интернета");
    }
  }

  return (
    <div className="mx-auto flex max-w-xl flex-col gap-4 px-4 pt-6 pb-28">
      <div>
        <h1 className="text-2xl font-semibold">Настройки</h1>
        <p className="text-muted">Для детей: настройте один раз. Всё хранится только на этом телефоне.</p>
      </div>

      <Section title="Родитель">
        <Field
          label="Как обращаться"
          value={s.parentName}
          onChange={(v) => set("parentName", v)}
          placeholder="Например: Мама или Гульнара Асановна"
        />
        <TextField className="w-full" value={s.notes} onChange={(v) => set("notes", v)}>
          <Label>Что помощнику важно знать</Label>
          <TextArea
            rows={4}
            variant="secondary"
            placeholder="Например: гипертония, пьёт Лозартан утром. Аллергия на пенициллин. Врач — Айнура Маратовна. Плохо слышит на левое ухо."
          />
          <Description>Болезни, лекарства, аллергии, привычки. ИИ учитывает это в ответах.</Description>
        </TextField>
      </Section>

      <Section title="Ежедневная отметка «Я в порядке»" description="Если до этого времени родитель не нажал «Я в порядке», помощник спросит, как дела, а через час сообщит детям. Приложение должно быть открыто.">
        <TextField className="w-full" type="time" value={s.checkInBy} onChange={(v) => set("checkInBy", v)}>
          <Label>Отметиться до</Label>
          <Input variant="secondary" />
        </TextField>
      </Section>

      <Section title="Память помощника" description="Что ИИ запомнил из разговоров. Можно удалить лишнее.">
        {memory.map((m) => (
          <div key={m.id} className="flex items-center gap-2 rounded-xl bg-surface-secondary p-2 pl-3">
            <span className="flex-1">{m.text}</span>
            <Button isIconOnly size="sm" variant="ghost" aria-label="Забыть" onPress={() => onForget?.(m.id)}>
              ✕
            </Button>
          </div>
        ))}
        {!memory.length && <p className="text-muted">Пока ничего не запомнено.</p>}
      </Section>

      <Section
        title="ИИ (Google Gemini)"
        description="Бесплатный ключ: aistudio.google.com → Get API key. Ключ хранится только на этом устройстве."
      >
        <Field label="API-ключ" type="password" value={s.geminiKey} onChange={(v) => set("geminiKey", v.trim())} />
        <div className="flex flex-col gap-2">
          {MODELS.map((m) => (
            <Button
              key={m.v}
              variant={s.model === m.v ? "primary" : "secondary"}
              className="h-auto flex-col items-start py-3 text-left whitespace-normal"
              onPress={() => set("model", m.v)}
            >
              <span className="font-bold">{m.label}</span>
              <span className="text-sm opacity-80">{m.hint}</span>
            </Button>
          ))}
        </div>
        <Field label="Своя модель (необязательно)" value={s.model} onChange={(v) => set("model", v.trim())} />
        <Button variant="secondary" onPress={testAI} isDisabled={!s.geminiKey}>
          Проверить ИИ
        </Button>
        {aiStatus && <p className="text-sm">{aiStatus}</p>}
      </Section>

      <Section
        title="Дети"
        description="Телефон нужен для звонков и WhatsApp. Telegram нужен, чтобы получать сообщения и сигнал «Мне плохо»."
      >
        {s.children.map((c, i) => (
          <div key={i} className="flex flex-col gap-3 rounded-2xl border border-border p-3">
            <Field label="Имя" value={c.name} onChange={(v) => setChild(i, "name", v)} placeholder="Айгуль" />
            <Field
              label="Телефон"
              type="tel"
              value={c.phone}
              onChange={(v) => setChild(i, "phone", v)}
              placeholder="+996 555 123 456"
            />
            <Field
              label="Telegram chat_id"
              value={String(c.tgChatId || "")}
              onChange={(v) => setChild(i, "tgChatId", v.trim())}
              hint="Заполнится кнопкой «Найти чаты» ниже"
            />
            <div className="flex gap-2">
              {c.tgChatId && s.tgToken && (
                <Button size="sm" variant="tertiary" onPress={() => testTg(c)}>
                  Тест Telegram
                </Button>
              )}
              <Button
                size="sm"
                variant="danger-soft"
                onPress={() => set("children", s.children.filter((_, j) => j !== i))}
              >
                Удалить
              </Button>
            </div>
          </div>
        ))}
        <Button
          variant="secondary"
          onPress={() => set("children", [...s.children, { name: "", phone: "", tgChatId: "" }])}
        >
          + Добавить ребёнка
        </Button>
      </Section>

      <Section
        title="Telegram-бот"
        description="1) В Telegram откройте @BotFather → /newbot → скопируйте токен. 2) Каждый ребёнок открывает этого бота и жмёт «Старт». 3) Нажмите «Найти чаты»."
      >
        <Field label="Токен бота" type="password" value={s.tgToken} onChange={(v) => set("tgToken", v.trim())} />
        <Button variant="secondary" onPress={loadChats} isDisabled={!s.tgToken}>
          Найти чаты
        </Button>
        {chats?.map((ch) => (
          <div key={ch.id} className="flex flex-wrap items-center gap-2">
            <span className="font-medium">{ch.name}</span>
            {s.children.map((c, i) => (
              <Button key={i} size="sm" variant="tertiary" onPress={() => setChild(i, "tgChatId", String(ch.id))}>
                Это {c.name || `ребёнок ${i + 1}`}
              </Button>
            ))}
          </div>
        ))}
        {tgStatus && <p className="text-sm">{tgStatus}</p>}
      </Section>

      <Section title="Город" description="Для погоды и качества воздуха">
        <Field label="Город" value={cityInput} onChange={setCityInput} />
        <Button variant="secondary" onPress={findCity}>
          Найти город
        </Button>
        {cityStatus && <p className="text-sm">{cityStatus}</p>}
      </Section>

      <Section title="Голос, разговор и вид">
        <div className="flex flex-wrap gap-2">
          {RATES.map((r) => (
            <Button key={r.v} variant={s.speechRate === r.v ? "primary" : "secondary"} onPress={() => set("speechRate", r.v)}>
              {r.label}
            </Button>
          ))}
          <Button
            variant="tertiary"
            onPress={() => speak("Здравствуйте! Я ваш помощник. Так звучит мой голос.", s.speechRate)}
          >
            🔊 Послушать
          </Button>
        </div>
        <Button
          variant={s.autoListen ? "primary" : "secondary"}
          className="h-auto flex-col items-start py-3 text-left whitespace-normal"
          onPress={() => set("autoListen", !s.autoListen)}
        >
          <span className="font-bold">{s.autoListen ? "✅" : "⬜"} Разговор без кнопки</span>
          <span className="text-sm opacity-80">Если помощник задал вопрос, он сам начнёт слушать ответ</span>
        </Button>
        <div className="flex flex-wrap gap-2">
          {THEMES.map((t) => (
            <Button key={t.v} variant={s.theme === t.v ? "primary" : "secondary"} onPress={() => set("theme", t.v)}>
              {t.label}
            </Button>
          ))}
        </div>
        <div className="flex flex-wrap gap-2">
          {SCALES.map((r) => (
            <Button key={r.v} variant={s.scale === r.v ? "primary" : "secondary"} onPress={() => set("scale", r.v)}>
              {r.label}
            </Button>
          ))}
        </div>
      </Section>

      <div className="fixed inset-x-0 bottom-0 border-t border-border bg-background/95 p-4 backdrop-blur">
        <div className="mx-auto flex max-w-xl gap-3">
          <Button className="flex-1" size="lg" variant="secondary" onPress={onClose}>
            Отмена
          </Button>
          <Button className="flex-1" size="lg" onPress={() => onSave(s)}>
            Сохранить
          </Button>
        </div>
      </div>
    </div>
  );
}
