// Акаунти Lesi: вхід через Google, Apple (iOS) та email/пароль.
// Бекенд — Firebase Authentication (безкоштовно до 50 000 активних користувачів на місяць).
//  • email/пароль — через REST API Firebase (потрібен лише AUTH.firebaseApiKey з config.js);
//  • Google / Apple — нативне вікно входу (@capgo/capacitor-social-login), токен обмінюється на акаунт Firebase.
// Поки ключі в config.js порожні, вхід вимкнений і застосунок працює в гостьовому режимі (нічого не падає).
import * as store from './store.js';
import { AUTH } from './config.js';

const ID = 'https://identitytoolkit.googleapis.com/v1/accounts';
const Social = () => window.Capacitor?.Plugins?.SocialLogin;
const platform = () => window.Capacitor?.getPlatform?.() || 'web';
export const authConfigured = () => !!AUTH.firebaseApiKey;
export const googleAvailable = () => authConfigured() && !!AUTH.googleWebClientId && !!Social();
export const appleAvailable = () => authConfigured() && platform() === 'ios' && !!Social();
export const currentUser = () => store.get('account') || null;

async function idt(path, body) {
  const r = await fetch(`${ID}:${path}?key=${AUTH.firebaseApiKey}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  const d = await r.json();
  if (!r.ok) throw new Error(d?.error?.message || 'AUTH_ERROR');
  return d;
}
function save(d, extra = {}) {
  const acc = {
    uid: d.localId, email: d.email || extra.email || '', name: d.displayName || d.fullName || extra.name || '',
    photo: d.photoUrl || extra.photo || '', provider: extra.provider || 'password',
    idToken: d.idToken, refreshToken: d.refreshToken, expires: Date.now() + (Number(d.expiresIn) || 3600) * 1000,
  };
  store.set('account', acc);
  return acc;
}

export async function signUpEmail(email, password, name) {
  const d = await idt('signUp', { email, password, returnSecureToken: true });
  if (name) await idt('update', { idToken: d.idToken, displayName: name, returnSecureToken: false }).catch(() => {});
  idt('sendOobCode', { requestType: 'VERIFY_EMAIL', idToken: d.idToken }).catch(() => {});
  return save(d, { name, provider: 'password' });
}
export async function signInEmail(email, password) {
  return save(await idt('signInWithPassword', { email, password, returnSecureToken: true }), { provider: 'password' });
}
export const resetPassword = (email) => idt('sendOobCode', { requestType: 'PASSWORD_RESET', email });

let socialReady = null;
function initSocial() {
  socialReady ||= Social().initialize({
    google: AUTH.googleWebClientId ? { webClientId: AUTH.googleWebClientId, iOSClientId: AUTH.googleIosClientId || undefined, mode: 'online' } : undefined,
    apple: platform() === 'ios' ? {} : undefined,
  });
  return socialReady;
}
async function withIdp(providerId, tokenField, token, extra) {
  const d = await idt('signInWithIdp', {
    postBody: `${tokenField}=${encodeURIComponent(token)}&providerId=${providerId}`,
    requestUri: 'http://localhost', returnIdpCredential: true, returnSecureToken: true,
  });
  return save(d, extra);
}
export async function signInGoogle() {
  await initSocial();
  const r = await Social().login({ provider: 'google', options: { scopes: ['email', 'profile'] } });
  const g = r.result || {};
  if (!g.idToken) throw new Error('GOOGLE_NO_TOKEN');
  return withIdp('google.com', 'id_token', g.idToken, { provider: 'google', email: g.profile?.email, name: g.profile?.name, photo: g.profile?.imageUrl });
}
export async function signInApple() {
  await initSocial();
  const r = await Social().login({ provider: 'apple', options: { scopes: ['email', 'name'] } });
  const a = r.result || {};
  if (!a.idToken) throw new Error('APPLE_NO_TOKEN');
  const name = [a.profile?.givenName, a.profile?.familyName].filter(Boolean).join(' ');
  return withIdp('apple.com', 'id_token', a.idToken, { provider: 'apple', email: a.profile?.email, name });
}
// Дійсний токен (Firebase видає його на 1 годину; оновлюємо через refresh token)
export async function getIdToken() {
  const acc = currentUser();
  if (!acc) throw new Error('NOT_SIGNED_IN');
  if (acc.expires > Date.now() + 60_000) return acc.idToken;
  const r = await fetch(`https://securetoken.googleapis.com/v1/token?key=${AUTH.firebaseApiKey}`, {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: `grant_type=refresh_token&refresh_token=${encodeURIComponent(acc.refreshToken)}`,
  });
  const d = await r.json();
  if (!r.ok) throw new Error(d?.error?.message || 'TOKEN');
  store.set('account', { ...acc, idToken: d.id_token, refreshToken: d.refresh_token, expires: Date.now() + Number(d.expires_in) * 1000 });
  return d.id_token;
}

export function signOut() {
  const acc = currentUser();
  if (acc?.provider === 'google' || acc?.provider === 'apple') Social()?.logout?.({ provider: acc.provider }).catch?.(() => {});
  store.set('account', null);
}
export async function deleteAccount() {
  const acc = currentUser();
  if (acc?.idToken) await idt('delete', { idToken: acc.idToken }).catch(() => {});
  signOut();
}

// Зрозумілі повідомлення замість кодів Firebase
export function authErrorKey(e) {
  const m = String(e?.message || e);
  if (/EMAIL_EXISTS/.test(m)) return 'errEmailExists';
  if (/INVALID_LOGIN_CREDENTIALS|INVALID_PASSWORD|EMAIL_NOT_FOUND/.test(m)) return 'errWrongPassword';
  if (/WEAK_PASSWORD/.test(m)) return 'errWeakPassword';
  if (/INVALID_EMAIL/.test(m)) return 'errEmail';
  if (/TOO_MANY/.test(m)) return 'errTooMany';
  if (/cancel/i.test(m)) return 'errCancelled';
  return 'errAuth';
}
