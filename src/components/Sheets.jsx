import { useState } from "react";
import { Button, Input, Modal, Spinner, TextField } from "@heroui/react";
import { motion } from "motion/react";
import { classify, describe, LEVEL, makeRecord } from "../lib/health.js";
import { todayStr } from "../lib/storage.js";

const phoneDigits = (p) => (p || "").replace(/[^\d+]/g, "");
const dial = (n) => (window.location.href = `tel:${phoneDigits(n)}`);

function Sheet({ isOpen, onOpenChange, title, icon, children, size, dismissable = true }) {
  return (
    <Modal.Backdrop isOpen={isOpen} onOpenChange={onOpenChange} isDismissable={dismissable}>
      <Modal.Container size={size} placement="bottom">
        <Modal.Dialog className="max-h-[92dvh]">
          {dismissable && <Modal.CloseTrigger />}
          <Modal.Header>
            <Modal.Heading className="flex items-center gap-3 text-2xl font-extrabold">
              {icon && <span className="text-3xl">{icon}</span>}
              {title}
            </Modal.Heading>
          </Modal.Header>
          <Modal.Body className="flex flex-col gap-3 overflow-y-auto">{children}</Modal.Body>
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  );
}

const Big = (props) => <Button size="lg" {...props} className={`h-16 w-full text-2xl font-bold ${props.className || ""}`} />;

export function ContactsSheet({ isOpen, onOpenChange, children }) {
  const callable = children.filter((c) => c.phone);
  return (
    <Sheet isOpen={isOpen} onOpenChange={onOpenChange} title="Кому позвонить?" icon="📞">
      {callable.map((c, i) => (
        <Big key={i} onPress={() => dial(c.phone)}>
          📞 {c.name}
        </Big>
      ))}
      {!callable.length && <p className="text-lg">Номера ещё не добавлены. Попросите детей открыть настройки.</p>}
      <Big variant="danger-soft" onPress={() => dial("103")}>
        🚑 Скорая — 103
      </Big>
    </Sheet>
  );
}

export function RemindersSheet({ isOpen, onOpenChange, reminders, done, onAdd, onDelete }) {
  const [text, setText] = useState("");
  const [time, setTime] = useState("");
  const today = done[todayStr()] || {};
  return (
    <Sheet isOpen={isOpen} onOpenChange={onOpenChange} title="Лекарства и дела" icon="💊" size="lg">
      <p className="text-lg text-muted">Можно просто сказать: «Напоминай пить таблетку от давления в 9 утра».</p>
      {[...reminders]
        .sort((a, b) => a.time.localeCompare(b.time))
        .map((r) => (
          <motion.div
            layout
            key={r.id}
            initial={{ opacity: 0, x: -20 }}
            animate={{ opacity: 1, x: 0 }}
            className="flex items-center gap-3 rounded-2xl bg-surface-secondary p-3"
          >
            <span className={`grid size-12 place-items-center rounded-xl text-2xl ${today[r.id] ? "bg-success/20" : "bg-surface"}`}>
              {today[r.id] ? "✅" : "⏰"}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-xl font-extrabold tabular-nums">{r.time}</span>
              <span className="block text-lg leading-tight">{r.text}</span>
              <span className="block text-sm text-muted">
                {r.date ? `только ${r.date}` : "каждый день"}
                {today[r.id] ? ` · сделано в ${today[r.id]}` : ""}
              </span>
            </span>
            <Button isIconOnly aria-label="Удалить" variant="danger-soft" onPress={() => onDelete(r.id)}>
              ✕
            </Button>
          </motion.div>
        ))}
      {!reminders.length && <p className="text-lg">Пока нет напоминаний.</p>}
      <div className="flex flex-col gap-2 rounded-2xl border border-border p-3">
        <TextField aria-label="Что напомнить" value={text} onChange={setText}>
          <Input placeholder="Что напомнить" variant="secondary" />
        </TextField>
        <div className="flex gap-2">
          <TextField className="min-w-0 flex-1" aria-label="Время" type="time" value={time} onChange={setTime}>
            <Input variant="secondary" />
          </TextField>
          <Button
            isDisabled={!text.trim() || !time}
            onPress={() => {
              if (onAdd(text.trim(), time)) {
                setText("");
                setTime("");
              }
            }}
          >
            Добавить
          </Button>
        </div>
      </div>
    </Sheet>
  );
}

