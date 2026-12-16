// Приколи Лесі: «неперекладне слово дня», прислів'я від сови, конфеті.
import { addWord } from './srs.js';
import * as store from './store.js';

// Слова, які важко перекласти одним словом. [de, uk, ru, en]
export const WORDS = [
  ['das Fernweh', 'туга за далекими краями', 'тоска по дальним странам', 'longing for faraway places'],
  ['die Gemütlichkeit', 'затишок, тепло й спокій разом', 'уют, тепло и покой вместе', 'cosy warmth and belonging'],
  ['der Ohrwurm', 'пісня, що застрягла в голові («вушний черв’як»)', 'песня, застрявшая в голове («ушной червь»)', 'a song stuck in your head ("ear worm")'],
  ['der Kummerspeck', 'зайва вага від заїдання суму («сало горя»)', 'лишний вес от заедания грусти («сало горя»)', 'weight gained from emotional eating ("grief bacon")'],
  ['die Schnapsidee', 'божевільна ідея, ніби після чарки', 'безумная идея, будто после рюмки', 'a crazy idea, as if after a drink'],
  ['der Feierabend', 'вечір після роботи, час відпочинку', 'вечер после работы, время отдыха', 'the evening after work is done'],
  ['der Treppenwitz', 'влучна відповідь, що спадає на думку запізно', 'остроумный ответ, придуманный слишком поздно', 'the perfect reply you think of too late'],
  ['die Torschlusspanik', 'страх, що час спливає й можливості минають', 'страх, что время уходит и шансы упущены', 'fear that time is running out'],
  ['der Weltschmerz', 'смуток через недосконалість світу', 'грусть из-за несовершенства мира', 'sadness about the state of the world'],
  ['die Geborgenheit', 'відчуття повної безпеки й захищеності', 'чувство полной защищённости', 'feeling completely safe and sheltered'],
  ['das Fingerspitzengefühl', 'тонке чуття, делікатність', 'тонкое чутьё, деликатность', 'intuitive tact and sensitivity'],
  ['das Kopfkino', '«кіно в голові» — яскраві фантазії', '«кино в голове» — яркие фантазии', '"head cinema" — vivid imagination'],
  ['verschlimmbessern', 'зробити гірше, намагаючись покращити', 'сделать хуже, пытаясь улучшить', 'to make worse by trying to improve'],
  ['das Drachenfutter', 'подарунок, щоб задобрити розсерджену половинку', 'подарок, чтобы задобрить сердитую половинку', 'a gift to appease an angry partner'],
  ['das Sitzfleisch', 'посидючість, уміння довго працювати', 'усидчивость', 'the ability to sit through long work'],
  ['die Schadenfreude', 'радість від чужої невдачі', 'радость чужой неудаче', 'joy at someone else’s misfortune'],
  ['die Lebensfreude', 'радість життя', 'радость жизни', 'joy of living'],
  ['der Zeitgeist', 'дух часу', 'дух времени', 'the spirit of the age'],
  ['die Waldeinsamkeit', 'спокійна самотність у лісі', 'спокойное одиночество в лесу', 'peaceful solitude in the forest'],
  ['das Backpfeifengesicht', 'обличчя, яке «просить ляпаса»', 'лицо, которое «просит пощёчину»', 'a face that begs to be slapped'],
  ['die Vorfreude', 'радість від того, що чекаєш', 'радость предвкушения', 'joyful anticipation'],
  ['der Augenblick', 'мить, «погляд ока»', 'миг, «взгляд глаза»', 'a moment, "blink of an eye"'],
  ['die Sehnsucht', 'глибока туга за чимось недосяжним', 'глубокая тоска по недостижимому', 'deep yearning'],
  ['der Purzelbaum', 'перекид («дерево, що падає»)', 'кувырок', 'a somersault'],
  ['das Fremdschämen', 'сором за когось іншого', 'испанский стыд', 'cringing with embarrassment for someone else'],
  ['der Schweinehund', 'внутрішній лінивець («внутрішній свинопес»)', 'внутренний лентяй', 'your lazy inner self ("pig dog")'],
  ['die Eselsbrücke', 'підказка для запам’ятовування («ослячий місток»)', 'мнемоническая подсказка («ослиный мостик»)', 'a mnemonic ("donkey bridge")'],
  ['das Luftschloss', 'нездійсненна мрія («повітряний замок»)', 'несбыточная мечта («воздушный замок»)', 'a pipe dream ("castle in the air")'],
  ['der Handschuh', 'рукавичка («взуття для руки»)', 'перчатка («обувь для руки»)', 'a glove ("hand shoe")'],
  ['die Glühbirne', 'лампочка («груша, що світиться»)', 'лампочка («светящаяся груша»)', 'a light bulb ("glowing pear")'],
  ['das Stinktier', 'скунс («смердюча тварина»)', 'скунс («вонючее животное»)', 'a skunk ("stink animal")'],
  ['die Gänsehaut', 'гусяча шкіра, мурашки', 'мурашки по коже', 'goosebumps'],
];

