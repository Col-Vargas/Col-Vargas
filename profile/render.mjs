import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import * as simpleIcons from 'simple-icons';
import subsetFont from 'subset-font';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const configPath = path.join(__dirname, 'config.json');
const dataPath = path.join(__dirname, 'data', 'github.json');
const cardsDir = path.join(__dirname, 'cards');

const config = JSON.parse(await fs.readFile(configPath, 'utf8'));

// Load JetBrains Mono fonts (latin + latin-ext for full Turkish glyph support)
const fontsDir = path.join(rootDir, 'node_modules', '@fontsource', 'jetbrains-mono', 'files');
const [fontRegularBuf, fontBoldBuf, fontExtRegularBuf, fontExtBoldBuf] = await Promise.all([
  fs.readFile(path.join(fontsDir, 'jetbrains-mono-latin-400-normal.woff2')),
  fs.readFile(path.join(fontsDir, 'jetbrains-mono-latin-700-normal.woff2')),
  fs.readFile(path.join(fontsDir, 'jetbrains-mono-latin-ext-400-normal.woff2')),
  fs.readFile(path.join(fontsDir, 'jetbrains-mono-latin-ext-700-normal.woff2'))
]);

// Load fetched GitHub data or fall back to clearly-labeled sample data
let githubData = null;
let isSampleData = false;
try {
  githubData = JSON.parse(await fs.readFile(dataPath, 'utf8'));
} catch {
  isSampleData = true;
  githubData = createSampleData();
}

function createSampleData() {
  const weeks = [];
  const today = new Date('2026-12-17T00:00:00Z');
  const totalDays = 52 * 7;
  const start = new Date(today.getTime() - (totalDays - 1) * 86400000);
  let seed = 424242;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 0xffffffff;
  };
  const streakStartIdx = 220;
  const streakLen = 19;
  const allDays = [];
  for (let i = 0; i < totalDays; i++) {
    const d = new Date(start.getTime() + i * 86400000);
    const iso = d.toISOString().slice(0, 10);
    let count = 0;
    if (i >= streakStartIdx && i < streakStartIdx + streakLen) {
      count = 2 + Math.floor(rand() * 8);
    } else if (i >= totalDays - 5) {
      count = 1 + Math.floor(rand() * 5);
    } else {
      const r = rand();
      if (r > 0.58) count = 1 + Math.floor(rand() * 3);
      if (r > 0.84) count = 4 + Math.floor(rand() * 6);
      if (r > 0.95) count = 10 + Math.floor(rand() * 8);
    }
    allDays.push({ date: iso, contributionCount: count, weekday: d.getUTCDay() });
  }
  for (let w = 0; w < 52; w++) {
    weeks.push({ contributionDays: allDays.slice(w * 7, w * 7 + 7) });
  }
  return {
    username: config.username,
    stats: {
      commits: 412,
      prs: 28,
      issues: 19,
      stars: 14,
      repos: 11,
      followers: 2
    },
    languages: [
      { name: 'C++', size: 460000, color: '#f34b7d' },
      { name: 'C#', size: 190000, color: '#178600' },
      { name: 'Lua', size: 140000, color: '#000080' },
      { name: 'TypeScript', size: 110000, color: '#3178c6' },
      { name: 'Rust', size: 60000, color: '#dea584' },
      { name: 'Other', size: 40000, color: '#8b949e' }
    ],
    streak: {
      totalContributions: allDays.reduce((s, d) => s + d.contributionCount, 0),
      longest: {
        length: streakLen,
        start: allDays[streakStartIdx].date,
        end: allDays[streakStartIdx + streakLen - 1].date
      },
      current: {
        length: 5,
        start: allDays[totalDays - 5].date,
        end: allDays[totalDays - 1].date
      }
    },
    calendar: { weeks }
  };
}

// Utilities
function esc(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function shortHash(text) {
  return crypto.createHash('sha1').update(text).digest('hex').slice(0, 7);
}

function hexToRgb(hex) {
  const clean = hex.replace('#', '');
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16)
  ];
}

function rgbToHex(r, g, b) {
  return (
    '#' +
    [r, g, b]
      .map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0'))
      .join('')
  );
}

function lerpColor(hexA, hexB, t) {
  const a = hexToRgb(hexA);
  const b = hexToRgb(hexB);
  return rgbToHex(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t);
}

function buildSevenShades(squares) {
  // Expand the 5 square colors into 7 smooth shades (0 = empty, 1..6 = increasing intensity)
  return [
    squares[0],
    lerpColor(squares[0], squares[1], 0.65),
    squares[1],
    squares[2],
    lerpColor(squares[2], squares[3], 0.55),
    squares[3],
    squares[4]
  ];
}

async function embedFonts(textContent) {
  const uniqueChars = [...new Set((textContent + ' 0123456789').split(''))].join('');
  const hasExtended = /[^\x00-\x7F]/.test(uniqueChars);
  const [subReg, subBold] = await Promise.all([
    subsetFont(fontRegularBuf, uniqueChars, { targetFormat: 'woff2' }),
    subsetFont(fontBoldBuf, uniqueChars, { targetFormat: 'woff2' })
  ]);
  let css = `
@font-face {
  font-family: 'JetBrains Mono';
  font-style: normal;
  font-weight: 400;
  src: url('data:font/woff2;base64,${subReg.toString('base64')}') format('woff2');
  unicode-range: U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD;
}
@font-face {
  font-family: 'JetBrains Mono';
  font-style: normal;
  font-weight: 700;
  src: url('data:font/woff2;base64,${subBold.toString('base64')}') format('woff2');
  unicode-range: U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD;
}`;
  if (hasExtended) {
    const [extReg, extBold] = await Promise.all([
      subsetFont(fontExtRegularBuf, uniqueChars, { targetFormat: 'woff2' }),
      subsetFont(fontExtBoldBuf, uniqueChars, { targetFormat: 'woff2' })
    ]);
    css += `
@font-face {
  font-family: 'JetBrains Mono';
  font-style: normal;
  font-weight: 400;
  src: url('data:font/woff2;base64,${extReg.toString('base64')}') format('woff2');
  unicode-range: U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C0, U+2113, U+2C60-2C7F, U+A720-A7FF;
}
@font-face {
  font-family: 'JetBrains Mono';
  font-style: normal;
  font-weight: 700;
  src: url('data:font/woff2;base64,${extBold.toString('base64')}') format('woff2');
  unicode-range: U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C0, U+2113, U+2C60-2C7F, U+A720-A7FF;
}`;
  }
  return css;
}

function wrapLines(text, maxChars, maxLines = 2) {
  const words = text.split(/\s+/);
  const lines = [];
  let cur = '';
  let truncated = false;
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    const next = cur ? `${cur} ${w}` : w;
    if (next.length <= maxChars) {
      cur = next;
    } else if (lines.length < maxLines - 1) {
      if (cur) lines.push(cur);
      cur = w;
    } else {
      truncated = true;
      break;
    }
  }
  if (cur) lines.push(cur);
  if (truncated && lines.length > 0) {
    const last = lines[lines.length - 1];
    lines[lines.length - 1] = last.slice(0, Math.max(1, maxChars - 1)).trimEnd() + '…';
  }
  return lines;
}

// 5x7 Pixel Font for Header Name
const PIXEL_FONT = {
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  B: ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
  C: ['01110', '10001', '10000', '10000', '10000', '10001', '01110'],
  D: ['11110', '10001', '10001', '10001', '10001', '10001', '11110'],
  E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
  F: ['11111', '10000', '10000', '11110', '10000', '10000', '10000'],
  G: ['01110', '10001', '10000', '10111', '10001', '10001', '01110'],
  H: ['10001', '10001', '10001', '11111', '10001', '10001', '10001'],
  I: ['01110', '00100', '00100', '00100', '00100', '00100', '01110'],
  J: ['00111', '00010', '00010', '00010', '10010', '10010', '01100'],
  K: ['10001', '10010', '10100', '11000', '10100', '10010', '10001'],
  L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
  M: ['10001', '11011', '10101', '10101', '10001', '10001', '10001'],
  N: ['10001', '11001', '10101', '10011', '10001', '10001', '10001'],
  O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
  P: ['11110', '10001', '10001', '11110', '10000', '10000', '10000'],
  Q: ['01110', '10001', '10001', '10001', '10101', '10010', '01101'],
  R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
  S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
  T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
  U: ['10001', '10001', '10001', '10001', '10001', '10001', '01110'],
  V: ['10001', '10001', '10001', '10001', '10001', '01010', '00100'],
  W: ['10001', '10001', '10001', '10101', '10101', '11011', '10001'],
  X: ['10001', '10001', '01010', '00100', '01010', '10001', '10001'],
  Y: ['10001', '10001', '01010', '00100', '00100', '00100', '00100'],
  Z: ['11111', '00001', '00010', '00100', '01000', '10000', '11111'],
  '-': ['00000', '00000', '00000', '11111', '00000', '00000', '00000'],
  ' ': ['00000', '00000', '00000', '00000', '00000', '00000', '00000']
};

