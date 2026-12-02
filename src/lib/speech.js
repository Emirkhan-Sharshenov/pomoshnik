// Голос: распознавание речи и озвучка встроены в браузер и бесплатны.
export function speechInputSupported() {
  return Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);
}

let voicesCache = [];
function ruVoice() {
  if (!voicesCache.length && "speechSynthesis" in window) voicesCache = speechSynthesis.getVoices();
  const ru = voicesCache.filter((v) => v.lang?.toLowerCase().startsWith("ru"));
  return ru.find((v) => /google|natural|online/i.test(v.name)) || ru[0] || null;
}
if ("speechSynthesis" in window) {
  speechSynthesis.onvoiceschanged = () => (voicesCache = speechSynthesis.getVoices());
}

// Подписка на «помощник сейчас говорит» — для анимации шара.
const speakingListeners = new Set();
function setSpeaking(v) {
  speakingListeners.forEach((fn) => fn(v));
}
export function onSpeakingChange(fn) {
  speakingListeners.add(fn);
  return () => speakingListeners.delete(fn);
}

export function speak(text, rate = 0.9) {
  if (!("speechSynthesis" in window) || !text) return;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = "ru-RU";
  u.rate = rate;
  const v = ruVoice();
  if (v) u.voice = v;
  u.onstart = () => setSpeaking(true);
  u.onend = () => setSpeaking(false);
  u.onerror = () => setSpeaking(false);
  speechSynthesis.speak(u);
}

export function stopSpeaking() {
  if ("speechSynthesis" in window) speechSynthesis.cancel();
  setSpeaking(false);
}

export function startListening({ onInterim, onFinal, onEnd, onError }) {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) return null;
  const r = new SR();
  r.lang = "ru-RU";
  r.interimResults = true;
  r.continuous = false;
  r.maxAlternatives = 1;
  let finalText = "";
  r.onresult = (e) => {
    let interim = "";
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const t = e.results[i][0].transcript;
      if (e.results[i].isFinal) finalText += t;
      else interim += t;
    }
    onInterim?.(finalText + interim);
  };
  r.onerror = (e) => onError?.(e.error);
  r.onend = () => {
    if (finalText.trim()) onFinal?.(finalText.trim());
    onEnd?.();
  };
  r.start();
  return r;
}
