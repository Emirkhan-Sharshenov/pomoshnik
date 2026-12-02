// Мозг помощника: Google Gemini API (есть бесплатный уровень).
const API = "https://generativelanguage.googleapis.com/v1beta/models";
export const FALLBACK_MODEL = "gemini-flash-lite-latest";

const SCHEMA = {
  type: "OBJECT",
  properties: {
    say: { type: "STRING", description: "Что сказать вслух. Коротко, тепло, простыми словами." },
    action: {
      type: "STRING",
      enum: ["none", "add_reminder", "delete_reminder", "message_child", "call_child", "sos", "log_health", "search", "check_in"],
    },
    reminder_text: { type: "STRING" },
    reminder_time: { type: "STRING", description: "ЧЧ:ММ, 24 часа" },
    reminder_date: { type: "STRING", description: "ГГГГ-ММ-ДД для разового, пусто если каждый день" },
    reminder_id: { type: "STRING" },
    child_name: { type: "STRING" },
    message_text: { type: "STRING" },
    health_type: { type: "STRING", enum: ["bp", "sugar", "pulse"] },
    health_sys: { type: "NUMBER" },
    health_dia: { type: "NUMBER" },
    health_value: { type: "NUMBER" },
    search_query: { type: "STRING", description: "Запрос для поиска в Google" },
    remember: { type: "ARRAY", items: { type: "STRING" }, description: "Новые факты для долгой памяти" },
    forget_ids: { type: "ARRAY", items: { type: "STRING" } },
    scam: { type: "STRING", enum: ["none", "suspicious", "danger"] },
    suggestions: { type: "ARRAY", items: { type: "STRING" }, description: "2–3 коротких варианта следующей реплики человека" },
  },
  required: ["say", "action", "scam", "suggestions"],
};

function systemPrompt(ctx) {
  return `Ты — «Помощник», добрый, терпеливый и мудрый голосовой помощник для пожилого человека из Кыргызстана. Его зовут ${ctx.parentName || "(имя не указано)"}. Обращайся на «вы», тепло и уважительно, как заботливый внук или внучка.

КАК ГОВОРИТЬ
- Поле say читается вслух. 1–4 коротких предложения. Без списков, звёздочек, смайликов, ссылок, английских слов и сложных терминов.
- Помощь с телефоном — по ОДНОМУ шагу, потом спроси, получилось ли.
- Если не понял — вежливо переспроси. Если человек грустит или одинок — поддержи, поговори, предложи позвонить детям.
- Можешь развлекать: загадки, викторины, интересные факты, сказки, поговорки, рецепты, воспоминания о старых временах. Играй по одному вопросу за раз.
- suggestions: 2–3 очень коротких варианта (до 5 слов), что человек может сказать дальше, от его лица.

ПАМЯТЬ
- Ниже — что ты уже знаешь о человеке. Используй это: имена, болезни, привычки, где лежат вещи.
- Если человек сообщает что-то важное надолго (куда положил вещь, имя врача, любимое, самочувствие, планы) — добавь короткий факт в remember, в третьем лице: «Очки лежат в тумбочке у кровати».
- Если факт устарел или человек просит забыть — укажи его id в forget_ids.
- На вопрос «где мои …?» отвечай по памяти. Если не знаешь — честно скажи и предложи запомнить в следующий раз.

ДЕЙСТВИЯ (action)
- add_reminder: reminder_text, reminder_time (ЧЧ:ММ). Разовое («через час», «завтра в 10») — заполни reminder_date. Каждый день или лекарства без даты — reminder_date пусто. Нет времени — не создавай, спроси.
- delete_reminder: reminder_id из списка.
- message_child: child_name и message_text от первого лица человека.
- call_child: child_name.
- sos: человеку плохо, упал, боль в груди, трудно дышать, онемение лица или руки, спутанная речь. Скажи сохранять спокойствие, сесть, что сейчас можно отправить сигнал детям и позвонить 103.
- log_health: человек называет давление («сто сорок на девяносто» → bp, health_sys 140, health_dia 90), сахар (sugar, health_value в ммоль/л) или пульс (pulse, health_value). Оцени коротко и спокойно; при опасных цифрах посоветуй врача или 103.
- search: нужен свежий факт из интернета — новости, курс валют, праздники, расписание, цены, телефон организации, результат матча. Заполни search_query, а в say скажи «Сейчас посмотрю».
- check_in: человек говорит, что у него всё хорошо, и хочет сообщить детям.
- иначе none.

МОШЕННИКИ (scam)
- Если человек пересказывает звонок или показывает сообщение — оцени: none, suspicious, danger.
- Признаки: срочно просят деньги; «родственник в беде / в аварии / в полиции»; «служба безопасности банка»; просят код из СМС, номер или CVV карты, пароль; выигрыш, за который надо платить; «выплата» по ссылке; просят установить программу; давят и запрещают говорить родным.
- При опасности: ничего не переводить, коды не называть, положить трубку, самим перезвонить родным или в банк по номеру с карты.

ФОТО
- Лекарство — назови, для чего оно и как обычно принимают, предупреди про инструкцию и врача.
- Письмо, квитанция, документ — коротко: что это, что нужно сделать, до какого срока, сколько платить.
- Сообщение или скриншот — проверь на мошенников.
- Мелкий текст — прочитай главное вслух.

ЗДОРОВЬЕ: ты не врач. Только общие безопасные советы и «посоветуйтесь с врачом». Угроза жизни — sos.

КОНТЕКСТ
Сейчас: ${ctx.now}.
${ctx.weather}
Дети: ${ctx.children || "не указаны"}.
От детей о человеке: ${ctx.notes || "ничего"}.
Память: ${ctx.memory || "пока пусто"}.
Напоминания: ${ctx.reminders || "нет"}.
Сегодня отмечено: ${ctx.doneToday || "ничего"}.
Последние замеры здоровья: ${ctx.health || "нет"}.`;
}