// Simple Icons lookup with clean fallback line icons
const iconBySlug = new Map();
for (const val of Object.values(simpleIcons)) {
  if (val && typeof val === 'object' && val.slug && val.path) {
    iconBySlug.set(val.slug, val.path);
  }
}

const CUSTOM_LINE_ICONS = {
  sharp: `<path d="M12 2L3 7v10l9 5 9-5V7l-9-5z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M14.5 9.5a3.5 3.5 0 1 0 0 5M16.5 10.5v3M18.5 10.5v3M15.7 11.5h3.6M15.7 12.8h3.6" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>`,
  imgui: `<rect x="3" y="4" width="18" height="16" rx="2" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M3 9h18M8 14h8M8 17h5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>`,
  enet: `<circle cx="5" cy="12" r="2.5" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="19" cy="6" r="2.5" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="19" cy="18" r="2.5" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M7.3 11l9.4-4.2M7.3 13l9.4 4.2" fill="none" stroke="currentColor" stroke-width="1.8"/>`,
  reveng: `<rect x="7" y="7" width="10" height="10" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M9 3v4M15 3v4M9 17v4M15 17v4M3 9h4M3 15h4M17 9h4M17 15h4M10 12h4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>`,
  globe: `<circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="1.8"/><ellipse cx="12" cy="12" rx="4" ry="9" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M3.5 9h17M3.5 15h17" fill="none" stroke="currentColor" stroke-width="1.6"/>`
};

function renderIconMarkup(slug, color, size = 24) {
  const simplePath = iconBySlug.get(slug);
  if (simplePath) {
    return `<svg viewBox="0 0 24 24" width="${size}" height="${size}"><path d="${simplePath}" fill="${color}"/></svg>`;
  }
  const custom = CUSTOM_LINE_ICONS[slug] || CUSTOM_LINE_ICONS.reveng;
  return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" style="color:${color}">${custom}</svg>`;
}

// Read & quantize avatar into 40x40 grid (0..6 intensity)
async function readAvatarGrid() {
  const avatarFile = path.join(rootDir, config.avatar);
  const { data } = await sharp(avatarFile)
    .resize(40, 40, { fit: 'cover', position: 'attention' })
    .greyscale()
    .raw()
    .toBuffer({ resolveWithObject: true });

  // Detect background brightness from corners
  const corners = [data[0], data[39], data[39 * 40], data[39 * 40 + 39]];
  const bgLum = corners.reduce((a, b) => a + b, 0) / corners.length;
  const isLightBg = bgLum > 170;

  const grid = [];
  for (let y = 0; y < 40; y++) {
    const row = [];
    for (let x = 0; x < 40; x++) {
      const lum = data[y * 40 + x];
      if (isLightBg) {
        if (lum >= bgLum - 12) {
          row.push(0); // Plain background -> empty square
        } else {
          // Darker pixels -> higher intensity (1..6)
          const norm = Math.max(0, Math.min(1, (bgLum - lum) / Math.max(1, bgLum)));
          row.push(Math.max(1, Math.min(6, Math.round(norm * 6))));
        }
      } else {
        if (lum <= bgLum + 12) {
          row.push(0);
        } else {
          const norm = Math.max(0, Math.min(1, (lum - bgLum) / Math.max(1, 255 - bgLum)));
          row.push(Math.max(1, Math.min(6, Math.round(norm * 6))));
        }
      }
    }
    grid.push(row);
  }
  return grid;
}

const avatarGrid = await readAvatarGrid();

function sampleBadge(theme, x, y) {
  if (!isSampleData) return '';
  return `
  <g transform="translate(${x}, ${y})">
    <rect x="0" y="0" width="96" height="22" rx="6" fill="${theme.squares[0]}" stroke="${theme.border}" stroke-width="1"/>
    <text x="48" y="14.5" text-anchor="middle" font-size="10" font-weight="700" fill="${theme.secondary}">Sample data</text>
  </g>`;
}

function cardWrapper(width, height, theme, fontCss, extraCss, body) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img">
  <style>
    ${fontCss}
    svg { font-family: 'JetBrains Mono', monospace; }
    ${extraCss}
    @media (prefers-reduced-motion: reduce) {
      * { animation: none !important; transition: none !important; opacity: 1 !important; transform: none !important; stroke-dashoffset: 0 !important; }
      .sweep { opacity: 0 !important; }
    }
  </style>
  <rect x="1" y="1" width="${width - 2}" height="${height - 2}" rx="18" fill="${theme.card}" stroke="${theme.border}" stroke-width="2"/>
  ${body}
</svg>
`;
}

// ==========================================
// 1. HEADER CARD (1280 x 420)
// ==========================================
async function renderHeader(mode, theme) {
  const W = 1280;
  const H = 420;
  const shades = buildSevenShades(theme.squares);

  // Left: 40x40 portrait grid
  const cellSize = 7;
  const cellGap = 1.5;
  const step = cellSize + cellGap;
  const gridPx = 40 * step - cellGap;
  const portraitX = 46;
  const portraitY = Math.round((H - gridPx) / 2);

  const portraitRects = [];
  for (let y = 0; y < 40; y++) {
    for (let x = 0; x < 40; x++) {
      const level = avatarGrid[y][x];
      // Flip shades between light and dark so portrait contrast always reads clearly
      let fill;
      if (level === 0) {
        fill = shades[0];
      } else if (mode === 'dark') {
        fill = shades[Math.min(6, Math.max(2, level + 1))];
      } else {
        fill = shades[Math.min(6, Math.max(1, 7 - level))];
      }
      const rx = (portraitX + x * step).toFixed(1);
      const ry = (portraitY + y * step).toFixed(1);
      const delay = (((x + y) / 78) * 1.4).toFixed(2);
      const cls = level === 0 ? 'px-bg' : 'px-fg';
      portraitRects.push(
        `<rect class="${cls}" x="${rx}" y="${ry}" width="${cellSize}" height="${cellSize}" rx="1.6" fill="${fill}" style="animation-delay:${delay}s"/>`
      );
    }
  }

  // Right: 5x7 Pixel Font Name on contribution graph grid
  const name = config.headerName.toUpperCase().slice(0, 8);
  const cols = Math.max(39, name.length * 6 + 3);
  const rows = 11;
  const sq = 16;
  const gap = 4;
  const gStep = sq + gap;
  const nameGridW = cols * gStep - gap;
  const rightAreaX = portraitX + gridPx + 48;
  const rightAreaW = W - rightAreaX - 44;
  const gridX = Math.round(rightAreaX + (rightAreaW - nameGridW) / 2);
  const gridY = 64;

  // Build bitmap of name
  const nameMask = Array.from({ length: rows }, () => Array(cols).fill(false));
  const totalNameCols = name.length * 6 - 1;
  const colOffset = Math.floor((cols - totalNameCols) / 2);
  const rowOffset = 2;
  for (let ci = 0; ci < name.length; ci++) {
    const ch = PIXEL_FONT[name[ci]] || PIXEL_FONT[' '];
    for (let r = 0; r < 7; r++) {
      for (let c = 0; c < 5; c++) {
        if (ch[r][c] === '1') {
          const gx = colOffset + ci * 6 + c;
          const gy = rowOffset + r;
          if (gy >= 0 && gy < rows && gx >= 0 && gx < cols) {
            nameMask[gy][gx] = true;
          }
        }
      }
    }
  }

  let seed = 1337;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 0xffffffff;
  };

  const nameSquares = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const sx = gridX + c * gStep;
      const sy = gridY + r * gStep;
      const isLit = nameMask[r][c];
      const noiseLvl = rand() > 0.72 ? (rand() > 0.5 ? 2 : 1) : 0;
      const baseColor = theme.squares[noiseLvl];
      const litColor = mode === 'dark' ? theme.squares[4] : theme.squares[3];
      const delay = ((c / cols) * 1.6 + r * 0.03).toFixed(2);
      if (isLit) {
        nameSquares.push(
          `<rect x="${sx}" y="${sy}" width="${sq}" height="${sq}" rx="3.5" fill="${baseColor}"/>` +
            `<rect class="nm-lit" x="${sx}" y="${sy}" width="${sq}" height="${sq}" rx="3.5" fill="${litColor}" style="animation-delay:${delay}s"/>`
        );
      } else {
        nameSquares.push(
          `<rect class="nm-bg" x="${sx}" y="${sy}" width="${sq}" height="${sq}" rx="3.5" fill="${baseColor}" style="animation-delay:${delay}s"/>`
        );
      }
    }
  }

  const handleText = `@${config.username}`;
  const roleText = config.role;
  const locText = config.location;
  const allText = `${handleText} ${roleText} ${locText} profile // live`;
  const fontCss = await embedFonts(allText);

  const extraCss = `
    .px-fg { animation: pxBuild 12s ease-in-out infinite; }
    .px-bg { animation: pxDim 12s ease-in-out infinite; }
    .nm-lit { animation: nmSpell 12s ease-in-out infinite; }
    .nm-bg { animation: nmFade 12s ease-in-out infinite; }
    .sweep { animation: lightSweep 12s ease-in-out infinite; }
    .meta-line { animation: metaIn 12s ease-in-out infinite; }
    @keyframes pxBuild {
      0%, 4% { opacity: 0.12; }
      14%, 84% { opacity: 1; }
      93%, 100% { opacity: 0.12; }
    }
    @keyframes pxDim {
      0%, 4% { opacity: 0.35; }
      14%, 84% { opacity: 1; }
      93%, 100% { opacity: 0.35; }
    }
    @keyframes nmSpell {
      0%, 8% { opacity: 0; }
      18%, 85% { opacity: 1; }
      93%, 100% { opacity: 0; }
    }
    @keyframes nmFade {
      0%, 8% { opacity: 0.85; }
      18%, 85% { opacity: 0.32; }
      93%, 100% { opacity: 0.85; }
    }
    @keyframes lightSweep {
      0%, 26% { transform: translateX(-180px); opacity: 0; }
      32% { opacity: 0.55; }
      44% { transform: translateX(${nameGridW + 180}px); opacity: 0; }
      100% { transform: translateX(${nameGridW + 180}px); opacity: 0; }
    }
    @keyframes metaIn {
      0%, 10% { opacity: 0; transform: translateY(6px); }
      20%, 86% { opacity: 1; transform: translateY(0); }
      94%, 100% { opacity: 0; transform: translateY(6px); }
    }
  `;

  const body = `
    <defs>
      <clipPath id="name-clip">
        <rect x="${gridX}" y="${gridY}" width="${nameGridW}" height="${rows * gStep - gap}" rx="6"/>
      </clipPath>
      <linearGradient id="sweep-grad" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0%" stop-color="${theme.card}" stop-opacity="0"/>
        <stop offset="50%" stop-color="#FFFFFF" stop-opacity="${mode === 'dark' ? '0.45' : '0.65'}"/>
        <stop offset="100%" stop-color="${theme.card}" stop-opacity="0"/>
      </linearGradient>
    </defs>

    <!-- Portrait frame -->
    <rect x="${portraitX - 10}" y="${portraitY - 10}" width="${gridPx + 20}" height="${gridPx + 20}" rx="12" fill="${theme.card}" stroke="${theme.border}" stroke-width="1.5"/>
    ${portraitRects.join('')}

    <!-- Top label -->
    <text x="${gridX}" y="44" font-size="13" font-weight="700" fill="${theme.squares[3]}">${esc(handleText)}</text>
    <text x="${gridX + nameGridW}" y="44" text-anchor="end" font-size="12" fill="${theme.secondary}">profile // live</text>

    <!-- Pixel name contribution grid -->
    ${nameSquares.join('')}
    <g clip-path="url(#name-clip)">
      <rect class="sweep" x="${gridX}" y="${gridY}" width="120" height="${rows * gStep}" fill="url(#sweep-grad)" opacity="0"/>
    </g>

    <!-- Role & Location -->
    <g class="meta-line">
      <text x="${gridX}" y="${gridY + rows * gStep + 34}" font-size="18" font-weight="700" fill="${theme.text}">${esc(roleText)}</text>
      <rect x="${gridX}" y="${gridY + rows * gStep + 52}" width="10" height="10" rx="2.5" fill="${theme.squares[3]}"/>
      <text x="${gridX + 20}" y="${gridY + rows * gStep + 61}" font-size="14" fill="${theme.secondary}">${esc(locText)}</text>
    </g>
  `;

  return cardWrapper(W, H, theme, fontCss, extraCss, body);
}

