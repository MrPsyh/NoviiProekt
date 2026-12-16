// Справжні підписки: Google Play Billing та App Store через RevenueCat (@revenuecat/purchases-capacitor).
// Ціни приходять з магазину в валюті користувача; підписка відновлюється на новому телефоні.
// Поки ключі в config.js порожні — кнопка «Оформити» пояснює, що оплата ще не підключена (промокоди працюють).
import * as store from './store.js';
import { BILLING } from './config.js';

const RC = () => window.Capacitor?.Plugins?.Purchases;
const platform = () => window.Capacitor?.getPlatform?.() || 'web';
const apiKey = () => (platform() === 'ios' ? BILLING.revenueCatIosKey : platform() === 'android' ? BILLING.revenueCatAndroidKey : '');
export const billingReady = () => !!(RC() && apiKey());

let configured = null;
export function initBilling() {
  if (!billingReady()) return Promise.resolve(false);
  configured ||= RC().configure({ apiKey: apiKey(), appUserID: store.get('account')?.uid || null })
    .then(() => syncPremium()).then(() => true).catch(() => false);
  return configured;
}

// Стан підписки з магазину → у застосунок
function applyCustomerInfo(info) {
  const ent = info?.entitlements?.active?.[BILLING.entitlement];
  if (ent) {
    store.set('premiumUntil', ent.expirationDate ? Date.parse(ent.expirationDate) : store.FOREVER);
    store.set('premiumSource', 'store');
    return true;
  }
  if (store.get('premiumSource') === 'store') { store.set('premiumUntil', 0); store.set('premiumSource', null); }
  return false;
}
export async function syncPremium() {
  const { customerInfo } = await RC().getCustomerInfo();
  return applyCustomerInfo(customerInfo);
}

/** Пакети з магазину: [{ id, period: 'month'|'year'|'lifetime', price: '3,99 €', raw }] */
export async function getPlans() {
  if (!(await initBilling())) return null;
  const offerings = await RC().getOfferings();
  const pkgs = offerings?.current?.availablePackages || [];
  return pkgs.map((p) => ({
    id: p.identifier, raw: p, price: p.product?.priceString,
    period: { MONTHLY: 'month', ANNUAL: 'year', LIFETIME: 'lifetime', WEEKLY: 'week' }[p.packageType] || 'month',
  }));
}

/** @returns {Promise<'ok'|'cancelled'|'error'>} */
export async function buy(plan) {
  try {
    const { customerInfo } = await RC().purchasePackage({ aPackage: plan.raw });
    return applyCustomerInfo(customerInfo) ? 'ok' : 'error';
  } catch (e) {
    return e?.userCancelled || /cancel/i.test(e?.code || e?.message || '') ? 'cancelled' : 'error';
  }
}
export async function restore() {
  if (!(await initBilling())) return false;
  const { customerInfo } = await RC().restorePurchases();
  return applyCustomerInfo(customerInfo);
}
// Прив'язати покупки до акаунта (щоб Premium був на всіх пристроях користувача)
export async function linkAccount(uid) {
  if (!(await initBilling()) || !uid) return;
  try { const { customerInfo } = await RC().logIn({ appUserID: uid }); applyCustomerInfo(customerInfo); } catch {}
}
