// News Image 4 December 2026 (v2) — front-page renderer.
// Reads stories.json (or $STORIES), builds a 1024x1024 SVG front page,
// rasterises it with sharp into entry.png (+ entry-300.png QA thumb, entry.svg).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const sharp = require('../node_modules/sharp');

const W = 1024, H = 1024, M = 12, CW = W - 2 * M; // page, margin, content width
const CREAM = '#f6f1e6', NAVY = '#12203d', RED = '#b3262e', GOLD = '#e0a31a';
const INK = '#1c2433', GREY = '#5a6272', LINE = '#d8cfba', CARD = '#fffdf6';
const SERIF = "'Noto Serif','DejaVu Serif',Georgia,serif";
const SANS = "'Noto Sans','DejaVu Sans',Helvetica,Arial,sans-serif";
const STATUS = { CONFIRMED: '#1d7a3a', OFFICIAL: '#2456a6', REPORTED: '#b57d00', CLAIM: RED, FORECAST: '#6d3bbf' };

const warns = [];
let QUIET = false;
const warn = (m) => { warns.push(m); if (!QUIET) console.log('WARN ' + m); };
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// Rough advance-width estimate (em fractions) so wrapping never overflows.
const SERIF_EM = { m: 0.88, w: 0.80, o: 0.58, n: 0.58, u: 0.58, h: 0.58, d: 0.58, b: 0.58, p: 0.58, q: 0.58, g: 0.58,
  e: 0.54, a: 0.53, c: 0.50, s: 0.46, k: 0.53, v: 0.53, x: 0.53, y: 0.53, z: 0.53, r: 0.40, f: 0.33, t: 0.38, i: 0.30, j: 0.30, l: 0.30 };
function charEm(ch, bold, serif) {
  if (ch === ' ') return 0.27;
  if (serif && SERIF_EM[ch] != null) return SERIF_EM[ch] + (bold ? 0.015 : 0);
  if ('iljtfI.,:;\'|!'.includes(ch)) return 0.30;
  if ('mwMW'.includes(ch)) return serif ? 0.90 : 0.82;
  if (ch >= 'A' && ch <= 'Z') return serif ? 0.66 : 0.66;
  if (ch >= '0' && ch <= '9') return 0.57;
  if ('-–—/()'.includes(ch)) return 0.36;
  if ('°%+→·'.includes(ch)) return 0.52;
  return (serif ? 0.55 : 0.52) + (bold ? 0.015 : 0);
}
const estW = (s, size, bold = false, serif = false) =>
  [...String(s)].reduce((a, ch) => a + charEm(ch, bold, serif), 0) * size * (serif ? 1.05 : 1.04);

// Greedy word wrap into at most maxLines; overflow is ellipsised + warned.
function wrap(text, maxW, size, { bold = false, serif = false, maxLines = 2, label = 'text' } = {}) {
  const words = String(text ?? '').split(/\s+/).filter(Boolean);
  const lines = []; let cur = '';
  for (const wd of words) {
    const trial = cur ? cur + ' ' + wd : wd;
    if (estW(trial, size, bold, serif) <= maxW || !cur) cur = trial;
    else { lines.push(cur); cur = wd; }
  }
  if (cur) lines.push(cur);
  if (lines.length > maxLines) {
    warn(`${label} needs ${lines.length} lines at ${size}px (max ${maxLines}): "${String(text).slice(0, 70)}..."`);
    const kept = lines.slice(0, maxLines);
    let last = kept[maxLines - 1];
    while (last && estW(last + '…', size, bold, serif) > maxW) last = last.slice(0, -1).trimEnd();
    kept[maxLines - 1] = last + '…';
    return kept;
  }
  for (const ln of lines) if (estW(ln, size, bold, serif) > maxW * 1.04)
    warn(`${label} line may overflow ${Math.round(maxW)}px at ${size}px: "${ln.slice(0, 60)}"`);
  return lines;
}
// Largest size in [lo..hi] whose wrap fits maxLines without truncation.
function fitWrap(text, maxW, hi, lo, opts) {
  for (let s = hi; s >= lo; s -= 0.5) {
    const before = warns.length;
    QUIET = true;
    const lines = wrap(text, maxW, s, opts);
    QUIET = false;
    if (warns.length === before) return { size: s, lines };
    warns.length = before; // discard trial warnings
  }
  const lines = wrap(text, maxW, lo, opts);
  return { size: lo, lines };
}
function trunc(text, maxW, size, bold = false, serif = false, label = 'text') {
  let s = String(text ?? '');
  if (estW(s, size, bold, serif) <= maxW) return s;
  warn(`${label} truncated to fit ${Math.round(maxW)}px: "${s.slice(0, 70)}"`);
  while (s && estW(s + '…', size, bold, serif) > maxW) s = s.slice(0, -1).trimEnd();
  return s + '…';
}
function wrapFirst(text, firstW, restW, size, label) { // line 1 narrower (label prefix), rest full width
  const words = String(text ?? '').split(/\s+/).filter(Boolean);
  const lines = []; let cur = '';
  for (const wd of words) {
    const maxW = lines.length === 0 ? firstW : restW;
    const trial = cur ? cur + ' ' + wd : wd;
    if (estW(trial, size) <= maxW || !cur) cur = trial;
    else { lines.push(cur); cur = wd; }
  }
  if (cur) lines.push(cur);
  if (lines.length > 2) {
    warn(`${label} needs ${lines.length} lines at ${size}px (max 2): "${String(text).slice(0, 70)}..."`);
    let last = lines[1];
    while (last && estW(last + '…', size) > restW) last = last.slice(0, -1).trimEnd();
    return [lines[0], last + '…'];
  }
  return lines;
}
function sourceText(source, x, y, maxW, hi) {
  const s = String(source || '').toUpperCase();
  let size = hi;
  while (size > 8 && estW(s, size, true) > maxW) size -= 0.5;
  return T(x, y, trunc(s, maxW, size, true, false, 'source'), size, { fill: GREY, bold: true });
}
const T = (x, y, s, size, { fill = INK, bold = false, serif = false, anchor = 'start', ls = 0, italic = false } = {}) =>
  `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" font-family="${serif ? SERIF : SANS}" font-size="${size}"` +
  `${bold ? ' font-weight="bold"' : ''}${italic ? ' font-style="italic"' : ''} fill="${fill}" text-anchor="${anchor}"` +
  `${ls ? ` letter-spacing="${ls}"` : ''}>${esc(s)}</text>`;