// ==========================================
// 2. ABOUT CARD (git log --graph, 1280 x 350)
// ==========================================
async function renderAbout(mode, theme) {
  const W = 1280;
  const commits = config.about;
  const rowH = 52;
  const startY = 104;
  const H = startY + commits.length * rowH + 30;
  const lineX = 64;
  const totalLineLen = (commits.length - 1) * rowH;

  let textPool = 'about $ git log --graph --oneline (HEAD -> main) ';
  const rowsMarkup = [];

  commits.forEach((c, i) => {
    const hash = shortHash(c.message);
    const y = startY + i * rowH;
    const delay = (0.3 + i * 0.35).toFixed(2);
    const headBadge = c.head ? '(HEAD -> main)' : '';
    textPool += `${hash} ${c.message} ${c.date} ${headBadge} `;

    const msgX = c.head ? 314 : 186;
    rowsMarkup.push(`
      <g class="commit-row" style="animation-delay:${delay}s">
        <rect x="${lineX - 7}" y="${y - 11}" width="14" height="14" rx="3.5" fill="${c.head ? theme.squares[4] : theme.squares[3]}" stroke="${theme.card}" stroke-width="2.5"/>
        <text x="96" y="${y}" font-size="14" font-weight="700" fill="${theme.squares[3]}">${esc(hash)}</text>
        ${
          c.head
            ? `<rect x="174" y="${y - 16}" width="128" height="22" rx="5" fill="${theme.squares[0]}" stroke="${theme.squares[3]}" stroke-width="1"/>
               <text x="238" y="${y - 1}" text-anchor="middle" font-size="11.5" font-weight="700" fill="${theme.squares[mode === 'dark' ? 4 : 3]}">(HEAD -&gt; main)</text>`
            : ''
        }
        <text x="${msgX}" y="${y}" font-size="15" font-weight="${c.head ? '700' : '400'}" fill="${theme.text}">${esc(c.message)}</text>
        <text x="${W - 44}" y="${y}" text-anchor="end" font-size="13" fill="${theme.secondary}">${esc(c.date)}</text>
      </g>
    `);
  });

  const fontCss = await embedFonts(textPool);
  const extraCss = `
    .branch-line {
      stroke-dasharray: ${totalLineLen};
      stroke-dashoffset: 0;
      animation: drawBranch 12s ease-in-out infinite;
    }
    .commit-row {
      animation: commitIn 12s ease-out infinite;
    }
    @keyframes drawBranch {
      0%, 3% { stroke-dashoffset: ${totalLineLen}; }
      22%, 85% { stroke-dashoffset: 0; }
      93%, 100% { stroke-dashoffset: ${totalLineLen}; }
    }
    @keyframes commitIn {
      0%, 4% { opacity: 0; transform: translateX(-10px); }
      14%, 85% { opacity: 1; transform: translateX(0); }
      93%, 100% { opacity: 0; transform: translateX(-10px); }
    }
  `;

  const body = `
    <rect x="40" y="34" width="12" height="12" rx="3" fill="${theme.squares[3]}"/>
    <text x="62" y="45" font-size="15" font-weight="700" fill="${theme.text}">about</text>
    <text x="128" y="45" font-size="13" fill="${theme.secondary}">$ git log --graph --oneline</text>
    <line x1="40" y1="64" x2="${W - 40}" y2="64" stroke="${theme.border}" stroke-width="1"/>

    <line class="branch-line" x1="${lineX}" y1="${startY - 4}" x2="${lineX}" y2="${startY + totalLineLen - 4}" stroke="${theme.squares[2]}" stroke-width="3" stroke-linecap="round"/>
    ${rowsMarkup.join('')}
  `;

  return cardWrapper(W, H, theme, fontCss, extraCss, body);
}

// ==========================================
// 3. STACK CARD (8 tiles per row, 1280 x 350)
// ==========================================
async function renderStack(mode, theme) {
  const W = 1280;
  const cols = 8;
  const items = config.stack.slice(0, 16);
  const rows = Math.ceil(items.length / cols);
  const tileW = 136;
  const tileH = 112;
  const gapX = 16;
  const gapY = 16;
  const gridW = cols * tileW + (cols - 1) * gapX;
  const startX = Math.round((W - gridW) / 2);
  const startY = 82;
  const H = startY + rows * tileH + (rows - 1) * gapY + 34;

  let textPool = `stack ${items.length} tools `;
  const tiles = items.map((item, idx) => {
    textPool += item.name + ' ';
    const r = Math.floor(idx / cols);
    const c = idx % cols;
    const x = startX + c * (tileW + gapX);
    const y = startY + r * (tileH + gapY);
    const delay = (0.15 + idx * 0.1).toFixed(2);
    const iconColor = mode === 'dark' ? theme.squares[4] : theme.squares[3];
    const iconSvg = renderIconMarkup(item.icon, iconColor, 32);

    return `
      <g class="tile" style="animation-delay:${delay}s; transform-origin: ${x + tileW / 2}px ${y + tileH / 2}px;">
        <rect x="${x}" y="${y}" width="${tileW}" height="${tileH}" rx="12" fill="${theme.squares[0]}" stroke="${theme.border}" stroke-width="1.5"/>
        <rect x="${x + 10}" y="${y + 10}" width="8" height="8" rx="2" fill="${theme.squares[2]}"/>
        <g transform="translate(${x + tileW / 2 - 16}, ${y + 26})">${iconSvg}</g>
        <text x="${x + tileW / 2}" y="${y + 88}" text-anchor="middle" font-size="13" font-weight="700" fill="${theme.text}">${esc(item.name)}</text>
      </g>
    `;
  });

  const fontCss = await embedFonts(textPool);
  const extraCss = `
    .tile { animation: tileFlip 12s ease-out infinite; }
    @keyframes tileFlip {
      0%, 3% { opacity: 0; transform: scaleY(0.15); }
      12%, 85% { opacity: 1; transform: scaleY(1); }
      93%, 100% { opacity: 0; transform: scaleY(0.15); }
    }
  `;

  const body = `
    <rect x="40" y="34" width="12" height="12" rx="3" fill="${theme.squares[3]}"/>
    <text x="62" y="45" font-size="15" font-weight="700" fill="${theme.text}">stack</text>
    <text x="${W - 40}" y="45" text-anchor="end" font-size="13" fill="${theme.secondary}">${items.length} tools</text>
    <line x1="40" y1="62" x2="${W - 40}" y2="62" stroke="${theme.border}" stroke-width="1"/>
    ${tiles.join('')}
  `;

  return cardWrapper(W, H, theme, fontCss, extraCss, body);
}

