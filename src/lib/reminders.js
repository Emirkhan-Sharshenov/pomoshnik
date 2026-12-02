import { todayStr, timeStr } from "./storage.js";

export function newId() {
  return Math.random().toString(36).slice(2, 8);
}

export function normalizeTime(t) {
  const m = /^(\d{1,2})[:.](\d{2})$/.exec((t || "").trim());
  if (!m) return null;
  const h = Number(m[1]);
  const mm = Number(m[2]);
  if (h > 23 || mm > 59) return null;
  return `${String(h).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;
}

// Какие напоминания пора показать прямо сейчас.
export function dueReminders(reminders, fired, done, now = new Date()) {
  const d = todayStr(now);
  const t = timeStr(now);
  return reminders.filter((r) => {
    if (r.date && r.date !== d) return false;
    if (t < r.time) return false;
    if (fired[d]?.[r.id] || done[d]?.[r.id]) return false;
    const [h, m] = r.time.split(":").map(Number);
    const due = new Date(now);
    due.setHours(h, m, 0, 0);
    return now - due < 3 * 60 * 60 * 1000; // если опоздали больше чем на 3 часа — не тревожим
  });
}

export function nextReminder(reminders, done, now = new Date(), fired = {}) {
  const d = todayStr(now);
  const t = timeStr(now);
  return reminders
    .filter((r) => (!r.date || r.date === d) && r.time >= t && !done[d]?.[r.id] && !fired[d]?.[r.id])
    .sort((a, b) => a.time.localeCompare(b.time))[0];
}

export function describeReminders(reminders) {
  return reminders
    .map((r) => `[id ${r.id}] ${r.time} ${r.date ? `(только ${r.date})` : "(каждый день)"} — ${r.text}`)
    .join("; ");
}