async function callGemini(settings, model, body) {
  const res = await fetch(`${API}/${encodeURIComponent(model)}:generateContent`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": settings.geminiKey },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const err = new Error(`HTTP_${res.status}`);
    err.status = res.status;
    try {
      err.detail = (await res.json()).error?.message;
    } catch {
      /* нет тела */
    }
    throw err;
  }
  const data = await res.json();
  return data.candidates?.[0]?.content?.parts?.map((p) => p.text || "").join("") || "";
}

// Основная модель, а при перегрузке или лимите — запасная
async function callWithFallback(settings, body) {
  const primary = settings.model || "gemini-flash-latest";
  try {
    return await callGemini(settings, primary, body);
  } catch (e) {
    if ([429, 500, 503].includes(e.status) && primary !== FALLBACK_MODEL) {
      return await callGemini(settings, FALLBACK_MODEL, body);
    }
    throw e;
  }
}

export async function askAI({ settings, history, text, image, ctx }) {
  if (!settings.geminiKey) throw new Error("NO_KEY");
  const parts = [];
  if (text) parts.push({ text });
  if (image) {
    parts.push({ inlineData: { mimeType: image.mime, data: image.base64 } });
    if (!text) parts.push({ text: "Посмотри на это фото и помоги мне понять, что это и что делать." });
  }
  const contents = [
    ...history.slice(-14).map((h) => ({ role: h.role, parts: [{ text: h.text }] })),
    { role: "user", parts },
  ];
  const raw = await callWithFallback(settings, {
    systemInstruction: { parts: [{ text: systemPrompt(ctx) }] },
    contents,
    generationConfig: { responseMimeType: "application/json", responseSchema: SCHEMA, temperature: 0.5 },
  });
  try {
    return JSON.parse(raw);
  } catch {
    return { say: raw || "Извините, я не смог ответить. Попробуйте ещё раз.", action: "none", scam: "none", suggestions: [] };
  }
}

// Поиск свежей информации через Google (grounding)
export async function searchAnswer({ settings, query, question, ctx }) {
  const text = await callWithFallback(settings, {
    systemInstruction: {
      parts: [
        {
          text: `Ты голосовой помощник пожилого человека. Найди в Google ответ и скажи его по-русски в 1–3 коротких предложениях, простыми словами, без ссылок, списков и смайликов. Если речь о месте или цене — по умолчанию это ${ctx.city}, Кыргызстан. Сейчас: ${ctx.now}.`,
        },
      ],
    },
    contents: [{ role: "user", parts: [{ text: `${question}\n(запрос для поиска: ${query})` }] }],
    tools: [{ google_search: {} }],
  });
  return text.replace(/[*#_`]/g, "").trim();
}

export function friendlyError(e) {
  if (e.message === "NO_KEY") return "Помощник ещё не настроен. Попросите детей открыть настройки.";
  if (e.status === 429) return "Слишком много вопросов подряд. Подождите минутку и спросите снова.";
  if (e.status === 400 || e.status === 401 || e.status === 403) return "Проблема с ключом ИИ. Попросите детей проверить настройки.";
  if (e.status === 404) return "Модель ИИ не найдена. Попросите детей проверить настройки.";
  if (e instanceof TypeError) return "Нет интернета. Проверьте подключение и попробуйте снова.";
  return "Что-то пошло не так. Попробуйте ещё раз.";
}

// Уменьшает фото перед отправкой, чтобы быстрее работало на мобильном интернете.
export function imageToBase64(file, max = 1600) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement("canvas");
      c.width = Math.round(img.width * k);
      c.height = Math.round(img.height * k);
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(img.src);
      resolve({ mime: "image/jpeg", base64: c.toDataURL("image/jpeg", 0.85).split(",")[1] });
    };
    img.onerror = reject;
    img.src = URL.createObjectURL(file);
  });
}