const R = (x, y, w, h, fill, rx = 0, extra = '') =>
  `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" rx="${rx}" fill="${fill}" ${extra}/>`;

// ---------- drawn scenes: each paints inside a 100x60 box, flat colour ----------
const sr = (x, y, w, h, f, rx = 0) => R(x, y, w, h, f, rx);
const sc = (cx, cy, r, f) => `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${f}"/>`;
const se = (cx, cy, rx, ry, f) => `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="${f}"/>`;
const sp = (pts, f) => `<polygon points="${pts}" fill="${f}"/>`;
const sl = (x1, y1, x2, y2, f, w = 1.4) => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${f}" stroke-width="${w}" stroke-linecap="round"/>`;
const sPath = (d, f, w = 1.6, fill = 'none') => `<path d="${d}" fill="${fill}" stroke="${f}" stroke-width="${w}" stroke-linecap="round"/>`;
const sun = (x = 86, y = 11, r = 6) => sc(x, y, r, '#f4b41a') + sc(x, y, r * 0.62, '#ffd34d');
const cloud = (x, y, s = 1, f = '#ffffff') => se(x, y, 9 * s, 3.4 * s, f) + se(x + 6 * s, y + 1, 7 * s, 2.8 * s, f);
const hills = (f1 = '#7fae6d', f2 = '#5d8f52') =>
  sp('0,60 0,38 26,20 48,36 70,22 100,40 100,60', f1) + sp('0,60 0,48 34,34 62,46 100,36 100,60', f2);
const waves = (y, f = '#2e6f9e') => [0, 1, 2].map(i =>
  sPath(`M0 ${y + i * 5} q6 -3 12 0 t12 0 t12 0 t12 0 t12 0 t12 0 t12 0 t12 0`, f, 1.5)).join('');
const columns = (x, y, n, gap, w, h, f) => Array.from({ length: n }, (_, i) => sr(x + i * gap, y, w, h, f)).join('');
const crowd = (y, f = '#33415c') => [8, 20, 33, 46, 59, 72, 85].map((x, i) =>
  sc(x, y - (i % 2) * 2, 2.6, f) + sr(x - 2.4, y + 2 - (i % 2) * 2, 4.8, 6, f, 2)).join('');

