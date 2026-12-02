// Сообщения детям через их собственного Telegram-бота (бесплатно).
export async function sendTelegram(token, chatId, text) {
  if (!token || !chatId) return false;
  const body = new URLSearchParams({ chat_id: String(chatId), text });
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, { method: "POST", body });
    const data = await res.json();
    return Boolean(data.ok);
  } catch {
    return false;
  }
}

// Находит чаты, которые написали боту /start, чтобы получить их chat_id.
export async function findChats(token) {
  const res = await fetch(`https://api.telegram.org/bot${token}/getUpdates`);
  const data = await res.json();
  if (!data.ok) throw new Error(data.description || "Telegram error");
  const map = new Map();
  for (const u of data.result) {
    const chat = u.message?.chat || u.my_chat_member?.chat;
    if (chat) map.set(chat.id, [chat.first_name, chat.last_name].filter(Boolean).join(" ") || chat.title || String(chat.id));
  }
  return [...map].map(([id, name]) => ({ id, name }));
}

export async function notifyChildren(settings, text) {
  const targets = settings.children.filter((c) => c.tgChatId);
  const results = await Promise.all(targets.map((c) => sendTelegram(settings.tgToken, c.tgChatId, text)));
  return results.some(Boolean);
}