/* Небольшой график давления на SVG */
function BpChart({ log }) {
  const pts = log.filter((r) => r.type === "bp").slice(-14);
  if (pts.length < 2) return null;
  const W = 320;
  const H = 150;
  const min = 50;
  const max = 200;
  const x = (i) => 16 + (i * (W - 32)) / (pts.length - 1);
  const y = (v) => H - 12 - ((Math.min(max, Math.max(min, v)) - min) * (H - 24)) / (max - min);
  const line = (k) => pts.map((p, i) => `${i ? "L" : "M"}${x(i)},${y(p[k])}`).join(" ");
  return (
    <div className="rounded-2xl bg-surface-secondary p-3">
      <p className="mb-1 text-lg font-bold">Давление за последние замеры</p>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="График давления">
        <rect x="0" y={y(140)} width={W} height={y(90) - y(140)} fill="var(--success)" opacity="0.12" rx="6" />
        <text x={W - 4} y={y(140) - 4} textAnchor="end" fontSize="10" fill="var(--muted)">140</text>
        <text x={W - 4} y={y(90) + 12} textAnchor="end" fontSize="10" fill="var(--muted)">90</text>
        {["sys", "dia"].map((k) => (
          <motion.path
            key={k}
            d={line(k)}
            fill="none"
            stroke={k === "sys" ? "var(--accent)" : "var(--orb-c)"}
            strokeWidth="4"
            strokeLinecap="round"
            strokeLinejoin="round"
            initial={{ pathLength: 0 }}
            animate={{ pathLength: 1 }}
            transition={{ duration: 1.1, ease: "easeInOut" }}
          />
        ))}
        {pts.map((p, i) => (
          <circle key={i} cx={x(i)} cy={y(p.sys)} r="5" fill={LEVEL[classify(p)].color} stroke="var(--surface)" strokeWidth="2" />
        ))}
      </svg>
      <p className="text-sm text-muted">
        <span style={{ color: "var(--accent)" }}>━</span> верхнее · <span style={{ color: "var(--orb-c)" }}>━</span> нижнее · зелёная полоса — обычный диапазон
      </p>
    </div>
  );
}

