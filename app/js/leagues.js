// Ліги як у Duolingo: тиждень (пн–нд), рейтинг за XP серед реальних гравців твоєї ліги.
// Топ-7 переходять у вищу лігу, останні 5 — у нижчу. Дані — Firestore (той самий проєкт Firebase, що й акаунти).
// Без підключеного сервера або без входу показується лише власний тижневий прогрес — без вигаданих суперників.
import * as store from './store.js';
import { AUTH } from './config.js';
import { currentUser, getIdToken } from './auth.js';

export const TIERS = [
  { id: 'bronze', c: ['#d08a4f', '#9b5b2b'] }, { id: 'silver', c: ['#c9d1da', '#8b97a5'] }, { id: 'gold', c: ['#ffd24d', '#e6a100'] },
  { id: 'sapphire', c: ['#4d8dff', '#1b4fd6'] }, { id: 'ruby', c: ['#ff5a76', '#c0163d'] }, { id: 'emerald', c: ['#33d17a', '#109651'] },
  { id: 'amethyst', c: ['#b07cff', '#7339d6'] }, { id: 'pearl', c: ['#ffe9f2', '#e0b6cc'] }, { id: 'obsidian', c: ['#4b4b57', '#17171d'] },
  { id: 'diamond', c: ['#8ef0ff', '#4aa8ff'] },
];
export const PROMOTE = 7, DEMOTE = 5;

export function weekKey(d = new Date()) {
  const x = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const day = x.getUTCDay() || 7;
  x.setUTCDate(x.getUTCDate() + 4 - day);
  const y = x.getUTCFullYear();
  const wk = Math.ceil(((x - Date.UTC(y, 0, 1)) / 864e5 + 1) / 7);
  return `${y}-W${String(wk).padStart(2, '0')}`;
}
export function weekEndsIn() {
  const now = new Date();
  const end = new Date(now);
  end.setDate(now.getDate() + ((7 - now.getDay()) % 7));
  end.setHours(23, 59, 59, 999);
  return end - now;
}
export const weekXP = () => { const w = store.get('weekXP'); return w?.week === weekKey() ? w.xp : 0; };
export function trackWeekXP(n) {
  const wk = weekKey();
  store.update('weekXP', (w) => (w?.week === wk ? { week: wk, xp: w.xp + n } : { week: wk, xp: n }));
  scheduleSync();
}
export const tierIndex = () => Math.min(TIERS.length - 1, Math.max(0, store.get('leagueTier') || 0));
export const leaguesReady = () => !!(AUTH.firebaseApiKey && AUTH.firebaseProjectId);

const FS = () => `https://firestore.googleapis.com/v1/projects/${AUTH.firebaseProjectId}/databases/(default)/documents`;
const group = (week, tier) => `leagues/${week}_${TIERS[tier].id}`;

async function fsFetch(url, opts = {}) {
  const token = await getIdToken();
  const r = await fetch(url, { ...opts, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` } });
  if (!r.ok) throw new Error('firestore ' + r.status);
  return r.json();
}

let syncTimer = null;
function scheduleSync() {
  if (!leaguesReady() || !currentUser()) return;
  clearTimeout(syncTimer);
  syncTimer = setTimeout(() => pushMyScore().catch(() => {}), 4000);
}
export async function pushMyScore() {
  const u = currentUser();
  if (!leaguesReady() || !u) return;
  const doc = `${FS()}/${group(weekKey(), tierIndex())}/players/${u.uid}`;
  await fsFetch(`${doc}?updateMask.fieldPaths=name&updateMask.fieldPaths=xp&updateMask.fieldPaths=photo&updateMask.fieldPaths=at`, {
    method: 'PATCH',
    body: JSON.stringify({ fields: {
      name: { stringValue: (u.name || u.email.split('@')[0]).slice(0, 30) }, xp: { integerValue: String(weekXP()) },
      photo: { stringValue: u.photo || '' }, at: { timestampValue: new Date().toISOString() },
    } }),
  });
}
export async function loadBoard(week = weekKey(), tier = tierIndex()) {
  const res = await fsFetch(`${FS()}/${group(week, tier)}:runQuery`, {
    method: 'POST',
    body: JSON.stringify({ structuredQuery: { from: [{ collectionId: 'players' }], orderBy: [{ field: { fieldPath: 'xp' }, direction: 'DESCENDING' }], limit: 50 } }),
  });
  return res.filter((r) => r.document).map((r) => ({
    uid: r.document.name.split('/').pop(), name: r.document.fields.name?.stringValue || '—',
    xp: Number(r.document.fields.xp?.integerValue || 0), photo: r.document.fields.photo?.stringValue || '',
  }));
}

// На початку нового тижня: підсумок минулого → підвищення/пониження ліги
export async function settleLastWeek() {
  if (!leaguesReady() || !currentUser()) return null;
  const last = weekKey(new Date(Date.now() - 7 * 864e5));
  if (store.get('leagueSettled') === last) return null;
  store.set('leagueSettled', last);
  try {
    const board = await loadBoard(last);
    const i = board.findIndex((p) => p.uid === currentUser().uid);
    if (i < 0) return null;
    let tier = tierIndex();
    if (i < PROMOTE && tier < TIERS.length - 1) tier++;
    else if (board.length > PROMOTE + DEMOTE && i >= board.length - DEMOTE && tier > 0) tier--;
    const moved = tier - tierIndex();
    store.set('leagueTier', tier);
    return { rank: i + 1, moved, tier };
  } catch { return null; }
}