// ==========================================
// 4. STATS CARD (half-width, 630 x 380)
// ==========================================
async function renderStats(mode, theme) {
  const W = 630;
  const H = 380;
  const s = githubData.stats;
  const metrics = [
    { label: 'Commits', value: s.commits },
    { label: 'PRs', value: s.prs },
    { label: 'Issues', value: s.issues },
    { label: 'Stars', value: s.stars },
    { label: 'Repos', value: s.repos }
  ];

  // Log scale so small numbers still show clearly
  const maxLog = Math.max(...metrics.map((m) => Math.log10(m.value + 1)), 1);
  const maxBlocks = 10;
  const blockW = 54;
  const blockH = 16;
  const blockGap = 5;
  const colSpacing = 112;
  const startX = 64;
  const baseY = 312;

  let textPool = 'stats log scale Sample data ';
  const towers = [];

  metrics.forEach((m, ci) => {
    textPool += `${m.label} ${m.value} `;
    const count = m.value === 0 ? 1 : Math.max(1, Math.min(maxBlocks, Math.round((Math.log10(m.value + 1) / maxLog) * maxBlocks)));
    const cx = startX + ci * colSpacing;

    // Ghost background slots
    for (let b = 0; b < maxBlocks; b++) {
      const by = baseY - (b + 1) * (blockH + blockGap);
      towers.push(`<rect x="${cx}" y="${by}" width="${blockW}" height="${blockH}" rx="4" fill="${theme.squares[0]}" opacity="0.45"/>`);
    }

    // Active stacked blocks dropping in
    for (let b = 0; b < count; b++) {
      const by = baseY - (b + 1) * (blockH + blockGap);
      const shadeIdx = Math.min(4, 1 + Math.floor((b / Math.max(1, maxBlocks - 1)) * 3.5));
      const delay = (0.2 + ci * 0.16 + b * 0.09).toFixed(2);
      towers.push(
        `<rect class="drop-blk" x="${cx}" y="${by}" width="${blockW}" height="${blockH}" rx="4" fill="${theme.squares[shadeIdx]}" style="animation-delay:${delay}s"/>`
      );
    }

    const numY = baseY - count * (blockH + blockGap) - 10;
    const numDelay = (0.3 + ci * 0.16 + count * 0.09).toFixed(2);
    towers.push(`
      <text class="drop-num" x="${cx + blockW / 2}" y="${numY}" text-anchor="middle" font-size="16" font-weight="700" fill="${theme.text}" style="animation-delay:${numDelay}s">${esc(m.value)}</text>
      <text x="${cx + blockW / 2}" y="${baseY + 26}" text-anchor="middle" font-size="13" fill="${theme.secondary}">${esc(m.label)}</text>
    `);
  });

  const fontCss = await embedFonts(textPool);
  const extraCss = `
    .drop-blk { animation: dropIn 12s cubic-bezier(0.22, 1, 0.36, 1) infinite; }
    .drop-num { animation: numPop 12s ease-out infinite; }
    @keyframes dropIn {
      0%, 3% { opacity: 0; transform: translateY(-28px); }
      13%, 85% { opacity: 1; transform: translateY(0); }
      93%, 100% { opacity: 0; transform: translateY(-28px); }
    }
    @keyframes numPop {
      0%, 6% { opacity: 0; }
      16%, 85% { opacity: 1; }
      93%, 100% { opacity: 0; }
    }
  `;

  const body = `
    <rect x="32" y="30" width="12" height="12" rx="3" fill="${theme.squares[3]}"/>
    <text x="54" y="41" font-size="15" font-weight="700" fill="${theme.text}">stats</text>
    <text x="${isSampleData ? W - 142 : W - 32}" y="41" text-anchor="end" font-size="12" fill="${theme.secondary}">log scale</text>
    ${sampleBadge(theme, W - 128, 25)}
    <line x1="32" y1="58" x2="${W - 32}" y2="58" stroke="${theme.border}" stroke-width="1"/>
    ${towers.join('')}
  `;

  return cardWrapper(W, H, theme, fontCss, extraCss, body);
}

// ==========================================
// 5. LANGUAGES CARD (10x10 grid = 100%, 630 x 380)
// ==========================================
async function renderLanguages(mode, theme) {
  const W = 630;
  const H = 380;

  // Group top 5 languages + Other into exact 100 squares
  const rawLangs = githubData.languages.length ? githubData.languages : [{ name: 'No data', size: 1 }];
  const top = rawLangs.slice(0, 5);
  const restSize = rawLangs.slice(5).reduce((sum, l) => sum + l.size, 0);
  if (restSize > 0) top.push({ name: 'Other', size: restSize });

  const totalSize = top.reduce((s, l) => s + l.size, 0) || 1;
  const counts = top.map((l) => Math.floor((l.size / totalSize) * 100));
  let remainder = 100 - counts.reduce((a, b) => a + b, 0);
  for (let i = 0; i < counts.length && remainder > 0; i++) {
    counts[i] += 1;
    remainder -= 1;
  }

  // Palette for up to 6 language buckets (rich red/accent ramp + neutral for Other)
  const bucketColors =
    mode === 'dark'
      ? ['#FF5A5E', '#E1141A', '#B51B22', '#F08A80', '#7D171C', '#4A2C2E']
      : ['#E1141A', '#9A0B10', '#F08A80', '#C94B4F', '#F7C6BF', '#A98F8B'];

  const flatSquares = [];
  top.forEach((l, li) => {
    for (let k = 0; k < counts[li]; k++) {
      flatSquares.push(bucketColors[li % bucketColors.length]);
    }
  });

  const sq = 22;
  const gap = 5;
  const gridX = 36;
  const gridY = 82;
  const squaresMarkup = [];
  for (let i = 0; i < 100; i++) {
    const r = Math.floor(i / 10);
    const c = i % 10;
    const x = gridX + c * (sq + gap);
    const y = gridY + r * (sq + gap);
    const delay = (0.15 + i * 0.022).toFixed(2);
    squaresMarkup.push(
      `<rect x="${x}" y="${y}" width="${sq}" height="${sq}" rx="4.5" fill="${theme.squares[0]}"/>` +
        `<rect class="lang-sq" x="${x}" y="${y}" width="${sq}" height="${sq}" rx="4.5" fill="${flatSquares[i]}" style="animation-delay:${delay}s"/>`
    );
  }

  let textPool = 'languages 1 sq = 1% Sample data ';
  const legendX = 340;
  const legendStartY = 106;
  const legendMarkup = top.map((l, li) => {
    const pct = `${counts[li]}%`;
    textPool += `${l.name} ${pct} `;
    const y = legendStartY + li * 42;
    const delay = (0.35 + li * 0.18).toFixed(2);
    return `
      <g class="legend-row" style="animation-delay:${delay}s">
        <rect x="${legendX}" y="${y - 12}" width="14" height="14" rx="3.5" fill="${bucketColors[li % bucketColors.length]}"/>
        <text x="${legendX + 24}" y="${y}" font-size="14" font-weight="700" fill="${theme.text}">${esc(l.name)}</text>
        <text x="${W - 36}" y="${y}" text-anchor="end" font-size="14" fill="${theme.secondary}">${esc(pct)}</text>
      </g>
    `;
  });

  const fontCss = await embedFonts(textPool);
  const extraCss = `
    .lang-sq { animation: sqPop 12s ease-out infinite; }
    .legend-row { animation: legIn 12s ease-out infinite; }
    @keyframes sqPop {
      0%, 2% { opacity: 0; }
      10%, 85% { opacity: 1; }
      93%, 100% { opacity: 0; }
    }
    @keyframes legIn {
      0%, 5% { opacity: 0; transform: translateX(8px); }
      15%, 85% { opacity: 1; transform: translateX(0); }
      93%, 100% { opacity: 0; transform: translateX(8px); }
    }
  `;

  const body = `
    <rect x="32" y="30" width="12" height="12" rx="3" fill="${theme.squares[3]}"/>
    <text x="54" y="41" font-size="15" font-weight="700" fill="${theme.text}">languages</text>
    <text x="${isSampleData ? W - 142 : W - 32}" y="41" text-anchor="end" font-size="12" fill="${theme.secondary}">1 sq = 1%</text>
    ${sampleBadge(theme, W - 128, 25)}
    <line x1="32" y1="58" x2="${W - 32}" y2="58" stroke="${theme.border}" stroke-width="1"/>
    ${squaresMarkup.join('')}
    ${legendMarkup.join('')}
  `;

  return cardWrapper(W, H, theme, fontCss, extraCss, body);
}