const SCENES = {
  train: () => sr(0, 0, 100, 60, '#bcd9ea') + sun(12, 10) + hills() +
    sr(14, 34, 62, 13, '#a62b2b', 3) + sr(14, 34, 62, 4, '#7e1d1d', 2) +
    [20, 32, 44, 56].map(x => sr(x, 40, 8, 5, '#ffe9a8', 1)).join('') +
    sp('76,47 88,40 88,47', '#7e1d1d') + sc(24, 50, 3.4, '#222') + sc(44, 50, 3.4, '#222') + sc(66, 50, 3.4, '#222') +
    sl(2, 54, 98, 54, '#4a4a4a', 1.6) + [8, 24, 40, 56, 72, 88].map(x => sl(x, 52, x, 56, '#6b5636', 1.6)).join('') +
    cloud(84, 16, 0.8, '#eef6fb'),
  parliament: () => sr(0, 0, 100, 60, '#cfe3f2') + sun() + sr(0, 50, 100, 10, '#8aa87e') +
    sr(18, 34, 64, 17, '#e8dcc0') + sp('14,34 86,34 78,27 22,27', '#b49b62') +
    sPath('M34 27 a16 13 0 0 1 32 0 Z', '#3f6d8e', 0, '#3f6d8e') + sl(50, 14, 50, 6, '#333', 1.2) +
    sp('50,6 60,8.5 50,11', RED) + columns(23, 37, 7, 8.6, 3.6, 12, '#fff7e0') + sr(44, 42, 12, 9, '#5a4632'),
  plane: () => sr(0, 0, 100, 60, '#a9cfe8') + sun(88, 10) + cloud(18, 14) + cloud(70, 44, 1.2) + cloud(24, 48, 0.9) +
    sp('8,36 62,26 90,28 92,33 64,38 30,42 12,41', '#f4f6f8') + sp('52,34 38,48 46,48 62,36', '#2456a6') +
    sp('14,37 6,24 13,23 22,34', RED) + [34, 44, 54, 64].map(x => sc(x, 32.5 - (x - 34) * 0.05, 1.7, '#2456a6')).join('') +
    sl(6, 52, 44, 46, '#ffffff', 1.2),
  candle: () => sr(0, 0, 100, 60, '#1d2742') + [14, 34, 58, 82].map(x => sc(x, 8 + (x % 7), 0.9, '#ffe9a8')).join('') +
    sr(0, 50, 100, 10, '#141b30') +
    [[26, 22], [50, 15], [74, 25]].map(([x, h]) => sr(x - 4, 50 - h, 8, h, '#f3ead2', 1.5) +
      se(x, 46 - h, 2.6, 4.6, '#f4b41a') + se(x, 47.5 - h, 1.3, 2.6, '#ffe9a8')).join('') +
    se(50, 53, 30, 4, '#2e5d3a'),
  ship: () => sr(0, 0, 100, 60, '#bcd9ea') + sun(12, 10) + sr(0, 40, 100, 20, '#2e6f9e') + waves(46, '#7fb6d9') +
    sp('12,40 82,40 74,49 22,49', '#33415c') + sr(24, 31, 16, 9, RED) + sr(42, 31, 16, 9, GOLD) + sr(33, 22, 16, 9, '#3f8e5a') +
    sr(66, 26, 10, 14, '#e8eef2') + sr(68, 28, 6, 4, '#2456a6') +
    sc(90, 50, 4.5, '#222') + [0, 60, 120, 180, 240, 300].map(a => sl(90, 50, 90 + 7 * Math.cos(a * Math.PI / 180), 50 + 7 * Math.sin(a * Math.PI / 180), '#222', 1.4)).join(''),
  chess: () => sr(0, 0, 100, 60, '#2e5d3a') +
    Array.from({ length: 16 }, (_, i) => sr(24 + (i % 4) * 13, 6 + Math.floor(i / 4) * 12, 13, 12, (i + Math.floor(i / 4)) % 2 ? '#3a3a3a' : '#f3ead2')).join('') +
    sc(43, 20, 5, '#f4b41a') + sp('38,38 48,38 45,25 41,25', '#f4b41a') +
    sc(63, 32, 5, '#222') + sp('58,50 68,50 65,37 61,37', '#222') + sc(43, 20, 2, '#a62b2b'),
  'chart-down': () => sr(0, 0, 100, 60, '#f7ecd2') + sl(12, 6, 12, 50, '#8a7a52', 1.4) + sl(12, 50, 94, 50, '#8a7a52', 1.4) +
    [20, 34, 48, 62, 76].map((x, i) => sr(x, 50 - (34 - i * 6), 9, 34 - i * 6, i > 2 ? RED : '#c9a86a')).join('') +
    sPath('M16 14 L40 22 L58 28 L88 44', RED, 2.6) + sp('88,44 79,43 84,36', RED),
  'chart-up': () => sr(0, 0, 100, 60, '#e2f0e4') + sl(12, 6, 12, 50, '#5d8f52', 1.4) + sl(12, 50, 94, 50, '#5d8f52', 1.4) +
    [20, 34, 48, 62, 76].map((x, i) => sr(x, 50 - (10 + i * 7), 9, 10 + i * 7, i > 2 ? '#1d7a3a' : '#8fc49a')).join('') +
    sPath('M16 42 L40 32 L58 24 L88 10', '#1d7a3a', 2.6) + sp('88,10 79,11 84,18', '#1d7a3a'),
  gauge: () => sr(0, 0, 100, 60, '#eef2f7') + sPath('M14 48 a38 38 0 0 1 76 0', '#33415c', 3) +
    sPath('M14 48 a38 38 0 0 1 30 -34', '#1d7a3a', 5) + sPath('M66 17 a38 38 0 0 1 24 31', RED, 5) +
    [180, 135, 90, 45, 0].map(a => sl(50 + 31 * Math.cos(a * Math.PI / 180), 48 - 31 * Math.sin(a * Math.PI / 180),
      50 + 36 * Math.cos(a * Math.PI / 180), 48 - 36 * Math.sin(a * Math.PI / 180), '#33415c', 1.6)).join('') +
    sl(50, 48, 72, 26, RED, 2.6) + sc(50, 48, 4, '#33415c'),
  thermometer: () => sr(0, 0, 100, 60, '#fdeeda') + sun(82, 13, 8) + sr(0, 50, 100, 10, '#e0b27a') +
    sr(40, 6, 11, 40, '#ffffff', 5) + sr(43.5, 16, 4, 30, RED, 2) + sc(45.5, 48, 8, RED) + sc(45.5, 48, 4.5, '#e05a5a') +
    [14, 22, 30, 38].map(y => sl(53, y, 59, y, '#8a7a52', 1.3)).join('') +
    [18, 30].map(x => sPath(`M${x} 44 q3 -5 0 -10 q-3 -5 0 -10`, '#e08a1a', 1.8)).join(''),
  station: () => sr(0, 0, 100, 60, '#d7e6f0') + sr(10, 18, 80, 32, '#e8dcc0') + sp('6,18 94,18 84,8 16,8', '#8a4a3a') +
    sc(50, 15, 5.5, '#fff') + sl(50, 15, 50, 11.5, '#222', 1.2) + sl(50, 15, 53, 16.5, '#222', 1.2) +
    sr(20, 30, 26, 20, '#2456a6', 3) + sr(24, 34, 8, 7, '#ffe9a8') + sr(35, 34, 8, 7, '#ffe9a8') +
    sc(26, 52, 3, '#222') + sc(40, 52, 3, '#222') + sr(56, 28, 30, 8, NAVY) +
    [60, 68, 76].map(x => sr(x, 40, 6, 10, '#5a4632')).join('') + sr(0, 54, 100, 6, '#9a8f78'),
  court: () => sr(0, 0, 100, 60, '#e6e2d4') + sr(0, 52, 100, 8, '#b8ad92') +
    sp('50,5 92,20 8,20', '#8a7a52') + sc(50, 14, 3.4, GOLD) + sr(12, 20, 76, 4, '#a08c5e') +
    columns(17, 24, 6, 12.4, 5, 24, '#f7f1de') + sr(10, 48, 80, 4, '#a08c5e') + sr(44, 34, 12, 14, '#5a4632'),
  shield: () => sr(0, 0, 100, 60, '#cfe0ee') + hills('#9db98a', '#7d9c6a') +
    sp('50,6 72,13 72,32 q0 15 -22 22 q-22 -7 -22 -22 L28,13', '#2456a6') +
    sp('50,11 66,16 66,31 q0 11 -16 17 q-16 -6 -16 -17 L34,16', '#3f74c9') +
    sPath('M40 30 l7 7 l14 -15', '#ffffff', 3.4),
  rescue: () => sr(0, 0, 100, 60, '#bcd9ea') + cloud(20, 12) + sr(0, 36, 100, 24, '#2e6f9e') + waves(44, '#a8d2ec') +
    sp('18,40 78,40 68,50 28,50', '#e07b1a') + sr(40, 30, 18, 10, '#f4f6f8') + sr(44, 32, 10, 5, '#2456a6') +
    sc(86, 30, 7, '#ffffff') + sc(86, 30, 3.6, '#bcd9ea') +
    [45, 135, 225, 315].map(a => sl(86 + 4 * Math.cos(a * Math.PI / 180), 30 + 4 * Math.sin(a * Math.PI / 180),
      86 + 7 * Math.cos(a * Math.PI / 180), 30 + 7 * Math.sin(a * Math.PI / 180), RED, 2.6)).join('') + sc(30, 34, 3, '#33415c'),
  aid: () => sr(0, 0, 100, 60, '#f2e3c8') + sun(12, 10) + sr(0, 46, 100, 14, '#cbb27e') +
    sp('8,46 26,28 44,46', '#f4f6f8') + sp('26,46 26,34 34,46', '#2456a6') +
    sr(52, 34, 34, 13, '#ffffff', 2) + sr(64, 36.5, 10, 3.4, RED) + sr(67.3, 33.2, 3.4, 10, RED) +
    sc(60, 50, 3.6, '#222') + sc(79, 50, 3.6, '#222') + sr(88, 38, 9, 9, '#c9a86a') + sr(90, 30, 8, 8, '#b49b62'),
  chip: () => sr(0, 0, 100, 60, '#16283f') +
    [18, 30, 42].map(y => sl(8, y, 30, y, GOLD, 1.6) + sl(70, y, 92, y, GOLD, 1.6)).join('') +
    [38, 50, 62].map(x => sl(x, 2, x, 14, GOLD, 1.6) + sl(x, 46, x, 58, GOLD, 1.6)).join('') +
    sr(30, 14, 40, 32, '#2456a6', 3) + sr(38, 21, 24, 18, '#12203d', 2) + sc(50, 30, 5, GOLD) +
    [14, 86].map(x => sc(x, 30, 2.4, '#7fb6d9')).join(''),
  flag: () => sr(0, 0, 100, 60, '#cfe3f2') + sun() + sl(24, 4, 24, 52, '#5a4632', 2.2) +
    sPath('M24 6 q14 -5 26 0 q12 5 24 0 l0 15 q-12 5 -24 0 q-12 -5 -26 0 Z', RED, 0, RED) +
    sc(49, 13.5, 4.4, '#ffffff') + sr(0, 50, 100, 10, '#8aa87e') + crowd(46),
  scales: () => sr(0, 0, 100, 60, '#f2e8d2') + sl(50, 8, 50, 46, '#8a6d2f', 2.6) + sc(50, 7, 3.4, GOLD) +
    sl(16, 14, 84, 14, '#8a6d2f', 2.2) + sr(38, 46, 24, 5, '#8a6d2f', 2) +
    [[16, 30], [84, 24]].map(([x, y]) => sl(x, 14, x - 9, y, '#8a6d2f', 1.2) + sl(x, 14, x + 9, y, '#8a6d2f', 1.2) +
      sPath(`M${x - 12} ${y} a12 6 0 0 0 24 0 Z`, GOLD, 0, GOLD)).join(''),
  building: () => sr(0, 0, 100, 60, '#c9d8e6') + sun(10, 9, 5) + sr(0, 52, 100, 8, '#7a8699') +
    sr(14, 18, 22, 34, '#5a6d84') + sr(42, 8, 24, 44, '#33415c') + sr(72, 26, 18, 26, '#7d90a8') +
    [20, 48, 78].map(x => [16, 26, 36].map(y => sr(x, y + (x % 9), 5, 6, '#ffe9a8')).join('')).join('') +
    sl(54, 8, 54, 2, RED, 1.4) + sc(54, 3, 1.8, RED),
  heat: () => sr(0, 0, 100, 60, '#fde3c2') + sun(50, 16, 11) +
    [0, 45, 90, 135, 180, 225, 270, 315].map(a => sl(50 + 15 * Math.cos(a * Math.PI / 180), 16 + 15 * Math.sin(a * Math.PI / 180),
      50 + 19 * Math.cos(a * Math.PI / 180), 16 + 19 * Math.sin(a * Math.PI / 180), '#e08a1a', 2)).join('') +
    sr(0, 44, 100, 16, '#d99a55') + sPath('M8 52 l14 -4 l10 5 l16 -3', '#8a5a2a', 1.5) +
    sPath('M58 55 l14 -5 l12 4', '#8a5a2a', 1.5),
  ballot: () => sr(0, 0, 100, 60, '#e2ecf5') + sr(0, 50, 100, 10, '#9db3c6') +
    sr(38, 8, 24, 26, '#ffffff', 1.5) + sPath('M44 21 l5 5 l9 -11', '#1d7a3a', 2.8) +
    sr(24, 34, 52, 18, '#2456a6', 2) + sr(38, 32.5, 24, 3.4, '#12203d', 1.6) + sc(50, 43, 4.6, GOLD),
  mine: () => sr(0, 0, 100, 60, '#a9cfe8') + sr(0, 30, 100, 30, '#2e6f9e') + waves(38, '#7fb6d9') +
    sp('6,30 34,30 29,36 12,36', '#33415c') + sr(15, 23, 11, 7, RED) +
    sc(66, 42, 10, '#26303e') + [0, 45, 90, 135, 180, 225, 270, 315].map(a =>
      sl(66 + 9 * Math.cos(a * Math.PI / 180), 42 + 9 * Math.sin(a * Math.PI / 180),
        66 + 15 * Math.cos(a * Math.PI / 180), 42 + 15 * Math.sin(a * Math.PI / 180), '#26303e', 2.2)).join('') +
    sc(62, 38, 2.6, '#5a6d84'),
  hospital: () => sr(0, 0, 100, 60, '#dcebf2') + sr(0, 50, 100, 10, '#9db3c6') +
    sr(16, 14, 44, 36, '#f4f6f8') + sr(33, 18, 10, 4, RED) + sr(36, 15, 4, 10, RED) +
    [22, 34, 46].map(x => [32, 41].map(y => sr(x, y, 7, 6, '#7fb6d9')).join('')).join('') +
    sr(64, 36, 26, 12, '#ffffff', 2) + sr(72, 39, 9, 3, RED) + sr(75, 36.5, 3, 8, RED) +
    sc(70, 50, 3.4, '#222') + sc(84, 50, 3.4, '#222'),
  rocket: () => sr(0, 0, 100, 60, '#101c33') + [12, 30, 70, 88, 55].map((x, i) => sc(x, 7 + i * 6, 1, '#ffe9a8')).join('') +
    sPath('M0 60 a62 30 0 0 1 100 0 Z', '#2456a6', 0, '#2456a6') + se(26, 56, 14, 5, '#3f8e5a') + se(74, 57, 16, 5, '#3f8e5a') +
    sp('50,4 59,20 59,36 41,36 41,20', '#f4f6f8') + sc(50, 21, 4.4, '#7fb6d9') +
    sp('41,30 32,42 41,40', RED) + sp('59,30 68,42 59,40', RED) + sp('45,36 55,36 50,50', '#f4b41a') + sp('47.5,36 52.5,36 50,45', '#e07b1a'),
  flood: () => sr(0, 0, 100, 60, '#b9c9d6') + cloud(24, 10, 1.1, '#8fa5b8') + cloud(72, 8, 1, '#7d94a9') +
    [14, 30, 46, 62, 80].map(x => sl(x, 16, x - 3, 24, '#4a7ba6', 1.4)).join('') +
    sr(12, 32, 24, 14, '#e8dcc0') + sp('9,32 39,32 24,22', '#8a4a3a') + sr(58, 34, 22, 12, '#d9c9a8') + sp('55,34 83,34 69,25', '#6d4a3a') +
    sr(0, 42, 100, 18, '#3d7ca8') + waves(47, '#a8d2ec') + waves(53, '#7fb6d9'),
  fire: () => sr(0, 0, 100, 60, '#3a2e33') + cloud(78, 10, 1.1, '#6d5a60') + cloud(58, 6, 0.9, '#57474d') +
    sr(18, 26, 40, 28, '#7a5a4a') + [24, 36, 46].map(x => [32, 42].map(y => sr(x, y, 6, 7, '#2e2226')).join('')).join('') +
    sp('14,54 26,30 34,44 42,24 50,42 58,30 64,54', '#e07b1a') + sp('24,54 33,38 40,48 47,34 54,54', '#f4b41a') +
    sr(68, 40, 22, 10, RED, 2) + sc(74, 52, 3.4, '#222') + sc(85, 52, 3.4, '#222'),
  bank: () => sr(0, 0, 100, 60, '#e8eef2') + sr(0, 52, 100, 8, '#b8c4ce') +
    sp('50,4 88,18 12,18', '#33415c') + sc(50, 13, 3.2, GOLD) + sr(16, 18, 68, 4, '#5a6d84') +
    columns(20, 22, 5, 13.4, 5.4, 26, '#f7f1de') + sr(14, 48, 72, 4, '#5a6d84') +
    sc(82, 42, 8, GOLD) + `<text x="82" y="46.5" font-family="${SERIF}" font-size="11" font-weight="bold" fill="#7a5a00" text-anchor="middle">%</text>`,
  phone: () => sr(0, 0, 100, 60, '#2b3550') + sr(38, 4, 24, 52, '#10151f', 4) + sr(41, 9, 18, 40, '#7fb6d9', 2) +
    sPath('M44 40 L50 30 L54 34 L58 22', RED, 2) + sc(50, 52, 1.8, '#5a6272') +
    [18, 78].map(x => sc(x, 18, 5, GOLD) + sc(x, 18, 2.2, '#2b3550')).join('') +
    sl(23, 18, 36, 24, GOLD, 1.2) + sl(73, 18, 64, 24, GOLD, 1.2),
  trophy: () => sr(0, 0, 100, 60, '#274035') + [16, 84].map(x => sc(x, 12, 2, GOLD)).join('') +
    sPath('M36 8 h28 v12 a14 13 0 0 1 -28 0 Z', GOLD, 0, GOLD) +
    sPath('M36 12 a10 8 0 0 0 4 14', GOLD, 2.6) + sPath('M64 12 a10 8 0 0 1 -4 14', GOLD, 2.6) +
    sr(46, 32, 8, 8, '#c98f10') + sr(38, 40, 24, 5, '#8a6d2f', 1.5) +
    sr(24, 48, 16, 8, '#5a6d84') + sr(42, 45, 16, 11, '#33415c') + sr(60, 50, 16, 6, '#7d90a8'),
  generic: () => sr(0, 0, 100, 60, '#cfe3f2') + sc(50, 30, 21, '#7fb6d9') +
    se(42, 23, 10, 6, '#5d9c6a') + se(60, 38, 9, 6, '#5d9c6a') + se(58, 18, 6, 4, '#7db98a') +
    sPath('M29 30 h42 M50 9 a30 21 0 0 1 0 42 M50 9 a30 21 0 0 0 0 42', '#ffffff88', 1.1) +
    sp('50,44 43,32 a7 7 0 1 1 14 0 Z', RED) + sc(50, 31, 3, '#fff'),
};
SCENES['chart'] = SCENES['chart-up']; SCENES['heatwave'] = SCENES.heat;
SCENES['space'] = SCENES.rocket; SCENES['globe'] = SCENES.generic;

