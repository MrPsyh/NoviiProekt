// Асистентка Лесі: чат про німецьку.
// З сервером (ASSISTANT_URL, Claude) — вільна розмова; без нього — офлайн-пояснення слів зі словника
// й коротка граматика найчастіших тем.
import * as store from './store.js';
import { icon } from './icons.js';
import { t, uiLang } from './i18n.js';
import { $, esc, speak } from './ui.js';
import { lookup, headword, grammarLines, ipaToCyr, POS_NAME } from './lexicon.js';
import { translate } from './translate.js';
import { ASSISTANT_URL } from './config.js';
import { sticker } from './stickers.js';

const GRAMMAR = {
  articles: { re: /artikel|артикл|der.*die.*das|article/i,
    uk: 'Артиклі: der — чоловічий рід, die — жіночий і множина, das — середній. Рід треба вчити разом зі словом: «der Tisch», «die Lampe», «das Buch». Підказки: слова на -ung, -heit, -keit — die; на -chen, -lein — das. У картці слова артикль показано кольором.',
    ru: 'Артикли: der — мужской род, die — женский и множественное число, das — средний. Род учи вместе со словом: «der Tisch», «die Lampe», «das Buch». Подсказки: слова на -ung, -heit, -keit — die; на -chen, -lein — das.',
    en: 'Articles: der — masculine, die — feminine and plural, das — neuter. Learn the gender with each noun: “der Tisch”, “die Lampe”, “das Buch”. Hints: -ung, -heit, -keit → die; -chen, -lein → das.' },
  perfekt: { re: /perfekt|минул.*розмов|прошедш.*разговор|present perfect/i,
    uk: 'Perfekt — розмовний минулий час: haben/sein + Partizip II в кінці речення. «Ich habe gelesen», «Er ist gegangen». sein — з дієсловами руху й зміни стану (gehen, fahren, werden). Partizip: ge-…-t для слабких (gespielt), ge-…-en для сильних (gelesen).',
    ru: 'Perfekt — разговорное прошедшее время: haben/sein + Partizip II в конце предложения. «Ich habe gelesen», «Er ist gegangen». sein — с глаголами движения и изменения состояния.',
    en: 'Perfekt is the spoken past: haben/sein + past participle at the end. “Ich habe gelesen”, “Er ist gegangen”. Use sein with verbs of motion or change of state.' },
  praeteritum: { re: /präteritum|prateritum|претерит|simple past/i,
    uk: 'Präteritum — минулий час книжок і казок: «Es war einmal…», «Er ging», «sie sagte». Слабкі дієслова: основа + -te (sagte, spielte); сильні міняють голосну (gehen → ging, sehen → sah). Торкнись дієслова — Лесі покаже всі форми.',
    ru: 'Präteritum — прошедшее время книг и сказок: «Es war einmal…», «Er ging». Слабые глаголы: основа + -te (sagte); сильные меняют гласную (gehen → ging).',
    en: 'Präteritum is the past tense of books and fairy tales: “Es war einmal…”, “Er ging”. Weak verbs add -te (sagte); strong verbs change the vowel (gehen → ging).' },
  cases: { re: /akkusativ|dativ|genitiv|відмін|падеж|case/i,
    uk: 'Відмінки: Nominativ — хто? (der Hund), Akkusativ — кого/що? (den Hund), Dativ — кому? (dem Hund), Genitiv — чий? (des Hundes). Змінюється здебільшого артикль; у Dativ множини додається -n (den Kindern).',
    ru: 'Падежи: Nominativ — кто? (der Hund), Akkusativ — кого/что? (den Hund), Dativ — кому? (dem Hund), Genitiv — чей? (des Hundes). Меняется в основном артикль.',
    en: 'Cases: Nominative (der Hund), Accusative (den Hund), Dative (dem Hund), Genitive (des Hundes). Mostly the article changes; dative plural adds -n (den Kindern).' },
  separable: { re: /trennbar|відокремл|отделяем|separable|приставк/i,
    uk: 'Відокремлювані дієслова: префікс іде в кінець речення. aufstehen → «Ich stehe um 7 Uhr auf». anrufen → «Er ruft mich an». У Partizip ge стоїть посередині: aufgestanden, angerufen.',
    ru: 'Отделяемые приставки уходят в конец предложения: aufstehen → «Ich stehe um 7 Uhr auf». В Partizip ge в середине: aufgestanden.',
    en: 'Separable verbs send the prefix to the end: aufstehen → “Ich stehe um 7 Uhr auf”. In the participle ge goes in the middle: aufgestanden.' },
  wordorder: { re: /порядок|wortstellung|word order|друге місце|второе место/i,
    uk: 'Порядок слів: дієслово завжди на 2-му місці — «Heute lese ich ein Buch». У підрядному реченні (dass, weil, wenn) дієслово йде в кінець: «…, weil ich müde bin».',
    ru: 'Порядок слов: глагол всегда на 2-м месте — «Heute lese ich ein Buch». В придаточном (dass, weil, wenn) глагол в конце: «…, weil ich müde bin».',
    en: 'Word order: the verb is always second — “Heute lese ich ein Buch”. In subordinate clauses (dass, weil, wenn) it goes to the end: “…, weil ich müde bin”.' },
};