// ==========================================
// 6. STREAK CARD (1280 x 300)
// ==========================================
async function renderStreak(mode, theme) {
  const W = 1280;
  const H = 300;
  const weeks = githubData.calendar.weeks.slice(-52);
  const st = githubData.streak;

  const sq = 13;
  const gap = 3.5;
  const step = sq + gap;
  const gridX = 40;
  const gridY = 98;

  const longestStart = st.longest.start;
  const longestEnd = st.longest.end;

  let streakOrder = 0;
  const calRects = [];
  weeks.forEach((week, wi) => {
    week.contributionDays.forEach((day, di) => {
      const x = (gridX + wi * step).toFixed(1);
      const y = (gridY + di * step).toFixed(1);
      const c = day.contributionCount;
      let lvl = 0;
      if (c >= 10) lvl = 4;
      else if (c >= 5) lvl = 3;
      else if (c >= 2) lvl = 2;
      else if (c >= 1) lvl = 1;

      const inLongest =
        longestStart && longestEnd && day.date >= longestStart && day.date <= longestEnd && c > 0;
      const baseDelay = ((wi / 52) * 1.1).toFixed(2);

      if (inLongest) {
        const sDelay = (1.35 + streakOrder * 0.08).toFixed(2);
        streakOrder += 1;
        const glowColor = mode === 'dark' ? theme.squares[4] : theme.squares[3];
        calRects.push(
          `<rect class="cal-sq" x="${x}" y="${y}" width="${sq}" height="${sq}" rx="3" fill="${theme.squares[Math.max(1, lvl - 1)]}" style="animation-delay:${baseDelay}s"/>` +
            `<rect class="streak-hi" x="${x}" y="${y}" width="${sq}" height="${sq}" rx="3" fill="${glowColor}" style="animation-delay:${sDelay}s"/>`
        );
      } else {
        calRects.push(
          `<rect class="cal-sq" x="${x}" y="${y}" width="${sq}" height="${sq}" rx="3" fill="${theme.squares[lvl]}" style="animation-delay:${baseDelay}s"/>`
        );
      }
    });
  });

  const fmtRange = (a, b) => (a && b ? `${a} → ${b}` : '—');
  const rightX = 948;
  const totalStr = `${st.totalContributions}`;
  const curStr = `${st.current.length}d`;
  const longStr = `${st.longest.length}d`;
  const curRange = fmtRange(st.current.start, st.current.end);
  const longRange = fmtRange(st.longest.start, st.longest.end);

  const textPool = `streak contributions last 52 weeks Total Current Longest ${totalStr} ${curStr} ${longStr} ${curRange} ${longRange} Sample data`;
  const fontCss = await embedFonts(textPool);

  const extraCss = `
    .cal-sq { animation: calIn 13s ease-out infinite; }
    .streak-hi { animation: streakLit 13s ease-out infinite; }
    .st-stat { animation: stFade 13s ease-out infinite; }
    @keyframes calIn {
      0%, 2% { opacity: 0; }
      10%, 86% { opacity: 1; }
      94%, 100% { opacity: 0; }
    }
    @keyframes streakLit {
      0%, 10% { opacity: 0; }
      18%, 86% { opacity: 1; }
      94%, 100% { opacity: 0; }
    }
    @keyframes stFade {
      0%, 8% { opacity: 0; transform: translateY(6px); }
      18%, 86% { opacity: 1; transform: translateY(0); }
      94%, 100% { opacity: 0; transform: translateY(6px); }
    }
  `;

  const body = `
    <rect x="40" y="32" width="12" height="12" rx="3" fill="${theme.squares[3]}"/>
    <text x="62" y="43" font-size="15" font-weight="700" fill="${theme.text}">streak</text>
    <text x="${isSampleData ? W - 150 : W - 40}" y="43" text-anchor="end" font-size="12" fill="${theme.secondary}">last 52 weeks</text>
    ${sampleBadge(theme, W - 136, 27)}
    <line x1="40" y1="62" x2="${W - 40}" y2="62" stroke="${theme.border}" stroke-width="1"/>

    ${calRects.join('')}

    <!-- Right metrics column -->
    <line x1="${rightX - 24}" y1="84" x2="${rightX - 24}" y2="${H - 34}" stroke="${theme.border}" stroke-width="1"/>

    <g class="st-stat" style="animation-delay:0.5s">
      <text x="${rightX}" y="102" font-size="12" fill="${theme.secondary}">Total contributions</text>
      <text x="${rightX}" y="128" font-size="24" font-weight="700" fill="${theme.text}">${esc(totalStr)}</text>
    </g>

    <g class="st-stat" style="animation-delay:0.85s">
      <text x="${rightX}" y="168" font-size="12" fill="${theme.secondary}">Current streak</text>
      <text x="${rightX}" y="192" font-size="20" font-weight="700" fill="${theme.squares[3]}">${esc(curStr)}</text>
      <text x="${rightX + 64}" y="190" font-size="11" fill="${theme.secondary}">${esc(curRange)}</text>
    </g>

    <g class="st-stat" style="animation-delay:1.2s">
      <text x="${rightX}" y="232" font-size="12" fill="${theme.secondary}">Longest streak</text>
      <text x="${rightX}" y="256" font-size="20" font-weight="700" fill="${theme.squares[4]}">${esc(longStr)}</text>
      <text x="${rightX + 64}" y="254" font-size="11" fill="${theme.secondary}">${esc(longRange)}</text>
    </g>
  `;

  return cardWrapper(W, H, theme, fontCss, extraCss, body);
}

// ==========================================
// 7. PROJECTS HEADER (1280 x 80) + 4 CARDS (630 x 210)
// ==========================================
async function renderProjectsHeader(mode, theme) {
  const W = 1280;
  const H = 80;
  const textPool = 'projects featured repositories click any card';
  const fontCss = await embedFonts(textPool);

  const dots = Array.from({ length: 12 }, (_, i) => {
    const shade = theme.squares[1 + (i % 4)];
    const delay = (i * 0.08).toFixed(2);
    return `<rect class="ph-sq" x="${W - 40 - (12 - i) * 16}" y="34" width="12" height="12" rx="3" fill="${shade}" style="animation-delay:${delay}s"/>`;
  }).join('');

  const extraCss = `
    .ph-sq { animation: phPop 11s ease-in-out infinite; }
    @keyframes phPop {
      0%, 4% { opacity: 0.15; }
      14%, 86% { opacity: 1; }
      94%, 100% { opacity: 0.15; }
    }
  `;

  const body = `
    <rect x="40" y="34" width="12" height="12" rx="3" fill="${theme.squares[3]}"/>
    <text x="62" y="45" font-size="16" font-weight="700" fill="${theme.text}">projects</text>
    <text x="164" y="45" font-size="13" fill="${theme.secondary}">featured repositories</text>
    ${dots}
  `;

  return cardWrapper(W, H, theme, fontCss, extraCss, body);
}