let clipSeq = 0;
function scene(name, x, y, w, h) {
  const fn = SCENES[name] || SCENES.generic;
  if (!SCENES[name]) warn(`unknown scene "${name}", generic used`);
  const id = 'sc' + (++clipSeq);
  return `<clipPath id="${id}"><rect x="${x}" y="${y}" width="${w}" height="${h}"/></clipPath>` +
    `<g clip-path="url(#${id})"><g transform="translate(${x} ${y}) scale(${(w / 100).toFixed(3)} ${(h / 60).toFixed(3)})">${fn()}</g></g>`;
}
function badge(chip, x, y, w, size) { // red chip pinned to scene top-right
  if (!chip) return '';
  const s = String(chip).toUpperCase();
  const bw = Math.min(w - 34, estW(s, size, true) + 14);
  const label = trunc(s, bw - 12, size, true, false, 'badge');
  return R(x + w - bw - 5, y + 5, bw, size + 8, RED, 3) +
    T(x + w - bw / 2 - 5, y + 5 + size + 1.5, label, size, { fill: '#fff', bold: true, anchor: 'middle' });
}
const numDot = (n, x, y, r) => sc(x + r + 4, y + r + 4, r, RED) +
  T(x + r + 4, y + r + 4 + r * 0.38, n, r * 1.05, { fill: '#fff', bold: true, anchor: 'middle' });
