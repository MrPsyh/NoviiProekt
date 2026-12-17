import * as store from './store.js';
import { icon } from './icons.js';
import { t, setUiLang, defaultUiLang, TARGET_LANGS, UI_LANGS } from './i18n.js';
import { translate } from './translate.js';
import { redeem, checkRevoked } from './promo.js';
import { $, $$, esc, openSheet, closeSheet, toast } from './ui.js';
import { applyTheme } from './theme.js';
import { sticker, hydrateStickers, LOGO_MARK } from './stickers.js';
import { loadIndex, loadBook, resetIndex, COLLECTION_ORDER, COLLECTION_ICON, LEVELS, readingMinutes } from './library.js';
import { searchGutenberg, toMeta } from './gutenberg.js';
import { renderReader, renderText, initSelection, selbarLabels, teardownReader } from './reader.js';
import { renderLearn, renderStudy, renderAchievements } from './learn.js';
import { renderHome, topStats } from './home.js';
import { levelInfo } from './xp.js';
import { PLANS, ADS } from './config.js';
import { TIERS, PROMOTE, DEMOTE, weekKey, weekEndsIn, weekXP, tierIndex, leaguesReady, pushMyScore, loadBoard, settleLastWeek } from './leagues.js';
import { iconSvg } from './icons.js';
import { renderAssistant } from './assistant.js';
import { confetti } from './fun.js';
import { remindersAvailable, enableReminders, disableReminders, scheduleReminders } from './reminders.js';
import { billingReady, initBilling, getPlans, buy, restore, linkAccount, manageSubscriptions } from './billing.js';
import { authConfigured, googleAvailable, appleAvailable, currentUser, signUpEmail, signInEmail, signInGoogle, signInApple, resetPassword, signOut, deleteAccount, authErrorKey } from './auth.js';
import { watchForPremiumHour, initAds, showRewarded } from './ads.js';

const view = $('#view');
const tabbar = $('#tabbar');

const fmtDate = (ts) => new Date(ts).toLocaleString(store.get('uiLang') || 'uk', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });
function premiumStatus() {
  const u = store.get('premiumUntil');
  if (u === store.FOREVER) return t('statusForever');
  if (u > Date.now()) return t('statusActive', { date: fmtDate(u) });
  return t('statusFree');
}
const desc = (b) => b.description?.[store.get('uiLang')] || b.description?.en || '';
const locked = (b) => b.premium && !store.isPremium() && !(store.get('unlocked') || []).includes(b.id);

// ---------- навчання при першому запуску ----------
function renderOnboarding(step = 0) {
  tabbar.hidden = true;
  const total = 5;
  const demo = 'Der kleine Hund spielt heute im Park.';
  const bodies = [
    () => `<img class="ob-brand" src="brand.png" alt="Lesi"><h1>${t('ob1Title')}</h1><p>${t('ob1Text')}</p>
      <div class="ob-levels">${LEVELS.map((l) => `<span class="lvl lvl-${l}">${l}</span>`).join('')}</div>`,
    () => `<div class="ob-sticker small" data-sticker="globe"></div><h1>${t('ob2Title')}</h1><p>${t('ob2Text')}</p>
      <div class="lang-grid">${TARGET_LANGS.map((l) => `<button class="lang ${l.code === store.get('targetLang') ? 'on' : ''}" data-code="${l.code}"><span>${l.flag}</span>${esc(l.name)}</button>`).join('')}</div>`,
    () => `<div class="ob-sticker" data-sticker="read"></div><h1>${t('ob3Title')}</h1><p>${t('ob3Text')}</p>
      <div class="demo"><p class="demo-text" lang="de">${renderText(demo)}</p><div class="demo-out" id="demoOut">👆 ${t('tapHint')}</div></div>`,
    () => `<div class="ob-sticker" data-sticker="think"></div><h1>${t('ob4Title')}</h1><p>${t('ob4Text')}</p>
      <div class="demo"><p class="demo-text" lang="de"><mark>Berlin ist sehr schön</mark>, sagt der Mann.</p>
      <div class="demo-pill">${icon('languages')} ${t('translate')}</div></div>`,
    () => `<div class="ob-sticker" data-sticker="party"></div><h1>${t('ob5Title')}</h1><p>${t('ob5Text')}</p>
      <div class="demo mini-card"><b>der Hund</b><span>→</span><b class="tr">${esc(store.get('targetLang') === 'en' ? 'dog' : store.get('targetLang') === 'ru' ? 'собака' : 'собака')}</b></div>`,
  ];
  const canNext = step !== 1 || store.get('targetLang');
  view.innerHTML = `<section class="onboarding watermark">
    <div class="ob-top">${step > 0 ? `<button class="link" id="obBack">← ${t('back')}</button>` : '<span></span>'}
      <span class="brand"><i class="logo">${LOGO_MARK}</i>Lesi</span></div>
    <div class="ob-body" key="${step}">${bodies[step]()}</div>
    <div class="ob-bottom"><div class="dots">${Array.from({ length: total }, (_, i) => `<span class="dot ${i === step ? 'on' : ''}"></span>`).join('')}</div>
      <button class="btn big" id="obNext" ${canNext ? '' : 'disabled'}>${step === total - 1 ? t('start') : t('next')}</button></div>
  </section>`;
  hydrateStickers(view);
  $('#obBack')?.addEventListener('click', () => renderOnboarding(step - 1));
  $('#obNext').onclick = () => {
    if (step < total - 1) return renderOnboarding(step + 1);
    store.set('onboarded', true);
    location.hash = currentUser() || store.get('authSkipped') ? '#/home' : '#/auth/signup';
    route();
  };
  $$('.lang', view).forEach((b) => (b.onclick = () => {
    store.set('targetLang', b.dataset.code);
    store.set('uiLang', defaultUiLang(b.dataset.code));
    setUiLang(store.get('uiLang'));
    renderOnboarding(1);
  }));
  $$('.demo-text .w', view).forEach((w) => (w.onclick = async () => {
    $$('.w.active', view).forEach((x) => x.classList.remove('active'));
    w.classList.add('active');
    const out = $('#demoOut');
    out.textContent = t('translating');
    try { out.innerHTML = `<b>${esc(w.textContent)}</b> — ${esc((await translate(w.textContent)).text)}`; }
    catch { out.textContent = t('trError'); }
  }));
}

