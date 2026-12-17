// Нагадування від Лесі (локальні сповіщення, без сервера).
// Плануємо окремі сповіщення на 7 днів уперед і пропускаємо сьогодні, якщо денну ціль уже виконано.
// План оновлюється при кожному відкритті застосунку, тож тексти й серія завжди актуальні.
import * as store from './store.js';
import { t } from './i18n.js';
import { todayXP } from './xp.js';

const LN = () => window.Capacitor?.Plugins?.LocalNotifications;
export const remindersAvailable = () => !!LN() && window.Capacitor?.getPlatform?.() !== 'web';
const IDS = [101, 102, 103, 104, 105, 106, 107];

export async function enableReminders() {
  if (!remindersAvailable()) return false;
  let p = await LN().checkPermissions();
  if (p.display !== 'granted') p = await LN().requestPermissions();
  if (p.display !== 'granted') return false;
  store.set('remindOn', true);
  await scheduleReminders();
  return true;
}
export async function disableReminders() {
  store.set('remindOn', false);
  if (remindersAvailable()) await LN().cancel({ notifications: IDS.map((id) => ({ id })) }).catch(() => {});
}

export async function scheduleReminders() {
  if (!remindersAvailable() || !store.get('remindOn')) return;
  const [hh, mm] = (store.get('remindTime') || '19:00').split(':').map(Number);
  await LN().cancel({ notifications: IDS.map((id) => ({ id })) }).catch(() => {});
  const doneToday = todayXP() >= store.get('dailyGoal');
  const streak = store.streak();
  const msgs = t('remindMsgs');
  const notifications = [];
  for (let i = 0; i < IDS.length; i++) {
    const at = new Date();
    at.setDate(at.getDate() + i);
    at.setHours(hh, mm, 0, 0);
    if (at <= new Date() || (i === 0 && doneToday)) continue;
    const body = (i <= 1 && streak > 1 ? t('remindStreak', { n: streak }) : msgs[(at.getDate() + i) % msgs.length]);
    notifications.push({ id: IDS[i], title: 'Lesi', body, schedule: { at, allowWhileIdle: true }, smallIcon: 'ic_stat_lesi', iconColor: '#0a66ff' });
  }
  if (notifications.length) await LN().schedule({ notifications }).catch(() => {});
}
