// Озвучка (аудіокнига): німецькі голоси пристрою, вибір голосу й швидкості, читання речення за реченням.
// Android/iOS — нативний синтез (@capacitor-community/text-to-speech), у браузері — Web Speech API.
// Голоси завантажуються безкоштовно в налаштуваннях телефона («Синтез мовлення» → Google / Apple, німецька).
import * as store from './store.js';

const native = () => window.Capacitor?.Plugins?.TextToSpeech;
let voicesCache = null;

/** @returns {Promise<Array<{id:number|string, name:string, lang:string}>>} німецькі голоси */
export async function germanVoices() {
  if (voicesCache) return voicesCache;
  if (native()) {
    try {
      const { voices } = await native().getSupportedVoices();
      voicesCache = (voices || []).map((v, i) => ({ id: i, name: v.name || v.voiceURI || `Voice ${i + 1}`, lang: v.lang || '' }))
        .filter((v) => /^de/i.test(v.lang));
    } catch { voicesCache = []; }
  } else if ('speechSynthesis' in window) {
    const get = () => speechSynthesis.getVoices();
    let list = get();
    if (!list.length) list = await new Promise((r) => { speechSynthesis.onvoiceschanged = () => r(get()); setTimeout(() => r(get()), 1200); });
    voicesCache = list.map((v) => ({ id: v.voiceURI, name: v.name, lang: v.lang })).filter((v) => /^de/i.test(v.lang));
  } else voicesCache = [];
  return voicesCache;
}

// Зрозумілі назви голосів: «Google Deutsch (жіночий)» замість «de-de-x-deb-local»
export function prettyVoice(v, i) {
  const n = v.name;
  const region = /AT|at-/.test(v.lang + n) ? ' 🇦🇹' : /CH|ch-/.test(v.lang + n) ? ' 🇨🇭' : '';
  if (/^de-de-x-/i.test(n)) return `Stimme ${i + 1}${/local/.test(n) ? '' : ' (online)'}${region}`;
  return n.replace(/Microsoft |Google |Apple /, '').replace(/\s*\(.*?\)\s*/g, ' ').trim() + region;
}

let speaking = false;
export const isSpeaking = () => speaking;

/** Озвучити текст; Promise завершується, коли фраза дочитана (або озвучку зупинили). */
export function speakText(text, { rate } = {}) {
  const voice = store.get('ttsVoice');
  rate = rate ?? store.get('ttsRate') ?? 0.95;
  speaking = true;
  if (native()) {
    return native().speak({ text, lang: 'de-DE', rate, pitch: 1, volume: 1, voice: typeof voice === 'number' ? voice : undefined, category: 'playback' })
      .catch(() => {}).finally(() => { speaking = false; });
  }
  return new Promise((resolve) => {
    if (!('speechSynthesis' in window)) { speaking = false; return resolve(); }
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'de-DE'; u.rate = rate;
    const v = speechSynthesis.getVoices().find((x) => x.voiceURI === voice) || speechSynthesis.getVoices().find((x) => /^de/i.test(x.lang));
    if (v) u.voice = v;
    u.onend = u.onerror = () => { speaking = false; resolve(); };
    speechSynthesis.speak(u);
  });
}
export function stopSpeaking() {
  speaking = false;
  if (native()) native().stop().catch(() => {});
  else if ('speechSynthesis' in window) speechSynthesis.cancel();
}
export async function openVoiceSettings() {
  try { await native()?.openInstall?.(); } catch {}
}