// ---------- бібліотека ----------
let query = '';
let level = 'all';
const coverSrc = (b) => b.cover || `covers/${b.id}.svg`;
// якщо обкладинки немає (рідко) — показуємо назву на «тканинній» палітурці
const hue = (id) => [...id].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 360, 7);
const coverImg = (b) => `<div class="cover ${locked(b) ? 'is-locked' : ''}" style="--h:${hue(b.id)}" data-title="${esc(b.title)}" data-author="${esc(b.author)}">
  <img src="${coverSrc(b)}" alt="" loading="lazy" decoding="async" onerror="this.parentElement.classList.add('nocover');this.remove()">
  ${locked(b) ? `<i class="lock">${icon('lock')}</i>` : ''}${b.remote && !b.local ? '' : ''}${progressBar(b)}${rating(b.id) ? `<i class="my-rate">${icon('star')}${rating(b.id)}</i>` : ''}</div>`;
function progressBar(b) {
  const p = store.get('progress')[b.id];
  if (!p?.pct) return '';
  return `<div class="cover-prog"><div style="width:${Math.round((p.done ? 1 : p.pct) * 100)}%"></div></div>`;
}
const rating = (id) => store.get('ratings')?.[id] || 0;
const bookTile = (b) => `<button class="tile" data-book="${b.id}">${coverImg(b)}<strong>${esc(b.title)}</strong><small>${esc(b.author)}</small></button>`;
// популярність: власна оцінка читача + реальні завантаження в Project Gutenberg
const popularity = (b) => rating(b.id) * 5000 + (b.downloads || 0) + (b.remote ? 0 : 2500);
const PAGE = 60;

function grid(list, more = PAGE) {
  return `<div class="grid">${list.slice(0, more).map(bookTile).join('')}</div>
    ${list.length > more ? `<button class="btn ghost big more" data-more="${more + PAGE}">${t('showMore')} (${list.length - more})</button>` : ''}`;
}
function wireMore(container, list) {
  container.onclick = (e) => {
    const m = e.target.closest('[data-more]');
    if (m) { container.innerHTML = grid(list, Number(m.dataset.more)); }
  };
}

// Популярні книжки, які ще захищені авторським правом: пояснюємо, чому їх немає
const PROTECTED = [
  { re: /prinz|prince|принц|exup/i, until: { uk: 'у Франції до 2032, у США до кінця 2038 року', ru: 'во Франции до 2032, в США до конца 2038 года', en: 'in France until 2032 and in the US until the end of 2038' } },
  { re: /murakami|мураками|муракамі/i, until: { uk: 'автор живий — потрібна ліцензія видавця', ru: 'автор жив — нужна лицензия издателя', en: 'the author is alive — a publisher licence is needed' } },
  { re: /remarque|ремарк|lissabon|westen nichts|drei kameraden/i, until: { uk: 'до 31.12.2040', ru: 'до 31.12.2040', en: 'until 31 Dec 2040' } },
  { re: /hesse|siddhartha|steppenwolf|гессе/i, until: { uk: 'до 31.12.2032', ru: 'до 31.12.2032', en: 'until 31 Dec 2032' } },
  { re: /kästner|kaestner|emil und|кестнер/i, until: { uk: 'до 31.12.2044', ru: 'до 31.12.2044', en: 'until 31 Dec 2044' } },
  { re: /michael ende|momo|unendliche/i, until: { uk: 'до 31.12.2065', ru: 'до 31.12.2065', en: 'until 31 Dec 2065' } },
];
const protectedNote = (q) => {
  const hit = q.length > 3 && PROTECTED.find((p) => p.re.test(q));
  if (!hit) return '';
  const l = store.get('uiLang') || 'uk';
  return `<div class="card prot-note"><b>©</b><div>${t('protectedNote')} <b>${esc(hit.until[l] || hit.until.en)}</b>. ${t('protectedNote2')}</div></div>`;
};

