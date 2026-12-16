#!/usr/bin/env node
// Ліцензовані книжки (за договором з правовласником): EPUB або TXT від видавництва → у застосунок.
// З EPUB автоматично беремо: назву, автора, розділи, ОРИГІНАЛЬНУ обкладинку видання.
// Дані договору (ліцензіар, номер, територія, строк) зберігаються в каталозі й показуються в картці книжки.
//
//   node tools/licensed.js book.epub --licensor "Verlag X" --contract "№ 12/2026" --until 2031-12-31 \
//        --exclude US,FR --level B2 --collections world --premium
//
// Те саме можна зробити мишкою: адмінка (npm run admin) → «Ліцензовані книжки» → завантажити EPUB.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const { htmlToBlocks, blocksToChapters } = require('./import-books.js');

const ROOT = path.join(__dirname, '..', 'app');
const wc = (s) => (s.match(/[\p{L}\p{N}]+/gu) || []).length;

// ---------- мінімальний ZIP-читач (EPUB — це ZIP) ----------
function unzip(buf) {
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 70000); i--) if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('Це не ZIP/EPUB');
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  const files = new Map();
  for (let n = 0; n < count; n++) {
    const method = buf.readUInt16LE(p + 10), csize = buf.readUInt32LE(p + 20);
    const nlen = buf.readUInt16LE(p + 28), elen = buf.readUInt16LE(p + 30), clen = buf.readUInt16LE(p + 32);
    const local = buf.readUInt32LE(p + 42);
    const name = buf.slice(p + 46, p + 46 + nlen).toString('utf8');
    files.set(name, () => {
      const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
      const data = buf.slice(start, start + csize);
      return method === 8 ? zlib.inflateRawSync(data) : data;
    });
    p += 46 + nlen + elen + clen;
  }
  return files;
}
const attr = (tag, name) => new RegExp(`${name}\\s*=\\s*"([^"]*)"`, 'i').exec(tag)?.[1];
const decode = (s) => s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'");

function readEpub(buf) {
  const z = unzip(buf);
  const get = (n) => { const f = z.get(n) || z.get(decodeURIComponent(n)); return f ? f() : null; };
  const container = get('META-INF/container.xml').toString('utf8');
  const opfPath = attr(/<rootfile\s[^>]*>/i.exec(container)[0], "full-path");
  const base = opfPath.includes('/') ? opfPath.slice(0, opfPath.lastIndexOf('/') + 1) : '';
  const opf = get(opfPath).toString('utf8');
  const meta = (tag) => decode((new RegExp(`<dc:${tag}[^>]*>([\\s\\S]*?)</dc:${tag}>`, 'i').exec(opf)?.[1] || '').replace(/<[^>]+>/g, '').trim());
  const items = new Map();
  for (const m of opf.matchAll(/<item\b[^>]*>/gi)) items.set(attr(m[0], 'id'), { href: attr(m[0], 'href'), type: attr(m[0], 'media-type'), props: attr(m[0], 'properties') || '' });
  const spine = [...opf.matchAll(/<itemref\b[^>]*>/gi)].map((m) => items.get(attr(m[0], 'idref'))).filter(Boolean);
  // обкладинка: properties="cover-image" або <meta name="cover" content="id">
  let coverItem = [...items.values()].find((i) => /cover-image/.test(i.props));
  const coverId = /<meta[^>]*name="cover"[^>]*>/i.exec(opf);
  if (!coverItem && coverId) coverItem = items.get(attr(coverId[0], 'content'));
  if (!coverItem) coverItem = [...items.values()].find((i) => /image\//.test(i.type) && /cover/i.test(i.href));
  const cover = coverItem ? { data: get(base + coverItem.href), ext: /png/.test(coverItem.type) ? 'png' : 'jpg' } : null;
  const chapters = [];
  for (const it of spine) {
    if (!/x?html/.test(it.type || '')) continue;
    const html = get(base + it.href)?.toString('utf8') || '';
    const bodyHtml = (/<body[^>]*>([\s\S]*)<\/body>/i.exec(html) || [, html])[1];
    const cs = blocksToChapters(htmlToBlocks(bodyHtml), { minWords: 0 });
    for (const c of cs) if (c.paragraphs.length) chapters.push(c);
  }
  return { title: meta('title'), author: meta('creator'), language: meta('language'), publisher: meta('publisher'), chapters, cover };
}

function readTxt(buf) {
  const txt = buf.toString('utf8').replace(/\r/g, '');
  const blocks = txt.split(/\n\s*\n/).map((b) => b.trim()).filter(Boolean);
  const chapters = [];
  let ch = { title: '', paragraphs: [] };
  for (const b of blocks) {
    if (!b.includes('\n') && b.length < 60 && /^(kapitel|teil|\d+\.?$|[IVXLC]+\.?$)/i.test(b)) { if (ch.paragraphs.length) chapters.push(ch); ch = { title: b, paragraphs: [] }; }
    else ch.paragraphs.push(b.replace(/\s*\n\s*/g, ' '));
  }
  if (ch.paragraphs.length) chapters.push(ch);
  return { chapters, cover: null };
}

function split(chapters, MAX = 3500) {
  const out = [];
  for (const c of chapters) {
    const total = wc(c.paragraphs.join(' '));
    if (total <= MAX * 1.3) { out.push(c); continue; }
    const parts = Math.ceil(total / MAX); let part = [], n = 0, k = 1;
    for (const p of c.paragraphs) {
      part.push(p); n += wc(p);
      if (n >= total / parts && k < parts) { out.push({ title: c.title ? `${c.title} (${k})` : '', paragraphs: part }); part = []; n = 0; k++; }
    }
    if (part.length) out.push({ title: c.title ? `${c.title} (${k})` : '', paragraphs: part });
  }
  return out;
}
const slug = (s) => s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/ß/g, 'ss').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);