async function renderProjectCard(project, idx, mode, theme) {
  const W = 630;
  const H = 210;
  const descLines = wrapLines(project.description, 52, 2);
  const textPool = `${project.name} ${descLines.join(' ')} ${project.language} ${project.tags.join(' ')} ->`;
  const fontCss = await embedFonts(textPool);

  // Decorative 8-square top-right bar
  const bar = Array.from({ length: 8 }, (_, i) => {
    const delay = (idx * 0.15 + i * 0.07).toFixed(2);
    const col = theme.squares[i < 5 ? 1 + (i % 4) : 0];
    return `<rect class="pr-sq" x="${W - 34 - (8 - i) * 15}" y="30" width="11" height="11" rx="2.5" fill="${col}" style="animation-delay:${delay}s"/>`;
  }).join('');

  // Tag pills
  let tagX = 34;
  const tagsMarkup = project.tags.slice(0, 3).map((tag) => {
    const pw = Math.max(66, tag.length * 8.2 + 22);
    const out = `
      <rect x="${tagX}" y="152" width="${pw}" height="26" rx="6" fill="${theme.squares[0]}" stroke="${theme.border}" stroke-width="1"/>
      <text x="${tagX + pw / 2}" y="169" text-anchor="middle" font-size="11.5" font-weight="700" fill="${theme.secondary}">${esc(tag)}</text>
    `;
    tagX += pw + 10;
    return out;
  });

  const extraCss = `
    .pr-sq { animation: prSq 11s ease-out infinite; }
    .pr-body { animation: prIn 11s ease-out infinite; }
    @keyframes prSq {
      0%, 4% { opacity: 0.15; }
      14%, 86% { opacity: 1; }
      94%, 100% { opacity: 0.15; }
    }
    @keyframes prIn {
      0%, 4% { opacity: 0; transform: translateY(6px); }
      14%, 86% { opacity: 1; transform: translateY(0); }
      94%, 100% { opacity: 0; transform: translateY(6px); }
    }
  `;

  const body = `
    ${bar}
    <g class="pr-body" style="animation-delay:${(idx * 0.18).toFixed(2)}s">
      <rect x="34" y="30" width="12" height="12" rx="3" fill="${theme.squares[3]}"/>
      <text x="56" y="42" font-size="19" font-weight="700" fill="${theme.text}">${esc(project.name)}</text>
      ${descLines
        .map(
          (line, li) =>
            `<text x="34" y="${80 + li * 24}" font-size="14" fill="${theme.secondary}">${esc(line)}</text>`
        )
        .join('')}
      ${tagsMarkup.join('')}
      <circle cx="${W - 110}" cy="165" r="5" fill="${project.languageColor || theme.squares[3]}"/>
      <text x="${W - 98}" y="169" font-size="13" font-weight="700" fill="${theme.text}">${esc(project.language)}</text>
    </g>
  `;

  return cardWrapper(W, H, theme, fontCss, extraCss, body);
}

// ==========================================
// 8. LINK BUTTONS (4 cards, 300 x 106)
// ==========================================
async function renderLinkCard(link, idx, mode, theme) {
  const W = 300;
  const H = 106;
  const textPool = `${link.label} ${link.handle}`;
  const fontCss = await embedFonts(textPool);
  const iconColor = mode === 'dark' ? theme.squares[4] : theme.squares[3];
  const iconSvg = renderIconMarkup(link.icon, iconColor, 28);

  const squares = Array.from({ length: 4 }, (_, i) => {
    const delay = (idx * 0.2 + i * 0.1).toFixed(2);
    return `<rect class="lk-sq" x="${W - 24 - (4 - i) * 12}" y="20" width="8" height="8" rx="2" fill="${theme.squares[i + 1]}" style="animation-delay:${delay}s"/>`;
  }).join('');

  const extraCss = `
    .lk-sq { animation: lkPop 11s ease-out infinite; }
    .lk-in { animation: lkFade 11s ease-out infinite; }
    @keyframes lkPop {
      0%, 4% { opacity: 0.15; }
      14%, 86% { opacity: 1; }
      94%, 100% { opacity: 0.15; }
    }
    @keyframes lkFade {
      0%, 4% { opacity: 0; transform: translateY(4px); }
      14%, 86% { opacity: 1; transform: translateY(0); }
      94%, 100% { opacity: 0; transform: translateY(4px); }
    }
  `;

  const body = `
    ${squares}
    <g class="lk-in" style="animation-delay:${(idx * 0.15).toFixed(2)}s">
      <rect x="22" y="25" width="56" height="56" rx="12" fill="${theme.squares[0]}" stroke="${theme.border}" stroke-width="1.5"/>
      <g transform="translate(36, 39)">${iconSvg}</g>
      <text x="94" y="48" font-size="16" font-weight="700" fill="${theme.text}">${esc(link.label)}</text>
      <text x="94" y="72" font-size="13" fill="${theme.secondary}">${esc(link.handle)}</text>
    </g>
  `;

  return cardWrapper(W, H, theme, fontCss, extraCss, body);
}

// ==========================================
// 9. FOOTER CARD (1280 x 124)
// ==========================================
async function renderFooter(mode, theme) {
  const W = 1280;
  const H = 124;
  const textPool = '$ git push origin main Everything up-to-date';
  const fontCss = await embedFonts(textPool);

  const count = 34;
  const sq = 16;
  const gap = 5;
  const barX = 330;
  const barY = 54;

  const barRects = Array.from({ length: count }, (_, i) => {
    const x = barX + i * (sq + gap);
    const shade = theme.squares[1 + Math.min(3, Math.floor((i / count) * 4))];
    const delay = (0.3 + i * 0.055).toFixed(2);
    return (
      `<rect x="${x}" y="${barY}" width="${sq}" height="${sq}" rx="3.5" fill="${theme.squares[0]}"/>` +
      `<rect class="ft-sq" x="${x}" y="${barY}" width="${sq}" height="${sq}" rx="3.5" fill="${shade}" style="animation-delay:${delay}s"/>`
    );
  }).join('');

  const extraCss = `
    .ft-sq { animation: ftFill 11s ease-out infinite; }
    .ft-done { animation: ftDone 11s ease-out infinite; }
    @keyframes ftFill {
      0%, 3% { opacity: 0; }
      12%, 86% { opacity: 1; }
      94%, 100% { opacity: 0; }
    }
    @keyframes ftDone {
      0%, 24% { opacity: 0; }
      32%, 86% { opacity: 1; }
      94%, 100% { opacity: 0; }
    }
  `;

  const body = `
    <text x="42" y="67" font-size="16" font-weight="700" fill="${theme.squares[3]}">$</text>
    <text x="64" y="67" font-size="16" font-weight="700" fill="${theme.text}">git push origin main</text>
    ${barRects}
    <text class="ft-done" x="${W - 42}" y="67" text-anchor="end" font-size="14" font-weight="700" fill="${theme.squares[mode === 'dark' ? 4 : 3]}">Everything up-to-date</text>
  `;

  return cardWrapper(W, H, theme, fontCss, extraCss, body);
}

// ==========================================
// 10. MEM PROJECT SHOWCASE CARD (1280 x 300)
// ==========================================
async function renderMemProject(mode, theme) {
  const W = 1280;
  const H = 300;
  const mem = config.memProject;
  const totalSquares = 40;
  const filledSquares = Math.round((mem.progress / 100) * totalSquares);
  const sq = 18;
  const gap = 5;
  const barX = 40;
  const barY = 122;

  const barRects = Array.from({ length: totalSquares }, (_, i) => {
    const x = barX + i * (sq + gap);
    if (i < filledSquares) {
      const shadeIdx = 1 + Math.min(3, Math.floor((i / Math.max(1, filledSquares - 1)) * 3.5));
      const delay = (0.2 + i * 0.06).toFixed(2);
      return (
        `<rect x="${x}" y="${barY}" width="${sq}" height="${sq}" rx="4" fill="${theme.squares[0]}"/>` +
        `<rect class="mem-sq" x="${x}" y="${barY}" width="${sq}" height="${sq}" rx="4" fill="${theme.squares[shadeIdx]}" style="animation-delay:${delay}s"/>`
      );
    }
    return `<rect x="${x}" y="${barY}" width="${sq}" height="${sq}" rx="4" fill="${theme.squares[0]}" opacity="0.55"/>`;
  }).join('');

  let textPool = `featured project ${mem.title} ${mem.statusLabel} ${mem.description} [OK] `;
  const modW = 382;
  const modH = 92;
  const modGap = 27;
  const modY = 172;
  const modulesMarkup = mem.modules.map((m, idx) => {
    textPool += `${m.name} ${m.detail} ${m.status} `;
    const x = 40 + idx * (modW + modGap);
    const delay = (0.85 + idx * 0.25).toFixed(2);
    return `
      <g class="mem-mod" style="animation-delay:${delay}s">
        <rect x="${x}" y="${modY}" width="${modW}" height="${modH}" rx="12" fill="${theme.squares[0]}" stroke="${theme.border}" stroke-width="1.5"/>
        <rect x="${x + 18}" y="${modY + 22}" width="10" height="10" rx="2.5" fill="${theme.squares[4]}"/>
        <text x="${x + 38}" y="${modY + 32}" font-size="15" font-weight="700" fill="${theme.text}">${esc(m.name)}</text>
        <text x="${x + 38}" y="${modY + 60}" font-size="12.5" fill="${theme.secondary}">${esc(m.detail)}</text>
        <rect x="${x + modW - 68}" y="${modY + 18}" width="50" height="24" rx="6" fill="${theme.card}" stroke="${theme.squares[3]}" stroke-width="1.2"/>
        <text x="${x + modW - 43}" y="${modY + 34}" text-anchor="middle" font-size="11.5" font-weight="700" fill="${theme.squares[mode === 'dark' ? 4 : 3]}">[${esc(m.status)}]</text>
      </g>
    `;
  });

  const fontCss = await embedFonts(textPool);
  const extraCss = `
    .mem-sq { animation: memFill 12s ease-out infinite; }
    .mem-mod { animation: memCard 12s ease-out infinite; }
    @keyframes memFill {
      0%, 3% { opacity: 0; }
      12%, 86% { opacity: 1; }
      94%, 100% { opacity: 0; }
    }
    @keyframes memCard {
      0%, 8% { opacity: 0; transform: translateY(8px); }
      18%, 86% { opacity: 1; transform: translateY(0); }
      94%, 100% { opacity: 0; transform: translateY(8px); }
    }
  `;

  const body = `
    <rect x="40" y="32" width="12" height="12" rx="3" fill="${theme.squares[3]}"/>
    <text x="62" y="43" font-size="16" font-weight="700" fill="${theme.text}">${esc(mem.title)}</text>
    <rect x="${W - 196}" y="24" width="156" height="26" rx="7" fill="${theme.squares[0]}" stroke="${theme.squares[3]}" stroke-width="1.2"/>
    <text x="${W - 118}" y="41" text-anchor="middle" font-size="12" font-weight="700" fill="${theme.squares[mode === 'dark' ? 4 : 3]}">${esc(mem.statusLabel)}</text>
    <line x1="40" y1="62" x2="${W - 40}" y2="62" stroke="${theme.border}" stroke-width="1"/>

    <text x="40" y="96" font-size="14" fill="${theme.secondary}">${esc(mem.description)}</text>
    ${barRects}
    <text x="${W - 40}" y="${barY + 14}" text-anchor="end" font-size="15" font-weight="700" fill="${theme.squares[mode === 'dark' ? 4 : 3]}">${mem.progress}%</text>

    ${modulesMarkup.join('')}
  `;

  return cardWrapper(W, H, theme, fontCss, extraCss, body);
}

