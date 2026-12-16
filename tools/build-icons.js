#!/usr/bin/env node
// Збирає потрібні іконки Lucide (ISC License) у один модуль app/js/icons.js.
//   node tools/build-icons.js
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const DIR = path.join(__dirname, '..', 'node_modules', 'lucide-static', 'icons');
const NAMES = ['home', 'book-open', 'library', 'layers', 'user', 'flame', 'crown', 'brain', 'search', 'plus', 'star', 'play', 'pause',
  'headphones', 'volume-2', 'mic', 'settings', 'trophy', 'bookmark', 'languages', 'sparkles', 'message-circle', 'chevron-right',
  'chevron-left', 'x', 'check', 'list-ordered', 'type', 'gift', 'lock', 'download', 'share-2', 'quote', 'award', 'target', 'zap',
  'graduation-cap', 'baby', 'scroll', 'globe', 'feather', 'drama', 'lightbulb', 'compass', 'sprout', 'flag', 'pencil', 'link', 'users',
  'medal', 'timer', 'eye', 'rotate-ccw', 'skip-forward', 'skip-back', 'gauge', 'sliders-horizontal', 'send', 'bot', 'shield-check',
  'book-marked', 'file-text', 'columns-2', 'focus', 'highlighter', 'circle-check', 'dumbbell', 'school', 'flower-2', 'map'];
const out = {};
for (const n of NAMES) {
  const svg = fs.readFileSync(path.join(DIR, n + '.svg'), 'utf8')
    .replace(/<!--[\s\S]*?-->/g, '').replace(/\s*class="[^"]*"/, '').replace(/\s+/g, ' ')
    .replace(/width="24" height="24"/, 'width="1em" height="1em"').trim();
  out[n] = svg;
}
fs.writeFileSync(path.join(__dirname, '..', 'app', 'js', 'icons.js'),
  `// Іконки Lucide (https://lucide.dev, ISC License). Згенеровано tools/build-icons.js.\nconst I = ${JSON.stringify(out)};\n` +
  `export const icon = (name, cls = '') => \`<i class="ic \${cls}" aria-hidden="true">\${I[name] || ''}</i>\`;\n`);
console.log('іконок:', NAMES.length);