// Прислів'я, які сова каже, коли її торкнутися. [de, uk, ru, en]
export const SAYINGS = [
  ['Übung macht den Meister.', 'Вправа робить майстром.', 'Повторение — мать учения.', 'Practice makes perfect.'],
  ['Aller Anfang ist schwer.', 'Кожен початок важкий.', 'Лиха беда начало.', 'Every beginning is hard.'],
  ['Ich verstehe nur Bahnhof.', 'Я нічого не розумію («розумію тільки „вокзал“»).', 'Ничего не понимаю («понимаю только „вокзал“»).', 'It’s all Greek to me ("I only understand train station").'],
  ['Das ist nicht mein Bier.', 'Це не моя справа («не моє пиво»).', 'Это не моё дело («не моё пиво»).', 'Not my problem ("not my beer").'],
  ['Da steppt der Bär!', 'Там шалена вечірка («там танцює ведмідь»)!', 'Там жарко («там пляшет медведь»)!', 'That’s where the party is ("the bear dances")!'],
  ['Tomaten auf den Augen haben.', 'Не помічати очевидного («мати помідори на очах»).', 'Не замечать очевидного («помидоры на глазах»).', 'To miss the obvious ("tomatoes on the eyes").'],
  ['Ich drücke dir die Daumen!', 'Тримаю за тебе кулачки!', 'Держу за тебя кулачки!', 'Fingers crossed for you!'],
  ['Das ist mir Wurst.', 'Мені байдуже («мені ковбаса»).', 'Мне всё равно («мне колбаса»).', 'I don’t care ("it’s sausage to me").'],
  ['Morgenstund hat Gold im Mund.', 'Хто рано встає, тому Бог дає.', 'Кто рано встаёт, тому Бог подаёт.', 'The early bird catches the worm.'],
  ['Lesen bildet.', 'Читання розвиває.', 'Чтение развивает.', 'Reading educates.'],
  ['Eule bleibt Eule.', 'Сова завжди сова.', 'Сова всегда сова.', 'An owl stays an owl.'],
  ['Fischers Fritz fischt frische Fische.', 'Скоромовка: рибалка Фріц ловить свіжу рибу.', 'Скороговорка: рыбак Фриц ловит свежую рыбу.', 'Tongue twister: fisherman Fritz fishes fresh fish.'],
  ['Blaukraut bleibt Blaukraut und Brautkleid bleibt Brautkleid.', 'Скоромовка: червона капуста лишається капустою, весільна сукня — сукнею.', 'Скороговорка: краснокочанная капуста остаётся капустой, свадебное платье — платьем.', 'Tongue twister: red cabbage stays red cabbage, a wedding dress stays a wedding dress.'],
  ['Wer A sagt, muss auch B sagen.', 'Сказав «А», кажи й «Б».', 'Сказал «А» — говори и «Б».', 'In for a penny, in for a pound.'],
  ['Kein Schwein ruft mich an.', 'Ніхто мені не дзвонить («жодна свиня»).', 'Никто мне не звонит («ни одна свинья»).', 'Nobody calls me ("not a single pig").'],
];

const col = () => ({ uk: 1, ru: 2 }[store.get('uiLang')] || 3);
const dayIndex = (n) => Math.floor(Date.now() / 86400000) % n;
export function wordOfDay() { const w = WORDS[dayIndex(WORDS.length)]; return { de: w[0], tr: w[col()] }; }
let si = Math.floor(Math.random() * SAYINGS.length);
export function nextSaying() { const s = SAYINGS[si++ % SAYINGS.length]; return { de: s[0], tr: s[col()] }; }
export function saveWordOfDay() {
  const w = wordOfDay();
  if (store.get('vocab').some((v) => v.de === w.de)) return false;
  addWord({ de: w.de, tr: w.tr });
  return true;
}

// Конфеті без бібліотек
export function confetti(n = 70) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const box = document.createElement('div');
  box.className = 'confetti';
  const colors = ['#0a66ff', '#ff9500', '#34c759', '#ff2d55', '#af52de', '#ffcc00'];
  for (let i = 0; i < n; i++) {
    const p = document.createElement('i');
    p.style.cssText = `left:${Math.random() * 100}%;background:${colors[i % colors.length]};--dx:${(Math.random() - 0.5) * 160}px;--r:${Math.random() * 720 - 360}deg;animation-delay:${Math.random() * 0.25}s;animation-duration:${1.6 + Math.random()}s;${i % 3 ? '' : 'border-radius:50%;'}`;
    box.append(p);
  }
  document.body.append(box);
  setTimeout(() => box.remove(), 3200);
}