function tagPill(status, rightX, y) {
  const s = String(status || 'REPORTED').toUpperCase();
  const col = STATUS[s] || GREY;
  const w = estW(s, 10, true) + 14;
  return { w, svg: R(rightX - w, y - 12, w, 16, col, 3) + T(rightX - w / 2, y, s, 10, { fill: '#fff', bold: true, anchor: 'middle' }) };
}

// ---------- world map: rough continent polygons in lon/lat ----------
const LAND = [
  [[-168,66],[-140,70],[-125,72],[-110,68],[-95,69],[-85,66],[-80,62],[-78,58],[-65,50],[-60,46],[-70,42],[-74,39],[-76,35],[-81,31],[-81,26],[-84,30],[-89,30],[-94,29],[-97,26],[-97,22],[-94,18],[-90,21],[-87,21],[-88,16],[-83,9],[-79,9],[-83,15],[-92,15],[-97,16],[-102,18],[-105,20],[-110,24],[-114,29],[-117,33],[-122,37],[-124,46],[-130,54],[-145,60],[-160,58],[-168,66]],
  [[-79,9],[-72,12],[-64,10],[-52,5],[-44,-3],[-35,-8],[-39,-15],[-40,-22],[-48,-26],[-52,-33],[-58,-39],[-62,-41],[-65,-45],[-68,-50],[-69,-54],[-71,-54],[-74,-50],[-73,-44],[-73,-37],[-71,-30],[-70,-20],[-75,-15],[-79,-8],[-81,-4],[-80,1],[-77,4],[-79,9]],
  [[-17,15],[-10,31],[0,36],[10,37],[20,32],[30,31],[34,28],[38,22],[43,12],[48,11],[51,12],[48,5],[42,-2],[40,-10],[36,-20],[33,-26],[28,-33],[20,-35],[17,-32],[14,-22],[12,-15],[9,-1],[9,4],[4,6],[-3,5],[-8,5],[-13,8],[-17,15]],
  [[-9,43],[-9,37],[-2,37],[3,42],[7,44],[10,44],[14,42],[18,40],[16,38],[19,42],[23,36],[26,38],[27,41],[30,46],[28,50],[24,54],[20,55],[18,56],[21,60],[25,60],[30,62],[28,66],[32,70],[20,70],[12,66],[5,61],[5,58],[0,52],[-2,50],[-5,48],[-2,44],[-9,43]],
  [[30,70],[45,68],[60,69],[75,72],[90,75],[105,77],[120,73],[135,72],[150,70],[165,69],[178,66],[170,60],[160,55],[156,51],[142,50],[141,45],[135,35],[129,33],[122,31],[120,25],[110,20],[108,12],[104,8],[100,6],[98,10],[94,17],[91,22],[88,22],[80,15],[77,8],[73,16],[68,23],[61,25],[57,27],[52,26],[50,29],[48,30],[44,29],[43,12],[39,21],[35,29],[36,36],[30,41],[28,46],[30,55],[30,70]],
  [[113,-22],[114,-28],[115,-34],[118,-35],[124,-33],[130,-32],[136,-35],[140,-38],[145,-38],[150,-37],[153,-30],[153,-25],[150,-22],[146,-19],[142,-11],[142,-14],[136,-15],[136,-12],[132,-11],[126,-14],[122,-17],[118,-20],[113,-22]],
  [[130,31],[133,34],[137,35],[140,36],[141,40],[142,44],[140,44],[139,38],[135,34],[131,33],[130,31]],
  [[-46,60],[-42,65],[-32,68],[-22,70],[-20,76],[-30,82],[-45,80],[-55,72],[-53,64],[-46,60]],
  [[95,5],[104,0],[110,-3],[119,-2],[125,-4],[131,-3],[136,-2],[141,-3],[146,-6],[150,-9],[147,-9],[140,-8],[132,-8],[124,-9],[117,-8],[110,-7],[102,-4],[96,2],[95,5]],
];
function worldMap(x, y, w, h, stories) {
  const px = (lon) => x + (lon + 180) / 360 * w;
  const py = (lat) => y + (78 - Math.max(-58, Math.min(78, lat))) / 136 * h;
  let out = R(x, y, w, h, '#dbe7ee', 4);
  for (const poly of LAND)
    out += `<polygon points="${poly.map(([lon, lat]) => px(lon).toFixed(1) + ',' + py(lat).toFixed(1)).join(' ')}" fill="#b3a888" stroke="#9a8f6d" stroke-width="0.7"/>`;
  for (const s of stories) {
    if (typeof s.lat !== 'number' || typeof s.lon !== 'number') { warn(`story ${s.n} has no lat/lon, pin skipped`); continue; }
    const cx = px(s.lon), cy = py(s.lat);
    out += sc(cx, cy, 7.5, RED) + `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="7.5" fill="none" stroke="#fff" stroke-width="1.2"/>` +
      T(cx, cy + 3, s.n, 8.5, { fill: '#fff', bold: true, anchor: 'middle' });
  }
  return out;
}

