// Всё хранится только на этом телефоне (localStorage).
const PREFIX = "pomoshnik.";

export function load(key, fallback) {
  try {
    const raw = localStorage.getItem(PREFIX + key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

export function save(key, value) {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify(value));
  } catch {
    /* память переполнена или запрещена — работаем без сохранения */
  }
}

export const DEFAULT_SETTINGS = {
  parentName: "",
  geminiKey: "",
  model: "gemini-flash-latest",
  tgToken: "",
  children: [], // { name, phone, tgChatId }
  city: { name: "Бишкек", lat: 42.87, lon: 74.59 },
  speechRate: 0.9,
  scale: 112,
  notes: "", // что дети хотят, чтобы помощник знал: болезни, лекарства, аллергии
  checkInBy: "11:00", // если до этого времени нет «Я в порядке» — напомнить, через час сообщить детям
  autoListen: true, // слушать снова, если помощник задал вопрос
  theme: "auto", // auto | light | dark
};

export function todayStr(d = new Date()) {
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function timeStr(d = new Date()) {
  const p = (n) => String(n).padStart(2, "0");
  return `${p(d.getHours())}:${p(d.getMinutes())}`;
}
