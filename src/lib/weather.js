// Погода и качество воздуха: Open-Meteo, бесплатно и без ключа.
const CODES = {
  0: "ясно", 1: "в основном ясно", 2: "переменная облачность", 3: "пасмурно",
  45: "туман", 48: "туман с изморозью", 51: "лёгкая морось", 53: "морось", 55: "сильная морось",
  61: "небольшой дождь", 63: "дождь", 65: "сильный дождь", 66: "ледяной дождь", 67: "сильный ледяной дождь",
  71: "небольшой снег", 73: "снег", 75: "сильный снег", 77: "снежная крупа",
  80: "ливень", 81: "ливень", 82: "сильный ливень", 85: "снегопад", 86: "сильный снегопад",
  95: "гроза", 96: "гроза с градом", 99: "сильная гроза с градом",
};

function airWord(pm) {
  if (pm == null) return null;
  if (pm <= 15) return "чистый";
  if (pm <= 35) return "нормальный";
  if (pm <= 55) return "загрязнённый, лучше не гулять долго";
  if (pm <= 150) return "плохой, лучше закрыть окна и остаться дома";
  return "очень плохой, не выходите без необходимости";
}

export async function getWeather({ lat, lon }) {
  const [w, a] = await Promise.all([
    fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,weather_code,wind_speed_10m&daily=temperature_2m_max,temperature_2m_min,weather_code,precipitation_probability_max&timezone=auto&forecast_days=2`).then((r) => r.json()),
    fetch(`https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${lat}&longitude=${lon}&current=pm2_5`).then((r) => r.json()).catch(() => null),
  ]);
  const d = w.daily;
  const pm = a?.current?.pm2_5 ?? null;
  return {
    temp: Math.round(w.current.temperature_2m),
    text: CODES[w.current.weather_code] || "",
    wind: Math.round(w.current.wind_speed_10m),
    today: { min: Math.round(d.temperature_2m_min[0]), max: Math.round(d.temperature_2m_max[0]), text: CODES[d.weather_code[0]], rain: d.precipitation_probability_max[0] },
    tomorrow: { min: Math.round(d.temperature_2m_min[1]), max: Math.round(d.temperature_2m_max[1]), text: CODES[d.weather_code[1]], rain: d.precipitation_probability_max[1] },
    pm25: pm == null ? null : Math.round(pm),
    air: airWord(pm),
  };
}

export function weatherForAI(w, city) {
  if (!w) return "Погода сейчас неизвестна.";
  return `Город: ${city}. Сейчас ${w.temp}°C, ${w.text}, ветер ${w.wind} км/ч. Сегодня от ${w.today.min} до ${w.today.max}°C, ${w.today.text}, вероятность осадков ${w.today.rain}%. Завтра от ${w.tomorrow.min} до ${w.tomorrow.max}°C, ${w.tomorrow.text}, осадки ${w.tomorrow.rain}%.` +
    (w.air ? ` Воздух сейчас: ${w.air} (PM2.5 = ${w.pm25}).` : "");
}

export async function geocode(name) {
  const r = await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(name)}&count=1&language=ru`).then((r) => r.json());
  const g = r.results?.[0];
  return g ? { name: g.name, lat: g.latitude, lon: g.longitude } : null;
}
