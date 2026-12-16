// Справжні підписки напряму через Google Play Billing / App Store StoreKit 2 (@capgo/native-purchases).
// Без сторонніх сервісів: досить створити підписку в Play Console (див. docs/LAUNCH.md).
// Ціни приходять з магазину у валюті користувача. Доки підписку в магазині не створено —
// показуємо ціни з config.js, а кнопка «Оформити» пояснює, що оплата скоро (промокоди працюють).
import * as store from './store.js';
import { BILLING } from './config.js';

const NP = () => window.Capacitor?.Plugins?.NativePurchases;
const platform = () => window.Capacitor?.getPlatform?.() || 'web';
const SUBS = 'subs';
export const billingReady = () => !!(NP() && (platform() === 'android' || platform() === 'ios'));

const DAY = 86400000;
let productsPromise = null;

async function loadProducts() {
  if (!billingReady()) return [];
  productsPromise ||= (async () => {
    if (platform() === 'android') {
      const { products } = await NP().getProducts({ productIdentifiers: [BILLING.android.product], productType: SUBS });
      // на Android identifier = id базового плану (monthly / yearly)
      return (products || []).map((p) => ({
        id: p.identifier, raw: p, price: p.priceString,
        period: p.identifier === BILLING.android.plans.year ? 'year' : 'month',
      }));
    }
    const ids = [BILLING.ios.month, BILLING.ios.year];
    const { products } = await NP().getProducts({ productIdentifiers: ids, productType: SUBS });
    return (products || []).map((p) => ({ id: p.identifier, raw: p, price: p.priceString, period: p.identifier === BILLING.ios.year ? 'year' : 'month' }));
  })().catch(() => { productsPromise = null; return []; });
  return productsPromise;
}

const isOurs = (t) => platform() === 'android'
  ? t.productIdentifier === BILLING.android.product
  : [BILLING.ios.month, BILLING.ios.year].includes(t.productIdentifier);
const isActive = (t) => platform() === 'android'
  ? String(t.purchaseState) === '1'
  : t.isActive === true || (t.expirationDate && Date.parse(t.expirationDate) > Date.now());

function grant(t) {
  // Термін: дата з магазину, інакше 3 дні — при кожному запуску статус перевіряється знову.
  const exp = t?.expirationDate ? Date.parse(t.expirationDate) : 0;
  store.set('premiumUntil', exp > Date.now() ? exp : Date.now() + 3 * DAY);
  store.set('premiumSource', 'store');
}

/** Звірити Premium з магазином (запуск застосунку, «Відновити покупки»). */
export async function syncPremium() {
  if (!billingReady()) return false;
  const { purchases } = await NP().getPurchases({ productType: SUBS });
  const active = (purchases || []).find((t) => isOurs(t) && isActive(t));
  if (active) { grant(active); return true; }
  if (store.get('premiumSource') === 'store') { store.set('premiumUntil', 0); store.set('premiumSource', null); }
  return false;
}

export function initBilling() {
  if (!billingReady()) return Promise.resolve(false);
  return syncPremium().then(() => true).catch(() => false);
}

/** Плани з магазину: [{ id, period: 'month'|'year', price: '3,99 €', raw }] або [] якщо ще не створені. */
export async function getPlans() {
  const list = await loadProducts();
  return list.sort((a, b) => (a.period === 'year') - (b.period === 'year'));
}

/** @returns {Promise<'ok'|'cancelled'|'error'>} */
export async function buy(plan) {
  try {
    const opts = platform() === 'android'
      ? { productIdentifier: BILLING.android.product, planIdentifier: plan.id, productType: SUBS }
      : { productIdentifier: plan.id, productType: SUBS };
    const t = await NP().purchaseProduct(opts);
    grant(t);
    return 'ok';
  } catch (e) {
    return /cancel/i.test(`${e?.code || ''} ${e?.message || ''}`) ? 'cancelled' : 'error';
  }
}

export async function restore() {
  if (!billingReady()) return false;
  try { await NP().restorePurchases(); } catch {}
  return syncPremium();
}

export const manageSubscriptions = () => NP()?.manageSubscriptions?.();
export function linkAccount() {} // покупки прив'язані до акаунта Google Play / Apple ID