export function HealthSheet({ isOpen, onOpenChange, log, onAdd, onDelete }) {
  const [type, setType] = useState("bp");
  const [a, setA] = useState("");
  const [b, setB] = useState("");
  const [err, setErr] = useState("");
  const TYPES = [
    { k: "bp", label: "Давление" },
    { k: "sugar", label: "Сахар" },
    { k: "pulse", label: "Пульс" },
  ];
  function submit() {
    const r = makeRecord(type, a, b);
    if (!r) return setErr("Проверьте цифры");
    setErr("");
    setA("");
    setB("");
    onAdd(r);
  }
  return (
    <Sheet isOpen={isOpen} onOpenChange={onOpenChange} title="Здоровье" icon="❤️" size="lg">
      <p className="text-lg text-muted">Можно сказать голосом: «Давление сто сорок на девяносто».</p>
      <div className="grid grid-cols-3 gap-2">
        {TYPES.map((t) => (
          <Button key={t.k} className="min-w-0 px-1" variant={type === t.k ? "primary" : "secondary"} onPress={() => setType(t.k)}>
            {t.label}
          </Button>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-2">
        <TextField className={`min-w-0 ${type === "bp" ? "" : "col-span-2"}`} aria-label={type === "bp" ? "Верхнее" : "Значение"} value={a} onChange={setA}>
          <Input inputMode="decimal" className="text-xl" placeholder={type === "bp" ? "Верхнее" : type === "sugar" ? "ммоль/л" : "удары"} variant="secondary" />
        </TextField>
        {type === "bp" && (
          <TextField className="min-w-0" aria-label="Нижнее" value={b} onChange={setB}>
            <Input inputMode="numeric" className="text-xl" placeholder="Нижнее" variant="secondary" />
          </TextField>
        )}
        <Button className="col-span-2 h-14 w-full text-xl font-bold" size="lg" isDisabled={!a || (type === "bp" && !b)} onPress={submit}>
          Записать
        </Button>
      </div>
      {err && <p className="text-danger">{err}</p>}
      <BpChart log={log} />
      {[...log]
        .reverse()
        .slice(0, 20)
        .map((r) => {
          const lv = LEVEL[classify(r)];
          return (
            <div key={r.at} className="flex items-center gap-3 rounded-2xl bg-surface-secondary p-3">
              <span className="size-3 shrink-0 rounded-full" style={{ background: lv.color }} />
              <span className="min-w-0 flex-1">
                <span className="block text-xl font-bold first-letter:uppercase">{describe(r)}</span>
                <span className="block text-sm text-muted">
                  {new Date(r.at).toLocaleString("ru-RU", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" })} · {lv.label}
                </span>
              </span>
              <Button isIconOnly size="sm" aria-label="Удалить" variant="ghost" onPress={() => onDelete(r.at)}>
                ✕
              </Button>
            </div>
          );
        })}
      {!log.length && <p className="text-lg">Пока нет записей.</p>}
    </Sheet>
  );
}

export function SosSheet({ state, onClose, onSend, firstChild }) {
  return (
    <Sheet
      isOpen={state !== null}
      onOpenChange={(o) => !o && onClose()}
      icon={state === "sent" ? "✅" : "🆘"}
      title={state === "sent" ? "Дети получили сигнал" : state === "failed" ? "Не получилось отправить" : "Сообщить детям, что вам плохо?"}
    >
      {state === "ask" && (
        <Big variant="danger" className="h-20" onPress={onSend}>
          🆘 Да, отправить
        </Big>
      )}
      {state === "sending" && (
        <p className="flex items-center gap-3 text-xl">
          <Spinner /> Отправляю…
        </p>
      )}
      {(state === "sent" || state === "failed") && firstChild && <Big onPress={() => dial(firstChild.phone)}>📞 Позвонить: {firstChild.name}</Big>}
      <Big variant="danger-soft" onPress={() => dial("103")}>
        🚑 Скорая — 103
      </Big>
      <Button size="lg" variant="tertiary" className="w-full text-xl" onPress={onClose}>
        {state === "ask" ? "Нет, всё хорошо" : "Закрыть"}
      </Button>
    </Sheet>
  );
}

export function AlertSheet({ alert, onDone, onSnooze }) {
  return (
    <Sheet isOpen={Boolean(alert)} title="Пора!" icon={<WigglePill />} dismissable={false}>
      <p className="text-3xl leading-snug font-bold text-foreground">{alert?.text}</p>
      <p className="text-xl text-muted">Время: {alert?.time}</p>
      <Big className="h-20 text-3xl" onPress={onDone}>
        ✅ Готово
      </Big>
      <Button size="lg" variant="tertiary" className="w-full text-xl" onPress={onSnooze}>
        ⏰ Напомнить через 10 минут
      </Button>
    </Sheet>
  );
}

function WigglePill() {
  return (
    <motion.span
      className="inline-block"
      animate={{ rotate: [0, -14, 14, -10, 10, 0], scale: [1, 1.15, 1] }}
      transition={{ duration: 1.2, repeat: Infinity, repeatDelay: 1.5 }}
    >
      💊
    </motion.span>
  );
}
