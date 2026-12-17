// Головна: привітання сови, прогрес (рівень і XP), швидкі дії, серія днів, «продовжити читання».
import * as store from './store.js';
import { icon } from './icons.js';
import { t } from './i18n.js';
import { esc, speak } from './ui.js';
import { levelInfo, week, todayXP } from './xp.js';
import { dueWords, masteredCount } from './srs.js';
import { loadIndex } from './library.js';
import { LOGO_MARK } from './stickers.js';
import { TIERS, tierIndex, weekXP } from './leagues.js';
import { wordOfDay, nextSaying, saveWordOfDay, confetti } from './fun.js';
import { toast } from './ui.js';
import { todayQuests, questLabel, QUEST_ICON, CHEST_XP } from './quests.js';

export function topStats(flag = true) {
  const { level } = levelInfo();
  return `<div class="top-stats">
    ${flag ? '<span class="flag-de" title="Deutsch"></span>' : ''}
    <span class="ts ts-fire">${icon('flame')}${store.streak()}</span>
    <span class="ts ts-crown">${icon('crown')}${level}</span>
    <span class="ts ts-brain">${icon('brain')}${masteredCount()}</span>
  </div>`;
}

export async function renderHome(view) {
  const { level, inLevel, need } = levelInfo();
  const streak = store.streak();
  const due = dueWords().length;
  const goal = store.get('dailyGoal');
  const tx = todayXP();
  const books = await loadIndex();
  const recent = books.map((b) => ({ b, p: store.get('progress')[b.id] }))
    .filter((x) => x.p && !x.p.done && !(x.b.premium && !store.isPremium())).sort((a, b) => b.p.at - a.p.at)[0];
  const vocab = store.get('vocab');
  const wod = vocab.length ? vocab[(new Date().getDate() * 7) % vocab.length] : null;
  const days = week();
  const fw = wordOfDay();
  const names = t('weekDays');

  view.innerHTML = `
    <header class="home-top">${topStats()}</header>
    <section class="hero">
      <div class="owl-wrap"><div class="owl-bubble" id="bubble" hidden></div>
      <button class="hero-owl" id="owl" aria-label="Lesi" data-sticker="${tx >= goal ? 'party' : 'wave'}"></button></div>
      <h1>${t('ob1Title')}</h1>
      <p>${t('homeHello')}</p>
    </section>

    <section class="card progress-card">
      <div class="row-between tight"><b>${t('yourProgress')}</b><span class="lvl-text">${t('level')} ${level}</span></div>
      <div class="xpbar"><div style="width:${(inLevel / need) * 100}%"></div></div>
      <div class="row-between tight muted small"><span>${t('dailyGoal')}: ${Math.min(tx, goal)} / ${goal} XP</span><span>${inLevel} / ${need} XP</span></div>
      <div class="quick">
        <a href="#/library"><span class="qi qi-blue">${icon('book-open')}</span>${t('qRead')}</a>
        <a href="#/learn"><span class="qi qi-red">${icon('dumbbell')}</span>${t('qPractice')}</a>
        <a href="#/achievements"><span class="qi qi-gold">${icon('trophy')}</span>${t('qAchievements')}</a>
        <a href="#/assistant"><span class="qi qi-green">${icon('sparkles')}</span>${t('qLesi')}</a>
      </div>
    </section>

    ${questsCard()}
    <a class="card league-card" href="#/league"><span class="lc-ic tier-${TIERS[tierIndex()].id}">${icon('trophy')}</span>
      <div><b>${t('tier_' + TIERS[tierIndex()].id)} ${t('league')}</b><small>${weekXP()} XP · ${t('thisWeek')}</small></div><span class="chev">${icon('chevron-right')}</span></a>
    <section class="card streak-card">
      <div class="streak-head"><span class="flame">${icon('flame')}</span><div><b>${t('dayStreak')}</b>
        <div class="hot small">${streak ? t('daysInRow', { n: streak }) : t('startStreak')}</div></div></div>
      <div class="week">${days.map((d, i) => `<div class="wd ${d.done ? 'done' : ''} ${d.today ? 'today' : ''}">
        <small>${names[i]}</small><i>${d.done ? '✓' : ''}</i></div>`).join('')}</div>
    </section>

    ${recent ? `<button class="continue" data-book="${recent.b.id}">
      <img src="${recent.b.cover || `covers/${recent.b.id}.svg`}" alt=""><div><small>${t('continue')}</small><strong>${esc(recent.b.title)}</strong>
      <span class="muted">${esc(recent.b.author)}</span><div class="bar"><div style="width:${Math.round(recent.p.pct * 100)}%"></div></div></div>
      <span class="play">${icon('play')}</span></button>` : ''}

    ${due ? `<a class="card due-card" href="#/study/cards"><div class="due-ic">${icon('layers')}</div><div><b>${t('dueNow', { n: due })}</b>
      <small class="muted">${t('modeCardsSub')}</small></div><span class="btn small-btn">${t('practiceNow')}</span></a>` : ''}

    <section class="card fun-wod">
      <div class="row-between tight"><small class="fw-label">${icon('sparkles')} ${t('funWord')}</small>
        <button class="fw-save" id="fwsave">${icon('plus')} ${t('toCards')}</button></div>
      <div class="wod-row"><button class="say" data-say="${esc(fw.de)}">${icon('volume-2')}</button><div><b class="wod-de">${esc(fw.de)}</b>
      <div class="wod-tr">${esc(fw.tr)}</div></div></div>
    </section>

    ${wod ? `<section class="card wod"><small class="muted">${t('wordOfDay')}</small>
      <div class="wod-row"><button class="say" data-say="${esc(wod.de)}">${icon('volume-2')}</button><div><b class="wod-de">${esc(wod.de)}</b>
      <div class="wod-tr">${esc(wod.tr)}</div></div></div>
      ${wod.context ? `<p class="wod-ctx">${esc(wod.context)}</p>` : ''}</section>` : ''}
    <p class="about small"><i class="logo">${LOGO_MARK}</i>Lesi</p>`;
  let bubbleTimer;
  view.onclick = (e) => {
    const s = e.target.closest('[data-say]');
    if (s) speak(s.dataset.say);
    if (e.target.closest('#owl')) {
      const owl = view.querySelector('#owl'), b = view.querySelector('#bubble');
      const say = nextSaying();
      b.innerHTML = `<b>${esc(say.de)}</b><small>${esc(say.tr)}</small>`;
      b.hidden = false; b.classList.remove('pop'); void b.offsetWidth; b.classList.add('pop');
      owl.classList.remove('hop'); void owl.offsetWidth; owl.classList.add('hop');
      speak(say.de);
      clearTimeout(bubbleTimer); bubbleTimer = setTimeout(() => { b.hidden = true; }, 6000);
    }
    if (e.target.closest('#fwsave')) {
      if (saveWordOfDay()) { toast(`<b>${t('savedToCards')}</b>`); confetti(40); } else toast(t('alreadyInCards'));
    }
  };
}

function questsCard() {
  const q = todayQuests();
  const done = q.items.filter((it) => it.n >= it.goal).length;
  return `<section class="card quests">
    <div class="row-between tight"><b>${t('questsTitle')}</b><span class="q-chest ${q.chest ? 'open' : ''}">${icon('gift')} ${done}/3 · +${CHEST_XP} XP</span></div>
    ${q.items.map((it) => `<div class="quest ${it.n >= it.goal ? 'done' : ''}">
      <span class="q-ic q-${it.kind}">${icon(it.n >= it.goal ? 'check' : QUEST_ICON[it.kind])}</span>
      <div class="q-body"><div class="row-between tight"><span>${esc(questLabel(it))}</span><small class="muted">${Math.min(it.n, it.goal)}/${it.goal}</small></div>
      <div class="q-bar"><div style="width:${Math.min(100, (it.n / it.goal) * 100)}%"></div></div></div></div>`).join('')}
  </section>`;
}