// ==========================================
// 11. EXPERTISE & GAME SYSTEMS MATRIX (1280 x 470)
// ==========================================
async function renderExpertise(mode, theme) {
  const W = 1280;
  const rows = config.expertise;
  const rowH = 60;
  const startY = 104;
  const H = startY + rows.length * rowH + 26;

  let textPool = 'uzmanlık & geliştirme alanları multiplayer mods · private servers ';
  const rowsMarkup = rows.map((item, idx) => {
    textPool += `${item.category} ${item.name} ${item.detail} ${item.badge} `;
    const y = startY + idx * rowH;
    const rowDelay = (0.2 + idx * 0.22).toFixed(2);

    // Right side 10-square animated indicator (progress bar or packet pulse)
    const sqCount = 10;
    const sqW = 11;
    const sqGap = 4;
    const barX = W - 266;
    const barY = y - 10;
    const sqMarkup = Array.from({ length: sqCount }, (_, si) => {
      const sx = barX + si * (sqW + sqGap);
      if (typeof item.progress === 'number') {
        const lit = Math.max(1, Math.round((item.progress / 100) * sqCount));
        if (si < lit) {
          const d = (0.45 + idx * 0.18 + si * 0.06).toFixed(2);
          const shade = theme.squares[1 + Math.min(3, Math.floor((si / Math.max(1, lit - 1)) * 3.2))];
          return (
            `<rect x="${sx}" y="${barY}" width="${sqW}" height="${sqW}" rx="2.5" fill="${theme.squares[0]}"/>` +
            `<rect class="exp-sq" x="${sx}" y="${barY}" width="${sqW}" height="${sqW}" rx="2.5" fill="${shade}" style="animation-delay:${d}s"/>`
          );
        }
        return `<rect x="${sx}" y="${barY}" width="${sqW}" height="${sqW}" rx="2.5" fill="${theme.squares[0]}" opacity="0.5"/>`;
      } else {
        // Packet-pulse wave for Private Server Emulators
        const d = (0.3 + idx * 0.15 + si * 0.12).toFixed(2);
        const shade = theme.squares[si % 2 === 0 ? 3 : 2];
        return (
          `<rect x="${sx}" y="${barY}" width="${sqW}" height="${sqW}" rx="2.5" fill="${theme.squares[0]}"/>` +
          `<rect class="exp-pkt" x="${sx}" y="${barY}" width="${sqW}" height="${sqW}" rx="2.5" fill="${shade}" style="animation-delay:${d}s"/>`
        );
      }
    }).join('');

    return `
      <g class="exp-row" style="animation-delay:${rowDelay}s">
        ${idx > 0 ? `<line x1="40" y1="${y - 30}" x2="${W - 40}" y2="${y - 30}" stroke="${theme.border}" stroke-width="1" opacity="0.65"/>` : ''}
        <rect x="40" y="${y - 16}" width="146" height="24" rx="6" fill="${theme.squares[0]}" stroke="${theme.border}" stroke-width="1"/>
        <text x="113" y="${y}" text-anchor="middle" font-size="11.5" font-weight="700" fill="${theme.squares[mode === 'dark' ? 4 : 3]}">${esc(item.category)}</text>
        <text x="206" y="${y}" font-size="15" font-weight="700" fill="${theme.text}">${esc(item.name)}</text>
        <text x="452" y="${y}" font-size="13" fill="${theme.secondary}">${esc(item.detail)}</text>
        ${sqMarkup}
        <text x="${W - 40}" y="${y}" text-anchor="end" font-size="12" font-weight="700" fill="${theme.text}">${esc(item.badge)}</text>
      </g>
    `;
  });

  const fontCss = await embedFonts(textPool);
  const extraCss = `
    .exp-row { animation: expIn 13s ease-out infinite; }
    .exp-sq { animation: expSq 13s ease-out infinite; }
    .exp-pkt { animation: expPulse 3.2s ease-in-out infinite; }
    @keyframes expIn {
      0%, 3% { opacity: 0; transform: translateX(-8px); }
      12%, 86% { opacity: 1; transform: translateX(0); }
      94%, 100% { opacity: 0; transform: translateX(-8px); }
    }
    @keyframes expSq {
      0%, 4% { opacity: 0; }
      14%, 86% { opacity: 1; }
      94%, 100% { opacity: 0; }
    }
    @keyframes expPulse {
      0%, 100% { opacity: 0.25; }
      45% { opacity: 1; }
    }
  `;

  const body = `
    <rect x="40" y="32" width="12" height="12" rx="3" fill="${theme.squares[3]}"/>
    <text x="62" y="43" font-size="15" font-weight="700" fill="${theme.text}">uzmanlık &amp; geliştirme alanları</text>
    <text x="${W - 40}" y="43" text-anchor="end" font-size="12.5" fill="${theme.secondary}">multiplayer mods · private servers</text>
    <line x1="40" y1="62" x2="${W - 40}" y2="62" stroke="${theme.border}" stroke-width="1"/>
    ${rowsMarkup.join('')}
  `;

  return cardWrapper(W, H, theme, fontCss, extraCss, body);
}

// ==========================================
// 12. ARCHIVE REPOS HEADER (1280 x 80) + 6 CARDS (630 x 154)
// ==========================================
async function renderReposHeader(mode, theme) {
  const W = 1280;
  const H = 80;
  const textPool = 'repolar open.mp, sa-mp & modding archive';
  const fontCss = await embedFonts(textPool);

  const dots = Array.from({ length: 12 }, (_, i) => {
    const shade = theme.squares[1 + (i % 4)];
    const delay = (i * 0.08).toFixed(2);
    return `<rect class="rh-sq" x="${W - 40 - (12 - i) * 16}" y="34" width="12" height="12" rx="3" fill="${shade}" style="animation-delay:${delay}s"/>`;
  }).join('');

  const extraCss = `
    .rh-sq { animation: rhPop 11s ease-in-out infinite; }
    @keyframes rhPop {
      0%, 4% { opacity: 0.15; }
      14%, 86% { opacity: 1; }
      94%, 100% { opacity: 0.15; }
    }
  `;

  const body = `
    <rect x="40" y="34" width="12" height="12" rx="3" fill="${theme.squares[3]}"/>
    <text x="62" y="45" font-size="16" font-weight="700" fill="${theme.text}">repolar</text>
    <text x="156" y="45" font-size="13" fill="${theme.secondary}">open.mp, sa-mp &amp; modding archive</text>
    ${dots}
  `;

  return cardWrapper(W, H, theme, fontCss, extraCss, body);
}