// ---------- page assembly ----------
function buildPage(d) {
  const leads = d.leads || [], cards = d.cards || [], also = d.also || [];
  if (leads.length !== 3) warn(`expected 3 leads, got ${leads.length}`);
  if (cards.length !== 10) warn(`expected 10 cards, got ${cards.length}`);
  const drawn = [...leads, ...cards];
  drawn.forEach((s, i) => { if (s.n == null) s.n = i + 1; });
  let o = R(0, 0, W, H, CREAM);

  // Masthead (0..150)
  o += R(0, 0, W, 150, NAVY);
  o += T(M, 26, String(d.kicker || 'THE WORLD IN ONE DAY').toUpperCase(), 13, { fill: GOLD, bold: true, ls: 2.2 });
  const meta = `${d.storyCount ?? drawn.length + also.length} STORIES · ${d.regionCount ?? '?'} REGIONS · ALL TIMES UTC`;
  o += T(W - M, 26, meta, 12.5, { fill: '#cfd8e6', bold: true, anchor: 'end', ls: 0.6 });
  const date = String(d.dateLine || '');
  const dateW = estW(date, 98, true, true);
  const sx = Math.min(1, CW / dateW);
  if (sx < 0.84) warn(`dateLine very long (${Math.round(dateW)}px at 96px), squeezed to ${(sx * 100).toFixed(0)}%`);
  o += `<g transform="translate(${M} 0) scale(${sx.toFixed(3)} 1)"><text x="0" y="100" font-family="${SERIF}" font-size="98" font-weight="bold" fill="#ffffff">${esc(date)}</text></g>`;
  const sub = (d.subtitle || []).join('  ·  ');
  let subSize = 17;
  while (subSize > 16 && estW(sub, subSize, true, true) > CW) subSize -= 0.5;
  const subSx = Math.min(1, CW / estW(sub, subSize, true, true));
  if (subSx < 1) warn('subtitle squeezed to one line');
  o += `<g transform="translate(${M} 0) scale(${subSx.toFixed(3)} 1)"><text x="0" y="137" font-family="${SERIF}" font-size="${subSize}" font-weight="bold" fill="${GOLD}">${esc(sub)}</text></g>`;

  // Numbers strip (150..204)
  const nums = (d.numbers || []).slice(0, 6);
  if ((d.numbers || []).length !== 6) warn(`expected 6 numbers, got ${(d.numbers || []).length}`);
  nums.forEach((n, i) => {
    const cx = M + CW / 6 * (i + 0.5);
    let vs = 30;
    while (vs > 20 && estW(n.value, vs, true, true) > CW / 6 - 10) vs -= 1;
    o += T(cx, 183, n.value, vs, { fill: RED, bold: true, serif: true, anchor: 'middle' });
    o += T(cx, 199, trunc(n.label, CW / 6 - 8, 11, false, false, 'number caption'), 11, { fill: GREY, anchor: 'middle' });
    if (i) o += sl(M + CW / 6 * i, 158, M + CW / 6 * i, 198, LINE, 1);
  });
  o += sl(0, 204, W, 204, RED, 2);

  // Timeline strip (206..238)
  const tl = (d.timeline || []).slice(0, 8);
  if ((d.timeline || []).length > 8) warn('timeline trimmed to 8 ticks');
  o += R(0, 206, W, 32, NAVY);
  o += T(M, 227, 'UTC', 11, { fill: GOLD, bold: true });
  tl.forEach((t, i) => {
    const x = 52 + (W - 64) / Math.max(tl.length, 1) * i, cellW = (W - 64) / Math.max(tl.length, 1) - 8;
    o += T(x, 219, t.time, 11.5, { fill: GOLD, bold: true });
    const lab = wrap(t.label, cellW, 10.5, { maxLines: 1, label: 'timeline label' })[0] || '';
    o += T(x, 232, lab, 10.5, { fill: '#e8edf5' });
  });

  // Lead cards (244..502)
  const leadW = (CW - 16) / 3;
  leads.slice(0, 3).forEach((s, i) => {
    const x = M + i * (leadW + 8), y = 244, h = 258, ix = x + 10, iw = leadW - 20;
    o += R(x, y, leadW, h, CARD, 5, `stroke="${LINE}"`);
    o += scene(s.scene, x, y, leadW, 92) + badge(s.chip, x, y, leadW, 13) + numDot(s.n, x, y, 13);
    let cy = y + 108;
    o += T(ix, cy, trunc(String(s.region || '').toUpperCase(), iw, 11.5, true, false, 'lead kicker'), 11.5, { fill: RED, bold: true, ls: 0.7 });
    const head = fitWrap(s.headline, iw, 25, 22, { bold: true, serif: true, maxLines: 2, label: `lead ${s.n} headline` });
    head.lines.forEach((ln) => { cy += head.size + 2; o += T(ix, cy, ln, head.size, { bold: true, serif: true }); });
    cy += (2 - head.lines.length) * (head.size + 2);
    const det = fitWrap(s.detail, iw, 13, 12, { maxLines: 2, label: `lead ${s.n} detail` });
    det.lines.forEach((ln) => { cy += 15.5; o += T(ix, cy, ln, det.size, { fill: '#333c4d' }); });
    const prefixW = estW('WHY IT MATTERS', 12, true) + 8;
    const whyLines = wrapFirst(s.why, iw - prefixW, iw, 12, `lead ${s.n} why`);
    whyLines.forEach((ln, li) => {
      cy += 14.5;
      if (li === 0) o += T(ix, cy, 'WHY IT MATTERS', 12, { fill: RED, bold: true }) + T(ix + prefixW, cy, ln, 12, { fill: '#333c4d' });
      else o += T(ix, cy, ln, 12, { fill: '#333c4d' });
    });
    const tag = tagPill(s.status, x + leadW - 8, y + h - 10);
    o += sourceText(s.source, ix, y + h - 10, iw - tag.w - 6, 10.5) + tag.svg;
  });

  // Medium cards: 2 rows x 5 (508..768)
  const cardW = (CW - 24) / 5, cardH = 127;
  cards.slice(0, 10).forEach((s, i) => {
    const x = M + (i % 5) * (cardW + 6), y = 508 + Math.floor(i / 5) * (cardH + 6), ix = x + 7, iw = cardW - 14;
    o += R(x, y, cardW, cardH, CARD, 5, `stroke="${LINE}"`);
    o += scene(s.scene, x, y, cardW, 40) + badge(s.chip, x, y, cardW, 10.5) + numDot(s.n, x, y, 10);
    let cy = y + 52;
    o += T(ix, cy, trunc(String(s.region || '').toUpperCase(), iw, 10, true, false, 'card kicker'), 10, { fill: RED, bold: true, ls: 0.4 });
    const head = fitWrap(s.headline, iw, 15.5, 13.5, { bold: true, maxLines: 2, label: `card ${s.n} headline` });
    head.lines.forEach((ln) => { cy += head.size + 1.5; o += T(ix, cy, ln, head.size, { bold: true }); });
    cy += (2 - head.lines.length) * (head.size + 1.5) + 13;
    if (s.detail) o += T(ix, cy, trunc(s.detail, iw, 11, false, false, `card ${s.n} detail`), 11, { fill: '#333c4d' });
    const tag = tagPill(s.status, x + cardW - 6, y + cardH - 8);
    o += sourceText(s.source, ix, y + cardH - 8, iw - tag.w - 4, 9.5) + tag.svg;
  });

  // Map + also row (774..910)
  const mapW = 300;
  o += T(M, 788, 'WHERE IT HAPPENED — PINS 1–13', 12, { fill: NAVY, bold: true, ls: 0.5 });
  o += worldMap(M, 794, mapW, 64, drawn);
  drawn.forEach((s, i) => { // place list under the map, 4 columns
    const px = M + (i % 4) * (mapW / 4), py = 872 + Math.floor(i / 4) * 13;
    o += T(px, py, s.n, 10, { fill: RED, bold: true }) +
      T(px + (s.n >= 10 ? 15 : 9), py, trunc(s.place || s.region || '', mapW / 4 - 17, 9.5, false, false, 'place'), 9.5);
  });
  const ax = M + mapW + 16, aw = W - M - ax;
  const lastN = drawn.length + also.length;
  o += T(ax, 788, `ALSO ON ${String(d.dateLine || '').toUpperCase()} — STORIES ${drawn.length + 1}–${lastN}`, 12.5,
    { fill: NAVY, bold: true, ls: 0.4 });
  o += T(W - M, 788, 'REGION — fact (outlet)', 10, { fill: GREY, italic: true, anchor: 'end' });
  const rows = Math.ceil(also.length / 2) || 1;
  const lh = Math.min(14.5, 112 / rows), aSize = lh >= 13.5 ? 11.5 : 11;
  if (rows > 9) warn(`also list has ${rows} rows, line height squeezed to ${lh.toFixed(1)}`);
  also.forEach((a, i) => {
    const col = Math.floor(i / rows), row = i % rows;
    const x = ax + col * (aw / 2 + 4), colW = aw / 2 - 8, y = 794 + lh * (row + 0.85);
    const region = String(a.region || '').toUpperCase();
    const rest = trunc(`— ${a.fact} (${a.outlet})`, colW - estW(region + ' ', aSize, true), aSize, false, false, 'also line');
    o += T(x, y, region, aSize, { fill: RED, bold: true }) + T(x + estW(region, aSize, true) / 1.04 + 4, y, rest, aSize);
  });

  // Date-check box (916..966)
  o += R(M, 916, CW, 50, '#fdf3f0', 4, `stroke="${RED}" stroke-width="1.6"`);
  const dayName = String(d.dateLine || '').replace(/\s+\d{4}$/, '').toUpperCase();
  o += T(M + 9, 932, `DATE CHECK — THESE ARE NOT ${dayName}`, 12.5, { fill: RED, bold: true, ls: 0.5 });
  wrap((d.dateCheck || []).join('  ·  '), CW - 18, 11.5, { maxLines: 2, label: 'dateCheck' })
    .forEach((ln, i) => { o += T(M + 9, 947 + i * 13.5, ln, 11.5, { fill: '#4d2a2a' }); });

  // Legend + footer (972..1024)
  const legend = [['CONFIRMED', '2+ major outlets'], ['OFFICIAL', 'an authority’s word'],
    ['REPORTED', 'one outlet, not verified'], ['CLAIM', 'one side’s word only'], ['FORECAST', 'due / expected']];
  let lx = M;
  o += T(lx, 988, 'HOW SURE', 11, { fill: NAVY, bold: true }); lx += 62;
  for (const [name, mean] of legend) {
    const tw = estW(name, 9.5, true) + 12;
    o += R(lx, 977, tw, 15, STATUS[name], 3) + T(lx + tw / 2, 988, name, 9.5, { fill: '#fff', bold: true, anchor: 'middle' });
    lx += tw + 5;
    o += T(lx, 988, mean, 10.5, { fill: GREY });
    lx += estW(mean, 10.5) + 14;
  }
  if (lx > W - M + 4) warn(`legend overflows page width (${Math.round(lx)}px)`);
  o += T(M, 1012, d.footer || `Every story happened or was first reported on ${d.dateLine}. Scenes are drawings, not photographs.`,
    11.5, { fill: GREY, italic: true });
  o += T(W - M, 1012, `${W} × ${H}`, 10.5, { fill: GREY, anchor: 'end' });
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${o}</svg>`;
}

// ---------- run ----------
const storiesPath = process.env.STORIES
  ? path.resolve(HERE, process.env.STORIES) : path.join(HERE, 'stories.json');
const data = JSON.parse(fs.readFileSync(storiesPath, 'utf8'));
const svg = buildPage(data);
fs.writeFileSync(path.join(HERE, 'entry.svg'), svg);
const png = await sharp(Buffer.from(svg)).png({ compressionLevel: 9 }).toBuffer();
fs.writeFileSync(path.join(HERE, 'entry.png'), png);
const thumb = await sharp(png).resize(300, 300).png().toBuffer();
fs.writeFileSync(path.join(HERE, 'entry-300.png'), thumb);
const drawnN = (data.leads || []).length + (data.cards || []).length;
console.log(`stories file : ${storiesPath}`);
console.log(`counts       : ${drawnN} drawn (${(data.leads || []).length} leads + ${(data.cards || []).length} cards) + ${(data.also || []).length} also = ${drawnN + (data.also || []).length}`);
console.log(`entry.png    : ${png.length} bytes (${(png.length / 1024).toFixed(0)} KiB), entry-300.png: ${thumb.length} bytes, entry.svg: ${svg.length} bytes`);
if (png.length > 1024 * 1024) warn('entry.png exceeds 1 MiB');
console.log(warns.length ? `${warns.length} warning(s) above` : 'no warnings');