async function renderLibrary() {
  const books = await loadIndex();
  const ql = query.toLowerCase().trim();
  const filtered = books.filter((b) => (level === 'all' || b.level === level) &&
    (!ql || `${b.title} ${b.subtitle || ''} ${b.author} ${b.translator || ''}`.toLowerCase().includes(ql)));
  const recent = books.map((b) => ({ b, p: store.get('progress')[b.id] })).filter((x) => x.p && !x.p.done && !locked(x.b))
    .sort((a, b) => b.p.at - a.p.at)[0];
  const mine = books.filter((b) => b.imported || (store.get('progress')[b.id] && b.remote));
  view.innerHTML = `
    <header class="top lib-top"><div><small class="muted">${t('hello')}</small><h1>${t('tabLibrary')}</h1></div>
      ${topStats(false)}</header>
    <div class="search-row"><input class="search" id="q" type="search" placeholder="${t('searchN', { n: books.length.toLocaleString() })}" value="${esc(query)}">
      <a class="icon-btn add-book" href="#/import" title="${t('addBook')}">＋</a></div>
    <div class="chips">${['all', ...LEVELS].map((l) => `<button class="chip ${l === level ? 'on' : ''}" data-l="${l}">${l === 'all' ? t('levelAll') : l}</button>`).join('')}</div>
    ${recent && !ql && level === 'all' ? `<button class="continue" data-book="${recent.b.id}">
      <img src="${coverSrc(recent.b)}" alt=""><div><small>${t('continue')}</small><strong>${esc(recent.b.title)}</strong>
      <span class="muted">${esc(recent.b.author)}</span><div class="bar"><div style="width:${Math.round(recent.p.pct * 100)}%"></div></div></div>
      <span class="play">${icon('play')}</span></button>` : ''}
    <div id="shelves"></div>`;
  const shelves = $('#shelves');
  if (ql || level !== 'all') {
    const wordRe = new RegExp('(^|[\\s\\-–(„"])' + ql.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    const rank = (b) => popularity(b) + (wordRe.test(b.title) ? 1e8 : wordRe.test(b.author) ? 5e7 : 0);
    const sorted = ql ? [...filtered].sort((a, b) => rank(b) - rank(a)) : [...filtered].sort((a, b) => popularity(b) - popularity(a));
    shelves.innerHTML = protectedNote(query) + (sorted.length ? grid(sorted)
      : `<div class="empty"><div class="empty-sticker" data-sticker="think"></div><p>${t('nothingFound')}</p>
         <a class="btn" href="#/import?q=${encodeURIComponent(query)}">＋ ${t('importSearch')}</a></div>`);
    wireMore(shelves, sorted);
  } else {
    const shelf = (id, icon, title, list, href) => list.length ? `<section class="shelf"><div class="shelf-head"><h2>${icon} ${title}</h2>
      <a href="${href}">${t('seeAll')} ${list.length.toLocaleString()} ›</a></div>
      <div class="shelf-row">${list.slice(0, 20).map(bookTile).join('')}</div></section>` : '';
    const top = [...books].sort((a, b) => popularity(b) - popularity(a));
    shelves.innerHTML = shelf('mine', icon('download'), t('myBooks'), mine, '#/c/mine') + shelf('top', icon('flame'), t('popular'), top, '#/c/top') +
      COLLECTION_ORDER.map((c) => {
        const list = books.filter((b) => b.collections.includes(c)).sort((a, b) => popularity(b) - popularity(a));
        return shelf(c, COLLECTION_ICON[c], t('collections.' + c), list, `#/c/${c}`);
      }).join('') + `<a class="card import-cta" href="#/import"><span>＋</span><div><b>${t('addBook')}</b><small>${t('addBookSub')}</small></div></a>`;
  }
  hydrateStickers(view);
  const q = $('#q');
  let deb;
  q.oninput = () => {
    clearTimeout(deb);
    deb = setTimeout(() => { query = q.value; renderLibrary().then(() => { const n = $('#q'); n.focus(); n.setSelectionRange(n.value.length, n.value.length); }); }, 220);
  };
  $$('.chip', view).forEach((c) => (c.onclick = () => { level = c.dataset.l; renderLibrary(); }));
}

async function renderCollection(id) {
  const all = await loadIndex();
  const list = (id === 'top' ? all : id === 'mine' ? all.filter((b) => b.imported || (store.get('progress')[b.id] && b.remote)) : all.filter((b) => b.collections.includes(id)))
    .sort((a, b) => popularity(b) - popularity(a));
  const title = id === 'top' ? `${icon('flame')} ${t('popular')}` : id === 'mine' ? `${icon('download')} ${t('myBooks')}` : `${COLLECTION_ICON[id] || ''} ${t('collections.' + id)}`;
  view.innerHTML = `<header class="top"><a class="icon-btn" href="#/library">${icon('chevron-left')}</a><h1 class="h-coll">${title}</h1><span class="muted">${list.length}</span></header>
    <div id="cg">${grid(list)}</div>`;
  wireMore($('#cg'), list);
}

const unlocked = (id) => (store.get('unlocked') || []).includes(id);
async function bookSheet(id) {
  const b = (await loadIndex()).find((x) => x.id === id);
  if (!b) return;
  const p = store.get('progress')[b.id];
  const my = rating(b.id);
  openSheet(`<div class="book-detail">
      <div class="bd-cover-wrap">${coverImg(b)}</div>
      <div class="bd-meta"><span class="lvl lvl-${b.level}">${b.level}</span>
        <h2>${esc(b.title)}</h2>${b.subtitle ? `<div class="bd-sub">${esc(b.subtitle)}</div>` : ''}
        <div class="muted">${esc(b.author)}${b.authorYears ? ` (${esc(b.authorYears)})` : ''}</div>
        <div class="bd-facts">${b.words ? `<span>${icon('book-open')} ${b.words.toLocaleString()} ${t('words')}</span><span>${icon('timer')} ${readingMinutes(b.words)} ${t('minutes')}</span>` : ''}
        ${b.chapters > 1 ? `<span>${icon('list-ordered')} ${b.chapters} ${t('chapters')}</span>` : ''}${b.downloads ? `<span>${icon('download')} ${b.downloads.toLocaleString()}</span>` : ''}</div></div>
    </div>
    <div class="stars" id="stars">${[1, 2, 3, 4, 5].map((n) => `<button data-star="${n}" class="${n <= my ? 'on' : ''}" aria-label="${n}">${icon('star')}</button>`).join('')}<small>${my ? t('yourRating') : t('rateBook')}</small></div>
    ${desc(b) ? `<p class="bd-desc">${esc(desc(b))}</p>` : b.subjects?.length ? `<p class="bd-desc muted">${b.subjects.map(esc).join(' · ')}</p>` : ''}
    <p class="bd-source">${b.license ? `© ${esc(b.author)} · ${t('licensedBy')}: ${esc(b.license.licensor)}${b.license.contract ? ` (${esc(b.license.contract)})` : ''}` : `© ${t('publicDomain')}`}${b.year ? ` · ${esc(b.year)}` : ''}${b.translator ? ` · ${t('translationBy')}: ${esc(b.translator)}` : ''}${b.source?.name ? ` · ${t('source')}: ${esc(b.source.name)}` : ''}
      ${b.coverCredit ? `<br>${t('coverArt')}: ${esc(b.coverCredit.artist || '—')}${b.coverCredit.date ? ` (${esc(b.coverCredit.date)})` : ''} · ${esc(b.coverCredit.license || '')}` : ''}</p>
    <div class="sheet-actions">${locked(b)
      ? `<button class="btn" id="gp">${icon('crown')} ${t('goPremium')}</button><button class="btn ghost" id="ad1">${icon('play')} ${t('unlockByAd')}</button>`
      : `<a class="btn" href="#/read/${b.id}/${p?.ch || 0}">${p ? t('continueBtn') : t('readBtn')}</a>`}</div>`);
  $('#gp') && ($('#gp').onclick = () => { closeSheet(); location.hash = '#/premium'; });
  $('#ad1') && ($('#ad1').onclick = async () => {
    if (await showRewarded()) { store.update('unlocked', (u) => [...(u || []), b.id]); closeSheet(); location.hash = `#/read/${b.id}/0`; }
  });
  $('#stars').onclick = (e) => {
    const s = e.target.closest('[data-star]');
    if (!s) return;
    store.update('ratings', (r) => ({ ...(r || {}), [b.id]: Number(s.dataset.star) }));
    $$('#stars button').forEach((x) => x.classList.toggle('on', Number(x.dataset.star) <= Number(s.dataset.star)));
    $('#stars small').textContent = t('yourRating');
  };
}

// ---------- додати книжку (пошук у Project Gutenberg) ----------
async function renderImport() {
  const q0 = decodeURIComponent((location.hash.split('?q=')[1] || '').replace(/\+/g, ' '));
  view.innerHTML = `<header class="top"><a class="icon-btn" href="#/library">${icon('chevron-left')}</a><h1 class="h-coll">${t('addBook')}</h1><span></span></header>
    <p class="muted">${t('importHelp')}</p>
    <form id="isf" class="search-row"><input class="search" id="iq" type="search" placeholder="${t('importPlaceholder')}" value="${esc(q0)}">
      <select id="ilang" class="lang-sel"><option value="de">DE</option><option value="">All</option></select>
      <button class="btn">${icon('search')}</button></form>
    <div id="ires"></div>`;
  const run = async () => {
    const q = $('#iq').value.trim();
    if (!q) return;
    const box = $('#ires');
    box.innerHTML = `<div class="empty"><div class="empty-sticker" data-sticker="read"></div><p>${t('searching')}</p></div>`;
    try {
      const res = await searchGutenberg(q, $('#ilang').value);
      box.innerHTML = res.length ? `<ul class="ilist">${res.map((r) => `<li>
          <img src="${r.cover ? esc(r.cover) : `covers/pg/${r.g}.jpg`}" alt="" loading="lazy" onerror="this.style.visibility='hidden'">
          <div><b>${esc(r.t)}</b><small>${esc(r.a)} ${r.ay ? `(${esc(r.ay)})` : ''}${r.tr ? ` · ${t('translationBy')}: ${esc(r.tr)}` : ''}</small>
          <small class="muted">${esc(r.lang)} · ${r.d.toLocaleString()} ⤓</small></div>
          ${r.free ? `<button class="btn small-btn" data-imp="${r.g}">${t('importBtn')}</button>` : `<span class="tag-prot">${t('protected')}</span>`}</li>`).join('')}</ul>`
        : `<div class="empty"><p>${t('nothingFound')}</p></div>`;
      box.onclick = async (e) => {
        const btn = e.target.closest('[data-imp]');
        if (!btn) return;
        if (!store.isPremium() && !(await showRewarded())) return;
        const r = res.find((x) => String(x.g) === btn.dataset.imp);
        const meta = { ...toMeta({ ...r, cover: r.cover }), imported: true, premium: false };
        store.update('imported', (list) => [...(list || []).filter((m) => m.id !== meta.id), meta]);
        resetIndex();
        location.hash = `#/read/${meta.id}/0`;
      };
    } catch {
      box.innerHTML = `<div class="empty"><div class="empty-sticker" data-sticker="sleep"></div><p>${t('importError')}</p></div>`;
    }
  };
  $('#isf').onsubmit = (e) => { e.preventDefault(); run(); };
  if (q0) run();
}


// ---------- вхід / реєстрація ----------
const G_ICON = '<svg width="20" height="20" viewBox="0 0 48 48"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>';
const A_ICON = '<svg width="18" height="20" viewBox="0 0 17 20" fill="currentColor"><path d="M14.1 10.6c0-2.6 2.1-3.8 2.2-3.9-1.2-1.8-3.1-2-3.7-2-1.6-.2-3.1.9-3.9.9-.8 0-2-.9-3.4-.9C3.6 4.8 2 5.8 1.1 7.4c-1.9 3.2-.5 8 1.3 10.6.9 1.3 1.9 2.7 3.3 2.6 1.3-.1 1.8-.8 3.4-.8 1.6 0 2 .8 3.4.8 1.4 0 2.3-1.3 3.2-2.6 1-1.5 1.4-2.9 1.4-3-.1 0-2.8-1.1-3-4.4zM11.5 3c.7-.9 1.2-2 1.1-3.2-1 0-2.3.7-3 1.6-.7.8-1.3 2-1.1 3.1 1.1.1 2.3-.6 3-1.5z"/></svg>';

function renderAuth(mode = 'signin') {
  tabbar.hidden = true;
  const ready = authConfigured();
  const signup = mode === 'signup';
  view.innerHTML = `<section class="auth">
    <div class="top"><a class="icon-btn" href="#/${store.get('onboarded') ? 'profile' : 'home'}" id="authBack">‹</a><span></span></div>
    <img class="brand-img" src="brand.png" alt="Lesi">
    <h1>${signup ? t('createAccount') : t('signInTitle')}</h1>
    <p>${t('authWhy')}</p>
    ${googleAvailable() || !ready ? `<button class="auth-btn google" id="gBtn" ${ready ? '' : 'disabled'}>${G_ICON}${t('withGoogle')}</button>` : ''}
    ${appleAvailable() ? `<button class="auth-btn apple" id="aBtn">${A_ICON}${t('withApple')}</button>` : ''}
    <div class="auth-sep">${t('orEmail')}</div>
    <form id="authForm" class="auth-form">
      ${signup ? `<input id="aName" autocomplete="name" placeholder="${t('yourName')}">` : ''}
      <input id="aEmail" type="email" autocomplete="email" inputmode="email" placeholder="Email" required>
      <input id="aPass" type="password" autocomplete="${signup ? 'new-password' : 'current-password'}" placeholder="${t('password')}" minlength="6" required>
    </form>
    <button class="btn big" id="aSubmit" ${ready ? '' : 'disabled'}>${signup ? t('createAccount') : t('signIn')}</button>
    <div class="auth-msg ${ready ? '' : 'err'}" id="aMsg">${ready ? '' : t('authNotReady')}</div>
    <p class="center small"><a href="#/auth/${signup ? 'signin' : 'signup'}">${signup ? t('haveAccount') : t('noAccount')}</a>
      ${signup ? '' : ` · <a href="#" id="aForgot">${t('forgot')}</a>`}</p>
    <a href="#/home" class="skip" id="aSkip">${t('continueGuest')}</a>
  </section>`;
  const msg = (text, ok) => { const m = $('#aMsg'); m.className = `auth-msg ${ok ? 'ok' : 'err'}`; m.textContent = text; };
  const done = (acc) => { linkAccount(acc.uid); store.set('authSkipped', true); toast(`<b>${esc(t('welcomeUser', { name: acc.name || acc.email }))}</b>`); location.hash = '#/home'; };
  const run = async (fn) => { try { done(await fn()); } catch (e) { msg(t(authErrorKey(e))); } };
  $('#aSkip').onclick = () => store.set('authSkipped', true);
  $('#gBtn') && ready && ($('#gBtn').onclick = () => run(signInGoogle));
  $('#aBtn') && ($('#aBtn').onclick = () => run(signInApple));
  $('#aSubmit').onclick = () => {
    const email = $('#aEmail').value.trim(), pass = $('#aPass').value;
    if (!email || pass.length < 6) return msg(t(pass.length < 6 ? 'errWeakPassword' : 'errEmail'));
    run(() => (signup ? signUpEmail(email, pass, $('#aName').value.trim()) : signInEmail(email, pass)));
  };
  $('#aForgot') && ($('#aForgot').onclick = async (e) => {
    e.preventDefault();
    const email = $('#aEmail').value.trim();
    if (!email) return msg(t('errEmail'));
    try { await resetPassword(email); msg(t('resetSent'), true); } catch (er) { msg(t(authErrorKey(er))); }
  });
}

function accountCard() {
  const u = currentUser();
  if (!u) return `<a class="card account-card" href="#/auth"><div class="avatar">👤</div><div><b>${t('signInTitle')}</b><small>${t('authWhyShort')}</small></div><span class="chev">›</span></a>`;
  const initial = (u.name || u.email || '?').trim().charAt(0).toUpperCase();
  return `<div class="card account-card"><div class="avatar">${u.photo ? `<img src="${esc(u.photo)}" alt="">` : esc(initial)}</div>
    <div><b>${esc(u.name || u.email)}</b><small>${esc(u.email)} · ${esc({ google: 'Google', apple: 'Apple', password: 'Email' }[u.provider] || '')}</small></div>
    <button class="btn ghost small-btn" id="signOut">${t('signOut')}</button></div>`;
}


// ---------- ліги ----------
function tierGem(i, size = 64) {
  const [c1, c2] = TIERS[i].c;
  return `<svg viewBox="0 0 100 110" width="${size}" height="${size * 1.1}" class="gem"><defs><linearGradient id="gm${i}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/></linearGradient></defs>
    <path d="M50 4l42 24v52L50 104 8 80V28z" fill="url(#gm${i})" stroke="#fff" stroke-width="5" stroke-linejoin="round"/>
    <path d="M50 4l42 24L50 52 8 28z" fill="#fff" opacity=".22"/><path d="M50 52v52l42-24V28z" fill="#000" opacity=".08"/>
    ${iconSvg('trophy', `x="30" y="36" width="40" height="40" color="#fff" stroke-width="2.2"`)}</svg>`;
}
async function renderLeague() {
  const tier = tierIndex();
  const ms = weekEndsIn();
  const days = Math.floor(ms / 864e5), hours = Math.floor((ms % 864e5) / 36e5);
  const u = currentUser();
  view.innerHTML = `<header class="top"><a class="icon-btn" href="#/home">‹</a><h1 class="h-coll">${t('leagues')}</h1><span></span></header>
    <div class="tier-row">${TIERS.map((_, i) => `<div class="tier ${i === tier ? 'on' : i > tier ? 'locked' : ''}">${tierGem(i, i === tier ? 60 : 34)}</div>`).join('')}</div>
    <h2 class="league-title">${t('tier_' + TIERS[tier].id)} ${t('league')}</h2>
    <p class="league-sub">${t('leagueRule', { p: PROMOTE })} · ${icon('timer')} ${t('leagueEnds', { d: days, h: hours })}</p>
    <div class="card my-week">${icon('zap')} <b>${weekXP()} XP</b> <span class="muted">${t('thisWeek')}</span></div>
    <div id="board"></div>`;
  const box = $('#board');
  if (!leaguesReady() || !u) {
    box.innerHTML = `<div class="card league-empty"><div class="empty-sticker" data-sticker="${u ? 'sleep' : 'wave'}"></div>
      <p>${t(u ? 'leagueSoon' : 'leagueNeedLogin')}</p>
      ${u ? '' : `<a class="btn" href="#/auth/signin">${t('signIn')}</a>`}</div>`;
    return;
  }
  box.innerHTML = `<div class="skeleton"></div><div class="skeleton"></div>`;
  try {
    await pushMyScore();
    const board = await loadBoard();
    const n = board.length;
    box.innerHTML = `<ol class="board">${board.map((p, i) => `
      ${i === PROMOTE && n > PROMOTE ? `<li class="zone up">${icon('chevron-right')} ${t('promoZone')}</li>` : ''}
      ${n > PROMOTE + DEMOTE && i === n - DEMOTE ? `<li class="zone down">${t('demoZone')}</li>` : ''}
      <li class="pl ${p.uid === u.uid ? 'me' : ''} ${i < PROMOTE ? 'promo' : n > PROMOTE + DEMOTE && i >= n - DEMOTE ? 'demo' : ''}">
        <span class="rank">${i < 3 ? `<i class="medal m${i}">${i + 1}</i>` : i + 1}</span>
        <span class="avatar sm">${p.photo ? `<img src="${esc(p.photo)}" alt="">` : esc(p.name.charAt(0).toUpperCase())}</span>
        <b>${esc(p.name)}</b><span class="xp">${p.xp} XP</span></li>`).join('')}</ol>
      <p class="muted small center">${t('leaguePlayers', { n })}</p>`;
  } catch {
    box.innerHTML = `<div class="card league-empty"><p>${t('leagueError')}</p></div>`;
  }
}

// ---------- Premium ----------
async function renderPremium() {
  const prem = store.isPremium();
  const storePlans = billingReady() ? await getPlans().catch(() => null) : null;
  const plans = storePlans?.length ? storePlans.map((p) => ({ ...p, badge: p.period === 'year' ? PLANS.find((x) => x.period === 'year')?.badge : '' })) : PLANS;
  view.innerHTML = `<header class="top"><a class="icon-btn" href="#/profile">${icon('chevron-left')}</a><h1 class="h-coll">${t('tabPremium')}</h1><span></span></header>
    <div class="premium-hero watermark-light">
      <div class="ph-sticker" data-sticker="star"></div>
      <div class="pc-title">${t('premiumTitle')}</div>
      <div class="pc-status ${prem ? 'pro' : ''}">${esc(premiumStatus())}</div>
      <ul>${t('perks').map((p) => `<li>${icon('circle-check')} ${esc(p)}</li>`).join('')}</ul>
    </div>
    <div class="plans">${plans.map((p, i) => `<button class="plan ${p.period === 'year' ? 'best' : ''}" data-plan="${esc(p.id)}">
      ${p.badge ? `<em>${p.badge}</em>` : ''}<b>${p.price}</b><span>${t(p.period === 'year' ? 'perYear' : 'perMonth')}</span></button>`).join('')}</div>
    <button class="btn big" id="buy">${t('subscribe')}</button>
    <button class="link restore" id="restore">${t('restorePurchases')}</button>
    ${store.get('premiumSource') === 'store' ? `<button class="link restore" id="manage">${t('manageSub')}</button>` : ''}
    <p class="legal">${t('subLegal')}</p>
    ${prem ? '' : `<div class="card ad-card"><span class="pl-star">${icon('play')}</span><div><b>${t('adHourTitle', { n: ADS.adsPerPremiumHour })}</b>
      <small class="muted">${t('adHourSub', { left: ADS.adsPerPremiumHour - (store.get('adCredits') || 0) })}</small></div>
      <button class="btn" id="watch">${t('watchAd')}</button></div>`}
    <div class="card">
      <h3>${icon('gift')} ${t('promoTitle')}</h3>
      <form id="promo" class="promo-row"><input id="code" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="XXXX-XXXX-XXXX">
        <button class="btn" type="submit">${t('promoApply')}</button></form>
      <div id="promoMsg" class="promo-msg"></div>
    </div>`;
  hydrateStickers(view);
  $$('.plan').forEach((b) => (b.onclick = () => { $$('.plan').forEach((x) => x.classList.toggle('sel', x === b)); }));
  $('.plan.best')?.classList.add('sel');
  $('#buy').onclick = async () => {
    if (!storePlans?.length) { openSheet(`<div class="sheet-sticker" data-sticker="heart"></div><p class="center">${t('payLater')}</p>`); return; }
    const id = $('.plan.sel')?.dataset.plan;
    const plan = storePlans.find((p) => p.id === id) || storePlans[0];
    const r = await buy(plan);
    if (r === 'ok') { confetti(); toast(`<div class="toast-sticker">${sticker('party')}</div><b>Premium</b>`); renderPremium(); }
    else if (r === 'error') toast(t('buyError'));
  };
  $('#manage') && ($('#manage').onclick = () => manageSubscriptions());
  $('#restore').onclick = async () => {
    if (!billingReady()) { toast(t('payLaterShort')); return; }
    toast((await restore().catch(() => false)) ? t('restored') : t('nothingToRestore'));
    renderPremium();
  };
  $('#watch') && ($('#watch').onclick = async () => {
    const r = await watchForPremiumHour();
    if (r.granted) { toast(`<div class="toast-sticker">${sticker('party')}</div><b>Premium · 1 h</b>`); renderPremium(); }
    else if (r.ok) renderPremium();
  });
  $('#promo').onsubmit = async (e) => {
    e.preventDefault();
    const msg = $('#promoMsg');
    const r = await redeem($('#code').value);
    if (r.ok) {
      msg.className = 'promo-msg ok';
      msg.textContent = r.until === store.FOREVER ? t('promoOkForever') : t('promoOk', { date: fmtDate(r.until) });
      confetti(); toast(`<div class="toast-sticker">${sticker('party')}</div><b>Premium</b>`);
      setTimeout(renderPremium, 2200);
    } else {
      msg.className = 'promo-msg err';
      msg.textContent = t({ bad: 'promoBad', used: 'promoUsed', expired: 'promoExpired' }[r.reason]);
    }
  };
}

// ---------- налаштування ----------
function renderSettings() {
  const opt = (v, cur, label) => `<option value="${v}" ${v === cur ? 'selected' : ''}>${esc(label)}</option>`;
  const li = levelInfo();
  view.innerHTML = `<header class="top"><h1>${t('tabProfile')}</h1>${topStats(false)}</header>
    <section class="profile-card">
      <div class="pf-owl" data-sticker="star"></div>
      <div><b>${t('level')} ${li.level}</b><div class="xpbar light"><div style="width:${(li.inLevel / li.need) * 100}%"></div></div>
        <small>${li.inLevel} / ${li.need} XP</small></div>
    </section>
    ${accountCard()}
    <a class="card premium-link" href="#/premium"><span class="pl-star">${icon('crown')}</span><div><b>${t('premiumTitle')}</b><small>${esc(premiumStatus())}</small></div><span class="chev">›</span></a>
    <a class="card premium-link" href="#/achievements"><span class="pl-star ach">${icon('trophy')}</span><div><b>${t('qAchievements')}</b><small>${store.get('achievements').length} ${t('badges').toLowerCase()}</small></div><span class="chev">›</span></a>
    <h3 class="section-title">${t('settings')}</h3>
    <div class="card form">
      <label>${t('targetLang')}<select id="tl">${TARGET_LANGS.map((l) => opt(l.code, store.get('targetLang'), `${l.flag} ${l.name}`)).join('')}</select></label>
      <label>${t('uiLang')}<select id="ul">${UI_LANGS.map((l) => opt(l.code, store.get('uiLang'), l.name)).join('')}</select></label>
    </div>
    <div class="card form">
      <div class="lbl">${t('theme')}</div>
      <div class="theme-row">${['light', 'sepia', 'grey', 'black'].map((th) => `<button class="theme-dot th-${th} ${store.get('theme') === th ? 'on' : ''}" data-th="${th}">${t('themes.' + th)}</button>`).join('')}</div>
      <label>${t('fontSize')}: <b id="fsv">${store.get('fontSize')}px</b><input type="range" id="fs" min="14" max="32" value="${store.get('fontSize')}"></label>
      <p class="preview font-${store.get('font')}" lang="de">Als Gregor Samsa eines Morgens aus unruhigen Träumen erwachte…</p>
      <div class="seg">${['serif', 'sans'].map((f) => `<button class="${store.get('font') === f ? 'on' : ''}" data-font="${f}">${t(f === 'serif' ? 'fontSerif' : 'fontSans')}</button>`).join('')}</div>
      <label class="switch"><input type="checkbox" id="sot" ${store.get('speakOnTap') ? 'checked' : ''}><span>${t('speak')}</span></label>
    </div>
    ${remindersAvailable() ? `<div class="card form">
      <label class="switch"><input type="checkbox" id="rem" ${store.get('remindOn') ? 'checked' : ''}><span>${icon('timer')} ${t('remindTitle')}</span></label>
      <label class="row-between tight rem-time ${store.get('remindOn') ? '' : 'off'}">${t('remindAt')}<input type="time" id="remt" value="${store.get('remindTime') || '19:00'}"></label>
      <label>${t('dailyGoal')}<select id="goal">${[20, 50, 100, 150].map((g) => `<option value="${g}" ${store.get('dailyGoal') === g ? 'selected' : ''}>${g} XP · ${t('goal' + g)}</option>`).join('')}</select></label>
    </div>` : `<div class="card form"><label>${t('dailyGoal')}<select id="goal">${[20, 50, 100, 150].map((g) => `<option value="${g}" ${store.get('dailyGoal') === g ? 'selected' : ''}>${g} XP · ${t('goal' + g)}</option>`).join('')}</select></label></div>`}
    <div class="card form">
      <button class="btn ghost" id="tut">${t('showTutorial')}</button>
      <button class="btn danger" id="reset">${t('resetAll')}</button>
      ${currentUser() ? `<button class="btn danger" id="delAcc">${t('deleteAccount')}</button>` : ''}
    </div>
    <p class="about"><i class="logo">${LOGO_MARK}</i> Lesi 0.9<br>${t('aboutBooks')}<br><a href="privacy.html" target="_blank" rel="noopener">Privacy Policy</a></p>`;
  $('#signOut') && ($('#signOut').onclick = () => { signOut(); renderSettings(); });
  $('#delAcc') && ($('#delAcc').onclick = async () => { if (confirm(t('deleteConfirm'))) { await deleteAccount(); renderSettings(); } });
  $('#tl').onchange = (e) => store.set('targetLang', e.target.value);
  $('#ul').onchange = (e) => { store.set('uiLang', e.target.value); setUiLang(e.target.value); renderSettings(); renderTabbar(); selbarLabels(); };
  $('#fs').oninput = (e) => { store.set('fontSize', +e.target.value); $('#fsv').textContent = e.target.value + 'px'; applyTheme(); };
  $('#sot').onchange = (e) => store.set('speakOnTap', e.target.checked);
  $('#goal').onchange = (e) => { store.set('dailyGoal', +e.target.value); scheduleReminders(); };
  $('#rem') && ($('#rem').onchange = async (e) => {
    if (e.target.checked) { if (!(await enableReminders())) { e.target.checked = false; toast(t('remindDenied')); } }
    else await disableReminders();
    $('.rem-time')?.classList.toggle('off', !e.target.checked);
  });
  $('#remt') && ($('#remt').onchange = (e) => { store.set('remindTime', e.target.value || '19:00'); scheduleReminders(); });
  view.onclick = (e) => {
    const b = e.target.closest('button');
    if (b?.dataset.th) { store.set('theme', b.dataset.th); applyTheme(); $$('.theme-dot').forEach((x) => x.classList.toggle('on', x === b)); }
    if (b?.dataset.font) { store.set('font', b.dataset.font); $$('[data-font]').forEach((x) => x.classList.toggle('on', x === b)); $('.preview').className = `preview font-${b.dataset.font}`; }
  };
  $('#tut').onclick = () => { store.set('onboarded', false); route(); };
  $('#reset').onclick = () => {
    if (!confirm(t('resetConfirm'))) return;
    store.resetAll();
    localStorage.removeItem('lesefreund:trcache2');
    location.hash = '';
    location.reload();
  };
}

// ---------- навігація ----------
const ICONS = {
  home: '<svg viewBox="0 0 24 24"><path d="M3 11l9-8 9 8v9a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z"/></svg>',
  library: '<svg viewBox="0 0 24 24"><path d="M4 4.5C6.5 3.5 9.5 3.5 12 5.5v15c-2.5-2-5.5-2-8-1zM20 4.5c-2.5-1-5.5-1-8 1v15c2.5-2 5.5-2 8-1z"/></svg>',
  learn: '<svg viewBox="0 0 24 24"><rect x="3" y="6" width="13" height="15" rx="2.5"/><path d="M8 3h10.5A2.5 2.5 0 0 1 21 5.5V17" fill="none" stroke-width="2.2"/></svg>',
  profile: '<svg viewBox="0 0 24 24"><circle cx="12" cy="8" r="4.5"/><path d="M3.5 21c.8-4.5 4.3-7 8.5-7s7.7 2.5 8.5 7z"/></svg>',
};
function renderTabbar() {
  const cur = location.hash.split('/')[1] || 'home';
  const active = { c: 'library', read: 'library', study: 'learn', achievements: 'learn', league: 'home', assistant: 'home', premium: 'profile', settings: 'profile' }[cur] || cur;
  const tabs = [['home', t('tabHome')], ['library', t('tabLibrary')], ['learn', t('tabLearn')], ['profile', t('tabProfile')]];
  tabbar.innerHTML = tabs.map(([id, label]) => `<a href="#/${id}" class="${active === id ? 'on' : ''}"><span class="ti">${ICONS[id]}</span>${esc(label)}</a>`).join('');
}

async function route() {
  closeSheet();
  teardownReader();
  $('#selbar').classList.remove('show');
  view.onclick = null;
  scrollTo(0, 0);
  if (!store.get('onboarded') || !store.get('targetLang')) return renderOnboarding(0);
  const [, rawPage, a, b] = location.hash.split('/');
  const page = (rawPage || '').split('?')[0];
  document.body.dataset.page = page || 'library';
  tabbar.hidden = page === 'read' || page === 'study';
  renderTabbar();
  if (page === 'read') {
    const meta = (await loadIndex()).find((x) => x.id === a);
    if (!meta) return (location.hash = '#/library');
    if (locked(meta)) return (location.hash = '#/premium');
    view.innerHTML = `<div class="loading-book"><div class="empty-sticker" data-sticker="read"></div><p id="lbm">${t('openingBook')}</p><div class="skeleton"></div></div>`;
    try {
      const book = await loadBook(a, (stage) => { const m = $('#lbm'); if (m) m.textContent = t(stage === 'download' ? 'downloadingBook' : 'preparingBook'); });
      if (!location.hash.startsWith(`#/read/${a}`)) return;
      return renderReader(view, meta, book, Number(b) || 0);
    }
    catch (e) { console.error(e); view.innerHTML = `<div class="empty"><div class="empty-sticker" data-sticker="think"></div><p>${t('loadError')}</p><a class="btn" href="#/library">${icon('chevron-left')} ${t('tabLibrary')}</a></div>`; return; }
  }
  if (page === 'auth') return renderAuth(a || 'signin');
  if (page === 'league') return renderLeague();
  if (page === 'assistant') { tabbar.hidden = true; return renderAssistant(view); }
  if (page === 'c') return renderCollection(a);
  if (page && page.startsWith('import')) return renderImport();
  if (page === 'learn') return renderLearn(view, a);
  if (page === 'achievements') return renderAchievements(view);
  if (page === 'library') return renderLibrary();
  if (page === 'profile') return renderSettings();
  if (page === 'study') return renderStudy(view, a, b === 'all');
  if (page === 'premium') return renderPremium();
  if (page === 'settings') return renderSettings();
  return renderHome(view);
}

// клік по обкладинці → картка книжки
document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-book]');
  if (el && !el.closest('.reader-text')) bookSheet(el.dataset.book);
});
$('#backdrop').addEventListener('click', closeSheet);
document.addEventListener('keydown', (e) => e.key === 'Escape' && closeSheet());
let hydrateQueued = false;
new MutationObserver(() => { if (hydrateQueued) return; hydrateQueued = true; requestAnimationFrame(() => { hydrateQueued = false; hydrateStickers(); }); }).observe(document.body, { childList: true, subtree: true });
initAds();
checkRevoked().catch(() => {});
scheduleReminders().catch(() => {});
document.addEventListener('visibilitychange', () => { if (document.hidden) scheduleReminders().catch(() => {}); });
initBilling().then(() => store.get('account') && linkAccount(store.get('account').uid)).catch(() => {});
settleLastWeek().then((r) => r && r.moved && toast(`<b>${t(r.moved > 0 ? 'promoted' : 'demoted')}</b>`)).catch(() => {});

setUiLang(store.get('uiLang') || defaultUiLang(store.get('targetLang')));
applyTheme();
selbarLabels();
initSelection();
addEventListener('hashchange', route);
route();

// Android: апаратна кнопка «Назад»
window.Capacitor?.Plugins?.App?.addListener?.('backButton', () => {
  if ($('#sheet').classList.contains('open')) return closeSheet();
  if (location.hash && !/^#\/(home)?$/.test(location.hash)) history.back();
  else window.Capacitor.Plugins.App.exitApp();
});
if ('serviceWorker' in navigator && location.protocol.startsWith('http') && !window.Capacitor) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
