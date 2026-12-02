// Дневник здоровья: давление, сахар, пульс. Пороговые значения — ориентир, не диагноз.

export function classify(r) {
  if (r.type === "bp") {
    if (r.sys >= 180 || r.dia >= 110 || r.sys < 80) return "danger";
    if (r.sys >= 140 || r.dia >= 90) return "high";
    if (r.sys < 90 || r.dia < 60) return "low";
    return "ok";
  }
  if (r.type === "sugar") {
    if (r.value >= 13.9 || r.value < 3.5) return "danger";
    if (r.value >= 7.8) return "high";
    if (r.value < 4) return "low";
    return "ok";
  }
  if (r.type === "pulse") {
    if (r.value >= 120 || r.value < 45) return "danger";
    if (r.value > 100) return "high";
    if (r.value < 55) return "low";
    return "ok";
  }
  return "ok";
}

export const LEVEL = {
  ok: { label: "норма", color: "var(--success)", emoji: "🟢" },
  high: { label: "повышено", color: "var(--warning)", emoji: "🟡" },
  low: { label: "понижено", color: "var(--warning)", emoji: "🟡" },
  danger: { label: "опасно", color: "var(--danger)", emoji: "🔴" },
};

export function describe(r) {
  if (r.type === "bp") return `давление ${r.sys}/${r.dia}`;
  if (r.type === "sugar") return `сахар ${r.value} ммоль/л`;
  return `пульс ${r.value}`;
}

export function makeRecord(type, a, b) {
  const at = new Date().toISOString();
  if (type === "bp") {
    const sys = Math.round(Number(a));
    const dia = Math.round(Number(b));
    if (!(sys > 50 && sys < 260 && dia > 30 && dia < 160)) return null;
    return { type, sys, dia, at };
  }
  const value = Number(String(a).replace(",", "."));
  if (type === "sugar" && !(value > 1 && value < 35)) return null;
  if (type === "pulse" && !(value > 25 && value < 230)) return null;
  return { type, value: type === "pulse" ? Math.round(value) : Math.round(value * 10) / 10, at };
}

export function healthForAI(log) {
  return log
    .slice(-6)
    .map((r) => `${new Date(r.at).toLocaleString("ru-RU", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}: ${describe(r)} (${LEVEL[classify(r)].label})`)
    .join("; ");
}