/** Додає ліцензовану книжку. opts: { title, author, licensor, contract, until, exclude[], level, collections[], premium, description, coverFile } */
function addLicensedBook(fileBuf, fileName, opts = {}) {
  const isEpub = /\.epub$/i.test(fileName) || fileBuf.readUInt32LE(0) === 0x04034b50;
  const book = isEpub ? readEpub(fileBuf) : readTxt(fileBuf);
  const title = opts.title || book.title || path.basename(fileName).replace(/\.\w+$/, '');
  const author = opts.author || book.author || '—';
  const chapters = split(book.chapters);
  if (!chapters.length) throw new Error('У файлі не знайдено тексту');
  const id = 'lic-' + slug(`${author.split(/\s+/).pop()} ${title}`);
  fs.writeFileSync(path.join(ROOT, 'books', id + '.json'), JSON.stringify({ id, chapters }));
  let cover = null;
  const coverBuf = opts.coverFile ? fs.readFileSync(opts.coverFile) : book.cover?.data;
  if (coverBuf) {
    const ext = opts.coverFile ? path.extname(opts.coverFile).slice(1).toLowerCase() : book.cover.ext;
    cover = `covers/${id}.${ext === 'png' ? 'png' : 'jpg'}`;
    fs.writeFileSync(path.join(ROOT, cover), coverBuf);
  }
  const words = chapters.reduce((n, c) => n + wc(c.paragraphs.join(' ')), 0);
  const entry = {
    id, title, author, authorYears: opts.authorYears || null, year: opts.year || null, translator: opts.translator || null,
    level: opts.level || 'B2', premium: opts.premium !== false, collections: opts.collections?.length ? opts.collections : ['world'],
    description: opts.description || { uk: '', ru: '', en: '' }, words, chapters: chapters.length, cover,
    source: { name: opts.licensor || book.publisher || 'Licensed' },
    license: { licensor: opts.licensor || book.publisher || '', contract: opts.contract || '', until: opts.until || null, exclude: opts.exclude || [] },
  };
  const idxFile = path.join(ROOT, 'books', 'index.json');
  const idx = JSON.parse(fs.readFileSync(idxFile, 'utf8')).filter((b) => b.id !== id);
  idx.unshift(entry);
  fs.writeFileSync(idxFile, JSON.stringify(idx, null, 1));
  return { id, title, author, words, chapters: chapters.length, cover: !!cover };
}
module.exports = { addLicensedBook, readEpub };

if (require.main === module) {
  const args = process.argv.slice(2);
  const file = args.find((a) => !a.startsWith('--'));
  const opt = (k) => { const i = args.indexOf('--' + k); return i >= 0 ? (args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : true) : undefined; };
  if (!file) { console.log('node tools/licensed.js book.epub --licensor "…" --contract "…" [--until 2031-12-31] [--exclude US,FR] [--level B2] [--collections world] [--cover cover.jpg]'); process.exit(1); }
  const r = addLicensedBook(fs.readFileSync(file), file, {
    title: opt('title'), author: opt('author'), licensor: opt('licensor'), contract: opt('contract'), until: opt('until'),
    exclude: opt('exclude') ? String(opt('exclude')).toUpperCase().split(',') : [], level: opt('level'),
    collections: opt('collections') ? String(opt('collections')).split(',') : [], premium: opt('free') ? false : true, coverFile: opt('cover'),
    translator: opt('translator'), year: opt('year'),
  });
  console.log(`✓ ${r.title} — ${r.author}: ${r.words} слів, ${r.chapters} розд., обкладинка: ${r.cover ? 'з EPUB' : 'немає'}`);
}
