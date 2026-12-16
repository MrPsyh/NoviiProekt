#!/usr/bin/env node
// Асистентка Лесі: сервер, який відповідає на питання про німецьку мову через Claude API.
// Ключ Anthropic лежить ТІЛЬКИ тут (змінна ANTHROPIC_API_KEY або профіль `ant auth login`), у застосунок не потрапляє.
//
// Запуск:  ANTHROPIC_API_KEY=... node server/assistant-proxy.js   (або: ant auth login, потім просто node ...)
// Потім у app/js/config.js:  ASSISTANT_URL = 'https://ваш-домен/assistant'
//
// Модель за замовчуванням — claude-opus-5-5 (найякісніші пояснення). Щоб зекономити, задайте ASSISTANT_MODEL.
// Увімкнено серверні резервні моделі (fallbacks: "default"): якщо основна модель відхилить запит,
// API сам перезапустить його на резервній, щоб користувач отримав відповідь.
'use strict';
const http = require('node:http');
const Anthropic = require('@anthropic-ai/sdk');

const PORT = Number(process.env.PORT || 8788);
const MODEL = process.env.ASSISTANT_MODEL || 'claude-opus-5-5';
const DAILY_LIMIT = Number(process.env.ASSISTANT_DAILY_LIMIT || 60); // запитів на день з однієї IP
const client = new Anthropic(); // ключ з ANTHROPIC_API_KEY або з профілю `ant auth login`

const LANGS = { uk: 'Ukrainian', ru: 'Russian', en: 'English', pl: 'Polish', tr: 'Turkish', es: 'Spanish', fr: 'French', it: 'Italian', pt: 'Portuguese' };
const system = (lang) => `You are Lesi, a friendly owl and German tutor inside the reading app "Lesi". Learners read real German books and ask you about words, grammar, sentences and the books themselves.
Answer in ${LANGS[lang] || 'the language the learner writes in'}. Keep German examples in German and give their translation.
Be concise: 2-6 short sentences or a short list; this is a phone chat. For a word, give the base form (with der/die/das for nouns), the meaning in context, and one tip about form or usage. For a sentence, translate it and explain the one or two grammar points that make it hard.
If the learner asks about something unrelated to learning German or the books, answer briefly and steer back to German.`;

const usage = new Map(); // ip -> { day, n }
function allowed(ip) {
  const day = new Date().toISOString().slice(0, 10);
  const u = usage.get(ip);
  if (!u || u.day !== day) { usage.set(ip, { day, n: 1 }); return true; }
  u.n++;
  return u.n <= DAILY_LIMIT;
}

http.createServer(async (req, res) => {
  const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
  const json = (status, body) => res.writeHead(status, { ...cors, 'Content-Type': 'application/json' }).end(JSON.stringify(body));
  if (req.method === 'OPTIONS') return res.writeHead(204, cors).end();
  if (req.method !== 'POST') return json(404, { error: 'not found' });
  if (!allowed(req.socket.remoteAddress)) return json(429, { error: 'daily_limit' });
  let body = '';
  for await (const c of req) { body += c; if (body.length > 40_000) return json(413, { error: 'too large' }); }
  let input;
  try { input = JSON.parse(body); } catch { return json(400, { error: 'bad json' }); }
  // історія чату з застосунку: лише ролі user/assistant і текст, останні 12 повідомлень
  const messages = (Array.isArray(input.messages) ? input.messages : [])
    .filter((m) => (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string' && m.content.trim())
    .slice(-12)
    .map((m) => ({ role: m.role, content: m.content.slice(0, 4000) }));
  if (!messages.length || messages[0].role !== 'user') return json(400, { error: 'no question' });
  if (input.context) messages[messages.length - 1].content += `\n\n(Context from the book I am reading: "${String(input.context).slice(0, 1500)}")`;

  try {
    const response = await client.beta.messages.create({
      model: MODEL,
      max_tokens: 16000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: 'low' }, // короткі відповіді в чаті: швидше й дешевше
      system: system(input.lang),
      messages,
    });
    if (response.stop_reason === 'refusal') return json(200, { reply: null, refused: true });
    const reply = response.content.filter((b) => b.type === 'text').map((b) => b.text).join('\n').trim();
    return json(200, { reply });
  } catch (e) {
    if (e instanceof Anthropic.RateLimitError) return json(429, { error: 'busy' });
    if (e instanceof Anthropic.AuthenticationError) { console.error('Невірний ключ Anthropic'); return json(500, { error: 'server' }); }
    if (e instanceof Anthropic.APIError) { console.error(`API ${e.status}:`, e.message); return json(502, { error: 'upstream' }); }
    console.error(e);
    return json(500, { error: 'server' });
  }
}).listen(PORT, () => console.log(`Lesi assistant: http://localhost:${PORT}  (model: ${MODEL})`));