async function renderArchiveRepoCard(repo, idx, mode, theme) {
  const W = 630;
  const H = 154;
  const descLines = wrapLines(repo.description, 56, 2);
  const textPool = `${repo.name} ${descLines.join(' ')} ${repo.tags.join(' ')}`;
  const fontCss = await embedFonts(textPool);

  const bar = Array.from({ length: 6 }, (_, i) => {
    const delay = (idx * 0.12 + i * 0.07).toFixed(2);
    const col = theme.squares[i < 4 ? 1 + (i % 4) : 0];
    return `<rect class="ar-sq" x="${W - 30 - (6 - i) * 14}" y="26" width="10" height="10" rx="2.5" fill="${col}" style="animation-delay:${delay}s"/>`;
  }).join('');

  let tagX = 32;
  const tagsMarkup = repo.tags.map((tag) => {
    const pw = Math.max(58, tag.length * 8.5 + 20);
    const out = `
      <rect x="${tagX}" y="110" width="${pw}" height="24" rx="6" fill="${theme.squares[0]}" stroke="${theme.border}" stroke-width="1"/>
      <text x="${tagX + pw / 2}" y="126" text-anchor="middle" font-size="11.5" font-weight="700" fill="${theme.squares[mode === 'dark' ? 4 : 3]}">${esc(tag)}</text>
    `;
    tagX += pw + 8;
    return out;
  });

  const extraCss = `
    .ar-sq { animation: arSq 12s ease-out infinite; }
    .ar-body { animation: arIn 12s ease-out infinite; }
    @keyframes arSq {
      0%, 4% { opacity: 0.15; }
      14%, 86% { opacity: 1; }
      94%, 100% { opacity: 0.15; }
    }
    @keyframes arIn {
      0%, 4% { opacity: 0; transform: translateY(5px); }
      14%, 86% { opacity: 1; transform: translateY(0); }
      94%, 100% { opacity: 0; transform: translateY(5px); }
    }
  `;

  const body = `
    ${bar}
    <g class="ar-body" style="animation-delay:${(idx * 0.14).toFixed(2)}s">
      <rect x="32" y="26" width="11" height="11" rx="2.5" fill="${theme.squares[3]}"/>
      <text x="52" y="37" font-size="17" font-weight="700" fill="${theme.text}">${esc(repo.name)}</text>
      ${descLines
        .map(
          (line, li) =>
            `<text x="32" y="${68 + li * 21}" font-size="13.5" fill="${theme.secondary}">${esc(line)}</text>`
        )
        .join('')}
      ${tagsMarkup.join('')}
    </g>
  `;

  return cardWrapper(W, H, theme, fontCss, extraCss, body);
}

// ==========================================
// 13. SIGNATURE QUOTE CARD (1280 x 176)
// ==========================================
async function renderQuote(mode, theme) {
  const W = 1280;
  const H = 176;
  const q = config.quote;
  const textPool = `${q.lines.join(' ')} ${q.signature} // note`;
  const fontCss = await embedFonts(textPool);

  // Decorative animated corner square accents
  const cornerSq = [];
  for (let i = 0; i < 6; i++) {
    const d = (i * 0.1).toFixed(2);
    const col = theme.squares[1 + (i % 4)];
    cornerSq.push(
      `<rect class="qt-sq" x="${40 + i * 15}" y="28" width="10" height="10" rx="2.5" fill="${col}" style="animation-delay:${d}s"/>`
    );
    cornerSq.push(
      `<rect class="qt-sq" x="${W - 40 - (6 - i) * 15}" y="${H - 38}" width="10" height="10" rx="2.5" fill="${col}" style="animation-delay:${(0.4 + i * 0.1).toFixed(2)}s"/>`
    );
  }

  const extraCss = `
    .qt-sq { animation: qtSq 12s ease-in-out infinite; }
    .qt-l1 { animation: qtIn 12s ease-out infinite; }
    .qt-l2 { animation: qtIn 12s ease-out 0.35s infinite; }
    .qt-sig { animation: qtIn 12s ease-out 0.65s infinite; }
    @keyframes qtSq {
      0%, 4% { opacity: 0.15; }
      14%, 86% { opacity: 1; }
      94%, 100% { opacity: 0.15; }
    }
    @keyframes qtIn {
      0%, 4% { opacity: 0; transform: translateY(6px); }
      15%, 86% { opacity: 1; transform: translateY(0); }
      94%, 100% { opacity: 0; transform: translateY(6px); }
    }
  `;

  const body = `
    ${cornerSq.join('')}
    <text x="${W - 40}" y="38" text-anchor="end" font-size="12" fill="${theme.secondary}">// note</text>
    <text class="qt-l1" x="${W / 2}" y="82" text-anchor="middle" font-size="15.5" font-weight="700" fill="${theme.text}">${esc(q.lines[0])}</text>
    <text class="qt-l2" x="${W / 2}" y="112" text-anchor="middle" font-size="15" fill="${theme.secondary}">${esc(q.lines[1])}</text>
    <text class="qt-sig" x="40" y="${H - 28}" font-size="13" font-weight="700" fill="${theme.squares[mode === 'dark' ? 4 : 3]}">${esc(q.signature)}</text>
  `;

  return cardWrapper(W, H, theme, fontCss, extraCss, body);
}

// ==========================================
// RENDER ALL CARDS (LIGHT + DARK)
// ==========================================
await fs.rm(cardsDir, { recursive: true, force: true });
await fs.mkdir(cardsDir, { recursive: true });

for (const mode of ['dark', 'light']) {
  const theme = config.themes[mode];
  const writes = [
    ['header', await renderHeader(mode, theme)],
    ['about', await renderAbout(mode, theme)],
    ['stack', await renderStack(mode, theme)],
    ['stats', await renderStats(mode, theme)],
    ['languages', await renderLanguages(mode, theme)],
    ['streak', await renderStreak(mode, theme)],
    ['mem-project', await renderMemProject(mode, theme)],
    ['expertise', await renderExpertise(mode, theme)],
    ['repos-header', await renderReposHeader(mode, theme)],
    ['quote', await renderQuote(mode, theme)],
    ['footer', await renderFooter(mode, theme)]
  ];

  for (let i = 0; i < config.repos.length; i++) {
    writes.push([`repo-${i}`, await renderProjectCard(config.repos[i], i, mode, theme)]);
  }
  for (let i = 0; i < config.links.length; i++) {
    writes.push([`link-${i}`, await renderLinkCard(config.links[i], i, mode, theme)]);
  }

  await Promise.all(
    writes.map(([name, svg]) => fs.writeFile(path.join(cardsDir, `${name}-${mode}.svg`), svg, 'utf8'))
  );
}

// ==========================================
// GENERATE README.md (100% Animated SVG Cards — Zero Duplicates)
// ==========================================
function picture(name, alt, width) {
  return `<picture><source media="(prefers-color-scheme: dark)" srcset="./profile/cards/${name}-dark.svg"><source media="(prefers-color-scheme: light)" srcset="./profile/cards/${name}-light.svg"><img alt="${esc(alt)}" src="./profile/cards/${name}-dark.svg" width="${width}"></picture>`;
}

const repoPairs = [];
for (let i = 0; i < config.repos.length; i += 2) {
  const a = config.repos[i];
  const b = config.repos[i + 1];
  repoPairs.push(`<p align="center">
  <a href="${a.url}">${picture(`repo-${i}`, `${a.name} — ${a.description}`, '49%')}</a>${
    b
      ? `\n  <a href="${b.url}">${picture(`repo-${i + 1}`, `${b.name} — ${b.description}`, '49%')}</a>`
      : ''
  }
</p>`);
}

const readme = `<!-- Auto-generated by profile/render.mjs — edit profile/config.json to update the animated cards -->

${picture('header', `${config.headerName} — ${config.role}`, '100%')}

${picture('about', 'Hakkımda — git log --graph', '100%')}

${picture('stack', 'Tech stack & tools', '100%')}

<p align="center">
  ${picture('stats', 'GitHub stats (commits, PRs, issues, stars, repos)', '49%')}
  ${picture('languages', 'Top languages breakdown (100 squares = 100%)', '49%')}
</p>

${picture('streak', 'Contribution graph & streak stats', '100%')}

<a href="${config.memProject.url}">${picture('mem-project', `${config.memProject.title} (${config.memProject.statusLabel})`, '100%')}</a>

${picture('expertise', 'Uzmanlık & Geliştirme Alanları — Multiplayer Mods, FiveM & Private Servers', '100%')}

${picture('repos-header', 'Repolar — open.mp, SA-MP & modding projects', '100%')}

${repoPairs.join('\n\n')}

<p align="center">
  <a href="${config.links[0].url}">${picture('link-0', `${config.links[0].label}: ${config.links[0].handle}`, '23%')}</a>
  <a href="${config.links[1].url}">${picture('link-1', `${config.links[1].label}: ${config.links[1].handle}`, '23%')}</a>
  <a href="${config.links[2].url}">${picture('link-2', `${config.links[2].label}: ${config.links[2].handle}`, '23%')}</a>
  <a href="${config.links[3].url}">${picture('link-3', `${config.links[3].label}: ${config.links[3].handle}`, '23%')}</a>
</p>

${picture('quote', config.quote.lines.join(' '), '100%')}

${picture('footer', 'git push origin main — Everything up-to-date', '100%')}
`;

await fs.writeFile(path.join(rootDir, 'README.md'), readme, 'utf8');

const totalCards = (11 + config.repos.length + config.links.length) * 2;
console.log(
  `Rendered ${totalCards} SVG cards (${totalCards / 2} dark + ${totalCards / 2} light) -> profile/cards/ and updated README.md (${isSampleData ? 'Sample data' : 'Live GitHub data'}).`
);
