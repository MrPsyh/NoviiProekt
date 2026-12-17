// Завдання дня (як у Duolingo): 3 завдання щодня, за кожне +XP, за всі три — скриня.
import * as store from './store.js';
import { t } from './i18n.js';
import { addXP } from './xp.js';
import { toast } from './ui.js';
import { confetti } from './fun.js';

const POOL = [
  { kind: 'pages', goals: [8, 12, 20] },
  { kind: 'chapter', goals: [1, 1, 2] },
  { kind: 'words', goals: [3, 5, 8] },
  { kind: 'cards', goals: [10, 15, 25] },
  { kind: 'xp', goals: [30, 50, 80] },
  { kind: 'listen', goals: [1, 1, 1] },
];
export const QUEST_XP = 15;
export const CHEST_XP = 40;
export const QUEST_ICON = { pages: 'book-open', chapter: 'bookmark', words: 'plus', cards: 'layers', xp: 'zap', listen: 'headphones' };

// детермінований вибір на день
function seedFor(d) { let h = 0; for (const c of d) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; }
function makeDay(d) {
  let h = seedFor(d);
  const pool = [...POOL];
  const items = [];
  for (let i = 0; i < 3; i++) {
    h = (h * 1103515245 + 12345) >>> 0;
    const q = pool.splice(h % pool.length, 1)[0];
    items.push({ kind: q.kind, goal: q.goals[i], n: 0 });
  }
  return { date: d, items, chest: false };
}

export function todayQuests() {
  const d = store.today();
  let q = store.get('quests');
  if (!q || q.date !== d) { q = makeDay(d); store.set('quests', q); }
  return q;
}

export const questLabel = (it) => t('quest_' + it.kind, { n: it.goal });

/** Зарахувати прогрес. kind: pages|chapter|words|cards|xp|listen */
export function bumpQuest(kind, n = 1) {
  const q = structuredClone(todayQuests());
  let changed = false;
  const finished = [];
  for (const it of q.items) {
    if (it.kind !== kind || it.n >= it.goal) continue;
    it.n = Math.min(it.goal, it.n + n);
    changed = true;
    if (it.n >= it.goal) finished.push(it);
  }
  if (!changed) return;
  const allDone = q.items.every((it) => it.n >= it.goal) && !q.chest;
  if (allDone) q.chest = true;
  store.set('quests', q);
  for (const it of finished) {
    addXP(QUEST_XP, { quest: false });
    toast(`<div><b>${t('questDone')} +${QUEST_XP} XP</b><br><small>${questLabel(it)}</small></div>`);
  }
  if (allDone) {
    addXP(CHEST_XP, { quest: false });
    setTimeout(() => { confetti(); toast(`<b>${t('questChest', { xp: CHEST_XP })}</b>`, 3500); }, 900);
  }
}