async function explainWord(word) {
  const [e] = await lookup(word);
  if (!e) return null;
  const lang = uiLang();
  let tr = e.en?.[0] || '';
  try { tr = (await translate(e.w)).text; } catch {}
  const lines = grammarLines(e).map(([k, v]) => `• ${k}: ${v}`).join('\n');
  const form = e.w.toLowerCase() !== word.toLowerCase() ? `«${word}» → ${headword(e)}\n` : '';
  return `${form}**${headword(e)}** — ${tr}\n${POS_NAME[lang]?.[e.p] || e.p}${e.ipa ? ` · ${e.ipa} ≈ ${ipaToCyr(e.ipa, lang === 'ru' ? 'ru' : 'uk')}` : ''}\n${lines}`;
}

async function offlineAnswer(q) {
  const lang = uiLang();
  for (const g of Object.values(GRAMMAR)) if (g.re.test(q)) return g[lang] || g.en;
  const quoted = /[«"„“']([^»"“”']+)[»"“”']/.exec(q)?.[1];
  const words = (quoted || q).match(/[A-Za-zÄÖÜäöüß]{2,}/g) || [];
  for (const w of words.reverse()) {
    const r = await explainWord(w);
    if (r) return r;
  }
  return t('lesiOffline');
}

async function askServer(history, context) {
  const r = await fetch(ASSISTANT_URL, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ messages: history.map((m) => ({ role: m.role, content: m.text })), lang: uiLang(), context }),
  });
  if (r.status === 429) return t('lesiBusy');
  const d = await r.json();
  if (!r.ok) throw new Error(d.error || 'server');
  return d.reply || t('lesiRefused');
}

const fmt = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/\n/g, '<br>');

export function renderAssistant(view) {
  const chat = store.get('chat') || [];
  const pending = store.get('askLesi');
  view.innerHTML = `<header class="top chat-top"><a class="icon-btn" href="#/home">${icon('chevron-left')}</a>
      <div class="chat-who"><span class="chat-ava">${sticker('read')}</span><div><b>Лесі</b><small>${ASSISTANT_URL ? t('lesiOnline') : t('lesiOfflineMode')}</small></div></div>
      <button class="icon-btn" id="clr" aria-label="clear">${icon('rotate-ccw')}</button></header>
    <div class="chat" id="chat"></div>
    <div class="chips chat-sugg" id="sugg">${['sugWord', 'sugPerfekt', 'sugArticles', 'sugOrder'].map((k) => `<button class="chip" data-q="${esc(t(k))}">${esc(t(k))}</button>`).join('')}</div>
    <form class="chat-input" id="cf"><input id="ci" autocomplete="off" placeholder="${t('askLesi')}"><button class="send" aria-label="send">${icon('send')}</button></form>`;
  const box = $('#chat');
  const draw = () => {
    const list = store.get('chat') || [];
    box.innerHTML = (list.length ? '' : `<div class="msg lesi">${fmt(t('lesiHello'))}</div>`) +
      list.map((m) => `<div class="msg ${m.role === 'user' ? 'me' : 'lesi'}">${fmt(m.text)}</div>`).join('');
    box.scrollTop = box.scrollHeight;
    scrollTo(0, document.body.scrollHeight);
  };
  draw();
  const send = async (text, context) => {
    text = text.trim();
    if (!text) return;
    const list = [...(store.get('chat') || []), { role: 'user', text }].slice(-30);
    store.set('chat', list);
    draw();
    box.insertAdjacentHTML('beforeend', '<div class="msg lesi typing"><i></i><i></i><i></i></div>');
    scrollTo(0, document.body.scrollHeight);
    let reply;
    try { reply = ASSISTANT_URL ? await askServer(list, context) : await offlineAnswer(text); }
    catch { reply = await offlineAnswer(text); }
    store.set('chat', [...list, { role: 'assistant', text: reply }].slice(-30));
    draw();
  };
  $('#cf').onsubmit = (e) => { e.preventDefault(); const v = $('#ci').value; $('#ci').value = ''; send(v); };
  $('#sugg').onclick = (e) => { const b = e.target.closest('[data-q]'); if (b) send(b.dataset.q); };
  $('#clr').onclick = () => { store.set('chat', []); draw(); };
  box.onclick = (e) => { const b = e.target.closest('b'); if (b) speak(b.textContent.replace(/^(der|die|das)\s+/, '')); };
  if (pending) { store.set('askLesi', null); send(pending.q, pending.context); }
}
