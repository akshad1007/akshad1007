import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { buildEmbeddedFontCss } from './lib/font.mjs';
import { layoutPixelText } from './lib/pixel-font.mjs';
import { renderIconSvg } from './lib/icons.mjs';
import { buildAvatarGrid } from './lib/avatar.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const CONFIG_PATH = path.join(__dirname, 'config.json');
const DATA_PATH = path.join(__dirname, 'data', 'github.json');
const CARDS_DIR = path.join(__dirname, 'cards');

const CYCLE_SEC = 12;

function escapeXml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function shortHash(input) {
  return crypto.createHash('sha1').update(input).digest('hex').slice(0, 7);
}

function wrapText(text, maxChars) {
  const words = String(text || '').split(/\s+/);
  const lines = [];
  let current = '';
  for (const word of words) {
    if (!current) {
      current = word;
    } else if (current.length + 1 + word.length <= maxChars) {
      current += ' ' + word;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

function formatNumber(n) {
  if (n >= 1000) return `${(n / 1000).toFixed(1).replace(/\.0$/, '')}k`;
  return String(n);
}

function formatShortDate(isoDate) {
  if (!isoDate) return '';
  const d = new Date(isoDate + 'T00:00:00Z');
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
}

function seededNoise(x, y) {
  const val = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return val - Math.floor(val);
}

function baseCss(fontCss) {
  return `
${fontCss}
text {
  font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace;
}
.pop {
  opacity: 1;
  transform: scale(1);
  transform-box: fill-box;
  transform-origin: center;
  animation: sqPop ${CYCLE_SEC}s cubic-bezier(0.22, 1, 0.36, 1) infinite both;
}
@keyframes sqPop {
  0% { opacity: 0; transform: scale(0.45); }
  5% { opacity: 1; transform: scale(1.06); }
  8%, 80% { opacity: 1; transform: scale(1); }
  87%, 100% { opacity: 0; transform: scale(0.6); }
}
.fadeIn {
  opacity: 1;
  animation: fadeLoop ${CYCLE_SEC}s ease infinite both;
}
@keyframes fadeLoop {
  0% { opacity: 0; }
  6%, 80% { opacity: 1; }
  87%, 100% { opacity: 0; }
}
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after {
    animation: none !important;
    transition: none !important;
  }
}
`.trim();
}

async function wrapSvg({ width, height, textForFont, extraCss = '', body }) {
  const fontCss = await buildEmbeddedFontCss(textForFont);
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img">
  <style>
    ${baseCss(fontCss)}
    ${extraCss}
  </style>
  ${body}
</svg>
`;
}

function cardShell(width, height, t) {
  return `<rect x="1" y="1" width="${width - 2}" height="${height - 2}" rx="14" fill="${t.card}" stroke="${t.border}" stroke-width="1.5"/>`;
}

function sampleBadge(x, y, t) {
  return `
    <g transform="translate(${x}, ${y})">
      <rect x="0" y="0" width="96" height="22" rx="6" fill="${t.cardAlt}" stroke="${t.border}" stroke-width="1"/>
      <rect x="9" y="7" width="8" height="8" rx="2" fill="${t.squares[3]}"/>
      <text x="23" y="15" font-size="10.5" font-weight="700" fill="${t.muted}">Sample data</text>
    </g>
  `;
}

function buildSampleData(config) {
  const weeks = [];
  const end = new Date('2026-12-27T00:00:00Z');
  const start = new Date(end);
  start.setUTCDate(end.getUTCDate() - 52 * 7 - end.getUTCDay());

  let totalContributions = 0;
  for (let w = 0; w < 53; w++) {
    const contributionDays = [];
    for (let d = 0; d < 7; d++) {
      const cur = new Date(start);
      cur.setUTCDate(start.getUTCDate() + w * 7 + d);
      const iso = cur.toISOString().slice(0, 10);
      if (cur > end) continue;

      let count = 0;
      // Inject a clean 18-day longest streak around weeks 34..36 and a 5-day current streak
      const dayIndex = w * 7 + d;
      if (dayIndex >= 238 && dayIndex <= 255) {
        count = 3 + ((dayIndex * 7) % 6);
      } else if (w === 52 && d >= 0) {
        count = 2 + (d % 4);
      } else {
        const r = seededNoise(w + 1, d + 3);
        if (r > 0.78) count = Math.floor((r - 0.78) * 38) + 1;
        else if (r > 0.56) count = Math.floor((r - 0.56) * 14) + 1;
      }

      totalContributions += count;
      contributionDays.push({
        date: iso,
        contributionCount: count,
        contributionLevel:
          count === 0
            ? 'NONE'
            : count <= 2
              ? 'FIRST_QUARTILE'
              : count <= 5
                ? 'SECOND_QUARTILE'
                : count <= 8
                  ? 'THIRD_QUARTILE'
                  : 'FOURTH_QUARTILE',
      });
    }
    weeks.push({ contributionDays });
  }

  return {
    isSample: true,
    username: config.username,
    stats: {
      commits: 412,
      pullRequests: 28,
      issues: 14,
      stars: 19,
      repos: 16,
      followers: 3,
    },
    languages: [
      { name: 'Python', size: 520000 },
      { name: 'Jupyter Notebook', size: 200000 },
      { name: 'Java', size: 140000 },
      { name: 'C++', size: 90000 },
      { name: 'Dockerfile', size: 50000 },
    ],
    calendar: {
      totalContributions,
      weeks,
    },
  };
}

async function loadGithubData(config) {
  try {
    const raw = await fs.readFile(DATA_PATH, 'utf8');
    const parsed = JSON.parse(raw);
    if (parsed && parsed.stats && parsed.calendar?.weeks?.length) {
      return { ...parsed, isSample: false };
    }
  } catch {
    // Missing or unreadable data file falls back cleanly to sample data
  }
  return buildSampleData(config);
}

function computeStreaks(calendar) {
  const days = [];
  for (const w of calendar?.weeks || []) {
    for (const d of w.contributionDays || []) {
      days.push(d);
    }
  }
  days.sort((a, b) => a.date.localeCompare(b.date));

  let longest = { length: 0, start: null, end: null, dates: new Set() };
  let runLen = 0;
  let runStart = null;
  let runDates = [];

  for (const d of days) {
    if (d.contributionCount > 0) {
      if (runLen === 0) runStart = d.date;
      runLen += 1;
      runDates.push(d.date);
      if (runLen >= longest.length) {
        longest = {
          length: runLen,
          start: runStart,
          end: d.date,
          dates: new Set(runDates),
        };
      }
    } else {
      runLen = 0;
      runStart = null;
      runDates = [];
    }
  }

  // Current streak: count backwards from last day (allowing today=0 if yesterday > 0)
  let current = { length: 0, start: null, end: null };
  if (days.length > 0) {
    let idx = days.length - 1;
    if (days[idx].contributionCount === 0 && idx > 0 && days[idx - 1].contributionCount > 0) {
      idx -= 1;
    }
    if (days[idx].contributionCount > 0) {
      current.end = days[idx].date;
      while (idx >= 0 && days[idx].contributionCount > 0) {
        current.start = days[idx].date;
        current.length += 1;
        idx -= 1;
      }
    }
  }

  const firstDate = days[0]?.date || '';
  const lastDate = days[days.length - 1]?.date || '';
  return { days, longest, current, firstDate, lastDate };
}

/* ---------------- CARD 1: HEADER (1280 x 420) ---------------- */
async function renderHeader(config, avatarGrid, mode) {
  const t = config.theme[mode];
  const W = 1280;
  const H = 420;

  // Avatar 40x40 grid on the left
  const avCell = 7;
  const avGap = 1.5;
  const avStride = avCell + avGap;
  const avX = 44;
  const avY = 41;

  const avEmptyRects = [];
  const avFgRects = [];

  for (let r = 0; r < 40; r++) {
    for (let c = 0; c < 40; c++) {
      const px = (avX + c * avStride).toFixed(1);
      const py = (avY + r * avStride).toFixed(1);
      avEmptyRects.push(
        `<rect x="${px}" y="${py}" width="${avCell}" height="${avCell}" rx="1.8" fill="${t.squares[0]}"/>`
      );
      const cell = avatarGrid[r][c];
      if (!cell.isBg) {
        const shadeIdx = mode === 'light' ? cell.lightShade : cell.darkShade;
        const fill = t.avatarShades[shadeIdx];
        const delay = (((r + c) / 78) * 1.35).toFixed(2);
        avFgRects.push(
          `<rect class="pop" x="${px}" y="${py}" width="${avCell}" height="${avCell}" rx="1.8" fill="${fill}" style="animation-delay:${delay}s"/>`
        );
      }
    }
  }

  // Name pixel grid on the right (39 x 11 squares)
  const gCols = 39;
  const gRows = 11;
  const gCell = 16;
  const gGap = 4;
  const gStride = gCell + gGap;
  const gX = 444;
  const gY = 46;
  const activePixels = layoutPixelText(config.name, gCols, gRows);

  const bgGridRects = [];
  const nameRects = [];
  const sweepRects = [];

  for (let r = 0; r < gRows; r++) {
    for (let c = 0; c < gCols; c++) {
      const px = gX + c * gStride;
      const py = gY + r * gStride;
      const n = seededNoise(c + 5, r + 9);
      const randLevel = n > 0.8 ? 3 : n > 0.52 ? 2 : n > 0.28 ? 1 : 0;
      const randFill = t.squares[randLevel];
      const isName = activePixels.has(`${c},${r}`);

      // Ambient contribution background (starts bright as random graph, softens when name lights up)
      bgGridRects.push(
        `<rect class="ambientSq" x="${px}" y="${py}" width="${gCell}" height="${gCell}" rx="3.5" fill="${t.squares[0]}"/>`
      );
      if (randLevel > 0) {
        bgGridRects.push(
          `<rect class="randSq" x="${px}" y="${py}" width="${gCell}" height="${gCell}" rx="3.5" fill="${randFill}" style="animation-delay:${((c * 0.012)).toFixed(2)}s"/>`
        );
      }

      if (isName) {
        const delay = (0.65 + c * 0.032).toFixed(2);
        const sweepDelay = (c * 0.035).toFixed(2);
        nameRects.push(
          `<rect class="nameSq" x="${px}" y="${py}" width="${gCell}" height="${gCell}" rx="3.5" fill="${t.squares[4]}" style="animation-delay:${delay}s"/>`
        );
        sweepRects.push(
          `<rect class="sweepSq" x="${px}" y="${py}" width="${gCell}" height="${gCell}" rx="3.5" fill="#FFFFFF" style="animation-delay:${sweepDelay}s"/>`
        );
      }
    }
  }

  // Decorative 5-square legend strip bottom-right
  const legendSquares = t.squares
    .map((sq, i) => `<rect x="${1140 + i * 19}" y="340" width="14" height="14" rx="3" fill="${sq}"/>`)
    .join('');

  const textForFont = `${config.role}${config.location}@${config.username}`;
  const extraCss = `
    .randSq {
      opacity: 0.22;
      animation: randLoop ${CYCLE_SEC}s ease infinite both;
    }
    @keyframes randLoop {
      0%, 7% { opacity: 0.95; }
      14%, 80% { opacity: 0.22; }
      87%, 100% { opacity: 0.95; }
    }
    .nameSq {
      opacity: 1;
      transform: scale(1);
      transform-box: fill-box;
      transform-origin: center;
      animation: nameBuild ${CYCLE_SEC}s cubic-bezier(0.22, 1, 0.36, 1) infinite both;
    }
    @keyframes nameBuild {
      0%, 4% { opacity: 0; transform: scale(0.5); }
      9%, 78% { opacity: 1; transform: scale(1); }
      85%, 100% { opacity: 0; transform: scale(0.5); }
    }
    .sweepSq {
      opacity: 0;
      animation: sweepLight ${CYCLE_SEC}s ease-in-out infinite both;
    }
    @keyframes sweepLight {
      0%, 26% { opacity: 0; }
      31% { opacity: ${mode === 'dark' ? '0.45' : '0.6'}; }
      37%, 54% { opacity: 0; }
      59% { opacity: ${mode === 'dark' ? '0.45' : '0.6'}; }
      65%, 100% { opacity: 0; }
    }
  `;

  const body = `
    ${cardShell(W, H, t)}
    <rect x="${avX - 10}" y="${avY - 10}" width="${(40 * avStride - avGap + 20).toFixed(1)}" height="${(40 * avStride - avGap + 20).toFixed(1)}" rx="10" fill="${t.cardAlt}" stroke="${t.border}" stroke-width="1"/>
    ${avEmptyRects.join('')}
    ${avFgRects.join('')}

    ${bgGridRects.join('')}
    ${nameRects.join('')}
    ${sweepRects.join('')}

    <g class="fadeIn" style="animation-delay:0.45s">
      <rect x="444" y="294" width="12" height="12" rx="3" fill="${t.squares[4]}"/>
      <text x="468" y="306" font-size="19" font-weight="700" fill="${t.text}">${escapeXml(config.role)}</text>
      <rect x="444" y="339" width="10" height="10" rx="2.5" fill="${t.squares[2]}"/>
      <text x="464" y="349" font-size="15" font-weight="400" fill="${t.muted}">${escapeXml(config.location)}  ·  @${escapeXml(config.username)}</text>
      ${legendSquares}
    </g>
  `;

  return wrapSvg({ width: W, height: H, textForFont, extraCss, body });
}

/* ---------------- CARD 2: ABOUT (1280 x 300) ---------------- */
async function renderAbout(config, mode) {
  const t = config.theme[mode];
  const W = 1280;
  const H = 300;
  const commits = config.about.slice(0, 4);

  const startY = 102;
  const stepY = 50;
  const lineEndY = startY + (commits.length - 1) * stepY;
  const lineLen = lineEndY - startY;

  let textForFont = 'git log --graph --oneline -n 4 (HEAD -> main) ABOUT';
  const rows = commits
    .map((item, idx) => {
      const y = startY + idx * stepY;
      const hash = shortHash(`${item.message}|${item.date}|${idx}`);
      const isHead = idx === 0;
      const delay = (0.2 + idx * 0.28).toFixed(2);
      const headTag = isHead ? '(HEAD -> main)' : '';
      textForFont += hash + item.message + item.date + headTag;

      const nodeColor = isHead ? t.squares[4] : t.squares[3 - Math.min(2, idx)];
      return `
        <g class="fadeIn" style="animation-delay:${delay}s">
          <rect x="46" y="${y - 7}" width="14" height="14" rx="3.5" fill="${nodeColor}" stroke="${t.card}" stroke-width="2"/>
          <text x="78" y="${y + 5}" font-size="14" font-weight="700" fill="${t.squares[isHead ? 4 : 3]}">${hash}</text>
          ${
            isHead
              ? `<text x="152" y="${y + 5}" font-size="13.5" font-weight="700" fill="${t.squares[4]}">(HEAD -&gt; main)</text>`
              : ''
          }
          <text x="${isHead ? 284 : 152}" y="${y + 5}" font-size="14.5" font-weight="${isHead ? '700' : '400'}" fill="${t.text}">${escapeXml(item.message)}</text>
          <text x="1236" y="${y + 5}" text-anchor="end" font-size="13" font-weight="400" fill="${t.muted}">${escapeXml(item.date)}</text>
        </g>
      `;
    })
    .join('');

  const extraCss = `
    .branchLine {
      stroke-dasharray: ${lineLen};
      stroke-dashoffset: 0;
      animation: drawBranch ${CYCLE_SEC}s ease-out infinite both;
    }
    @keyframes drawBranch {
      0% { stroke-dashoffset: ${lineLen}; }
      14%, 80% { stroke-dashoffset: 0; }
      88%, 100% { stroke-dashoffset: ${lineLen}; }
    }
  `;

  const body = `
    ${cardShell(W, H, t)}
    <rect x="38" y="32" width="10" height="10" rx="2.5" fill="${t.squares[2]}"/>
    <rect x="53" y="32" width="10" height="10" rx="2.5" fill="${t.squares[3]}"/>
    <rect x="68" y="32" width="10" height="10" rx="2.5" fill="${t.squares[4]}"/>
    <text x="92" y="42" font-size="13.5" font-weight="700" fill="${t.muted}">git log --graph --oneline -n ${commits.length}</text>
    <text x="1236" y="42" text-anchor="end" font-size="12" font-weight="700" fill="${t.muted}">ABOUT</text>
    <line x1="36" y1="62" x2="1244" y2="62" stroke="${t.border}" stroke-width="1"/>
    <line class="branchLine" x1="53" y1="${startY}" x2="53" y2="${lineEndY}" stroke="${t.squares[3]}" stroke-width="2.5" stroke-linecap="square"/>
    ${rows}
  `;

  return wrapSvg({ width: W, height: H, textForFont, extraCss, body });
}

/* ---------------- CARD 3: STACK (1280 x 320) ---------------- */
async function renderStack(config, mode) {
  const t = config.theme[mode];
  const W = 1280;
  const H = 320;
  const tools = config.stack.slice(0, 16);

  const cols = 8;
  const tileW = 138;
  const tileH = 102;
  const gap = 14;
  const startX = 39;
  const startY = 74;

  let textForFont = 'STACK tools & technologies';
  const tiles = tools
    .map((tool, idx) => {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const x = startX + col * (tileW + gap);
      const y = startY + row * (tileH + gap);
      const delay = (idx * 0.08).toFixed(2);
      textForFont += tool;

      const iconSvg = renderIconSvg(tool, t.squares[4], 30, x + (tileW - 30) / 2, y + 20);
      return `
        <g class="flipTile" style="animation-delay:${delay}s">
          <rect x="${x}" y="${y}" width="${tileW}" height="${tileH}" rx="10" fill="${t.cardAlt}" stroke="${t.border}" stroke-width="1.2"/>
          <rect x="${x + 10}" y="${y + 10}" width="6" height="6" rx="1.5" fill="${t.squares[2]}"/>
          ${iconSvg}
          <text x="${x + tileW / 2}" y="${y + 80}" text-anchor="middle" font-size="12.5" font-weight="700" fill="${t.text}">${escapeXml(tool)}</text>
        </g>
      `;
    })
    .join('');

  const extraCss = `
    .flipTile {
      opacity: 1;
      transform: scaleX(1);
      transform-box: fill-box;
      transform-origin: center;
      animation: tileFlip ${CYCLE_SEC}s cubic-bezier(0.22, 1, 0.36, 1) infinite both;
    }
    @keyframes tileFlip {
      0% { opacity: 0; transform: scaleX(0.08) scaleY(0.85); }
      6% { opacity: 1; transform: scaleX(1.03) scaleY(1); }
      10%, 80% { opacity: 1; transform: scaleX(1) scaleY(1); }
      87%, 100% { opacity: 0; transform: scaleX(0.08) scaleY(0.85); }
    }
  `;

  const body = `
    ${cardShell(W, H, t)}
    <rect x="39" y="31" width="12" height="12" rx="3" fill="${t.squares[4]}"/>
    <text x="61" y="42" font-size="14" font-weight="700" fill="${t.text}">STACK</text>
    <text x="1241" y="42" text-anchor="end" font-size="12.5" font-weight="400" fill="${t.muted}">${tools.length} tools &amp; technologies</text>
    ${tiles}
  `;

  return wrapSvg({ width: W, height: H, textForFont, extraCss, body });
}

/* ---------------- CARD 4: STATS (630 x 360) ---------------- */
async function renderStats(config, data, mode) {
  const t = config.theme[mode];
  const W = 630;
  const H = 360;
  const s = data.stats;

  const metrics = [
    { label: 'Commits', value: s.commits },
    { label: 'PRs', value: s.pullRequests },
    { label: 'Issues', value: s.issues },
    { label: 'Stars', value: s.stars },
    { label: 'Repos', value: s.repos },
  ];

  const maxBlocks = 11;
  const colW = 86;
  const colGap = 24;
  const startX = 52;
  const baseY = 302;
  const blockW = 54;
  const blockH = 11;
  const blockGap = 4;
  const blockStride = blockH + blockGap;

  let textForFont = `STATS @${config.username} ${s.followers} followers Sample data`;
  const towers = metrics
    .map((m, colIdx) => {
      const valStr = formatNumber(m.value);
      textForFont += m.label + valStr;
      const activeCount =
        m.value === 0 ? 1 : Math.min(maxBlocks, Math.max(2, Math.round(Math.log10(m.value + 1) * 3.8)));
      const cx = startX + colIdx * (colW + colGap) + colW / 2;
      const bx = cx - blockW / 2;

      const slots = [];
      const blocks = [];
      for (let b = 0; b < maxBlocks; b++) {
        const by = baseY - (b + 1) * blockStride + blockGap;
        slots.push(
          `<rect x="${bx}" y="${by}" width="${blockW}" height="${blockH}" rx="3" fill="${t.squares[0]}"/>`
        );
        if (b < activeCount) {
          const shadeIdx =
            m.value === 0
              ? 1
              : Math.min(4, Math.max(1, Math.ceil(((b + 1) / activeCount) * 4)));
          const delay = (colIdx * 0.14 + b * 0.045).toFixed(2);
          blocks.push(
            `<rect class="dropBlock" x="${bx}" y="${by}" width="${blockW}" height="${blockH}" rx="3" fill="${t.squares[shadeIdx]}" style="animation-delay:${delay}s"/>`
          );
        }
      }

      const numY = baseY - activeCount * blockStride - 10;
      const numDelay = (colIdx * 0.14 + activeCount * 0.045).toFixed(2);

      return `
        ${slots.join('')}
        ${blocks.join('')}
        <text class="fadeIn" x="${cx}" y="${numY}" text-anchor="middle" font-size="18" font-weight="700" fill="${t.text}" style="animation-delay:${numDelay}s">${escapeXml(valStr)}</text>
        <text x="${cx}" y="328" text-anchor="middle" font-size="12.5" font-weight="700" fill="${t.muted}">${escapeXml(m.label)}</text>
      `;
    })
    .join('');

  const extraCss = `
    .dropBlock {
      opacity: 1;
      transform: translateY(0);
      animation: blockDrop ${CYCLE_SEC}s cubic-bezier(0.22, 1, 0.36, 1) infinite both;
    }
    @keyframes blockDrop {
      0% { opacity: 0; transform: translateY(-20px); }
      6%, 80% { opacity: 1; transform: translateY(0); }
      87%, 100% { opacity: 0; transform: translateY(6px); }
    }
  `;

  const body = `
    ${cardShell(W, H, t)}
    <rect x="32" y="29" width="12" height="12" rx="3" fill="${t.squares[4]}"/>
    <text x="52" y="40" font-size="14" font-weight="700" fill="${t.text}">STATS</text>
    <text x="32" y="62" font-size="12" font-weight="400" fill="${t.muted}">@${escapeXml(config.username)} · ${s.followers} followers</text>
    ${data.isSample ? sampleBadge(504, 24, t) : ''}
    ${towers}
  `;

  return wrapSvg({ width: W, height: H, textForFont, extraCss, body });
}

/* ---------------- CARD 5: LANGUAGES (630 x 360) ---------------- */
function allocate100Squares(languages) {
  const totalBytes = languages.reduce((acc, l) => acc + l.size, 0) || 1;
  const top = languages.slice(0, 4);
  const otherSize = languages.slice(4).reduce((acc, l) => acc + l.size, 0);
  const items = otherSize > 0 ? [...top, { name: 'Other', size: otherSize }] : [...top];

  const exact = items.map((item) => ({
    name: item.name,
    raw: (item.size / totalBytes) * 100,
    pct: Math.floor((item.size / totalBytes) * 100),
  }));

  let remainder = 100 - exact.reduce((acc, e) => acc + e.pct, 0);
  const byFraction = [...exact].sort((a, b) => (b.raw - b.pct) - (a.raw - a.pct));
  let i = 0;
  while (remainder > 0 && byFraction.length > 0) {
    byFraction[i % byFraction.length].pct += 1;
    remainder -= 1;
    i += 1;
  }

  return exact.filter((e) => e.pct > 0);
}

async function renderLanguages(config, data, mode) {
  const t = config.theme[mode];
  const W = 630;
  const H = 360;
  const slices = allocate100Squares(data.languages);

  const palette =
    mode === 'light'
      ? [t.squares[4], t.squares[3], t.squares[2], t.squares[1], '#B89B96']
      : [t.squares[4], t.squares[3], t.squares[2], t.squares[1], '#6E5350'];

  const cellColors = [];
  slices.forEach((slice, idx) => {
    const color = palette[idx % palette.length];
    for (let k = 0; k < slice.pct; k++) {
      cellColors.push(color);
    }
  });
  while (cellColors.length < 100) cellColors.push(t.squares[0]);

  const gX = 34;
  const gY = 86;
  const cell = 20;
  const gap = 4;
  const stride = cell + gap;

  const emptyCells = [];
  const filledCells = [];
  for (let i = 0; i < 100; i++) {
    const r = Math.floor(i / 10);
    const c = i % 10;
    const x = gX + c * stride;
    const y = gY + r * stride;
    emptyCells.push(
      `<rect x="${x}" y="${y}" width="${cell}" height="${cell}" rx="3.5" fill="${t.squares[0]}"/>`
    );
    const delay = (i * 0.014).toFixed(2);
    filledCells.push(
      `<rect class="pop" x="${x}" y="${y}" width="${cell}" height="${cell}" rx="3.5" fill="${cellColors[i]}" style="animation-delay:${delay}s"/>`
    );
  }

  let textForFont = 'LANGUAGES 100 squares · 1% each Sample data';
  const legendItems = slices
    .map((slice, idx) => {
      const y = 104 + idx * 42;
      const color = palette[idx % palette.length];
      const pctText = `${slice.pct}%`;
      textForFont += slice.name + pctText;
      const delay = (0.15 + idx * 0.14).toFixed(2);
      return `
        <g class="fadeIn" style="animation-delay:${delay}s">
          <rect x="308" y="${y - 12}" width="14" height="14" rx="3.5" fill="${color}"/>
          <text x="332" y="${y}" font-size="13.5" font-weight="700" fill="${t.text}">${escapeXml(slice.name)}</text>
          <text x="592" y="${y}" text-anchor="end" font-size="13.5" font-weight="700" fill="${t.muted}">${pctText}</text>
        </g>
      `;
    })
    .join('');

  const body = `
    ${cardShell(W, H, t)}
    <rect x="34" y="29" width="12" height="12" rx="3" fill="${t.squares[4]}"/>
    <text x="54" y="40" font-size="14" font-weight="700" fill="${t.text}">LANGUAGES</text>
    <text x="34" y="62" font-size="12" font-weight="400" fill="${t.muted}">100 squares · 1% each</text>
    ${data.isSample ? sampleBadge(504, 24, t) : ''}
    ${emptyCells.join('')}
    ${filledCells.join('')}
    ${legendItems}
  `;

  return wrapSvg({ width: W, height: H, textForFont, body });
}

/* ---------------- CARD 6: STREAK (1280 x 300) ---------------- */
function levelToShadeIndex(level, count) {
  if (!count) return 0;
  switch (level) {
    case 'FIRST_QUARTILE':
      return 1;
    case 'SECOND_QUARTILE':
      return 2;
    case 'THIRD_QUARTILE':
      return 3;
    case 'FOURTH_QUARTILE':
      return 4;
    default:
      return count <= 2 ? 1 : count <= 5 ? 2 : count <= 8 ? 3 : 4;
  }
}

async function renderStreak(config, data, mode) {
  const t = config.theme[mode];
  const W = 1280;
  const H = 300;
  const weeks = data.calendar?.weeks || [];
  const { longest, current, firstDate, lastDate } = computeStreaks(data.calendar);

  const gX = 40;
  const gY = 92;
  const cell = 13.5;
  const gap = 3;
  const stride = cell + gap;

  const baseRects = [];
  const streakOrder = Array.from(longest.dates).sort();
  const streakIndexMap = new Map(streakOrder.map((d, i) => [d, i]));

  const monthLabels = [];
  let prevMonth = '';
  let lastLabelWeek = -10;
  let textForFont = 'STREAK & CONTRIBUTIONS Total Contributions Current Streak Longest Streak Less More days day Sample data';

  weeks.forEach((week, wIdx) => {
    const firstDay = week.contributionDays?.[0];
    if (firstDay) {
      const m = new Date(firstDay.date + 'T00:00:00Z').toLocaleDateString('en-US', {
        month: 'short',
        timeZone: 'UTC',
      });
      if (m !== prevMonth && wIdx - lastLabelWeek >= 3 && wIdx < weeks.length - 1) {
        prevMonth = m;
        lastLabelWeek = wIdx;
        textForFont += m;
        monthLabels.push(
          `<text x="${(gX + wIdx * stride).toFixed(1)}" y="78" font-size="11" font-weight="400" fill="${t.muted}">${m}</text>`
        );
      }
    }

    (week.contributionDays || []).forEach((day, dIdx) => {
      const px = (gX + wIdx * stride).toFixed(1);
      const py = (gY + dIdx * stride).toFixed(1);
      const shadeIdx = levelToShadeIndex(day.contributionLevel, day.contributionCount);
      const fill = t.squares[shadeIdx];

      baseRects.push(
        `<rect x="${px}" y="${py}" width="${cell}" height="${cell}" rx="3" fill="${t.squares[0]}"/>`
      );
      if (day.contributionCount > 0) {
        const delay = ((wIdx / Math.max(1, weeks.length)) * 0.85).toFixed(2);
        baseRects.push(
          `<rect class="pop" x="${px}" y="${py}" width="${cell}" height="${cell}" rx="3" fill="${fill}" style="animation-delay:${delay}s"/>`
        );
      }

      if (streakIndexMap.has(day.date)) {
        const sIdx = streakIndexMap.get(day.date);
        const sDelay = (1.05 + sIdx * 0.055).toFixed(2);
        baseRects.push(
          `<rect class="streakLit" x="${px}" y="${py}" width="${cell}" height="${cell}" rx="3" fill="${t.squares[4]}" stroke="${t.text}" stroke-width="1.2" style="animation-delay:${sDelay}s"/>`
        );
      }
    });
  });

  const totalStr = formatNumber(data.calendar?.totalContributions || 0);
  const totalDates = firstDate && lastDate ? `${formatShortDate(firstDate)} - ${formatShortDate(lastDate)}` : 'Past year';
  const curStr = `${current.length} ${current.length === 1 ? 'day' : 'days'}`;
  const curDates = current.start ? `${formatShortDate(current.start)} - ${formatShortDate(current.end)}` : 'No active streak';
  const longStr = `${longest.length} ${longest.length === 1 ? 'day' : 'days'}`;
  const longDates = longest.start ? `${formatShortDate(longest.start)} - ${formatShortDate(longest.end)}` : '-';

  textForFont += totalStr + totalDates + curStr + curDates + longStr + longDates;

  const extraCss = `
    .streakLit {
      opacity: 1;
      transform: scale(1);
      transform-box: fill-box;
      transform-origin: center;
      animation: streakLight ${CYCLE_SEC}s cubic-bezier(0.22, 1, 0.36, 1) infinite both;
    }
    @keyframes streakLight {
      0%, 4% { opacity: 0; transform: scale(0.6); }
      10% { opacity: 1; transform: scale(1.16); }
      14%, 80% { opacity: 1; transform: scale(1); }
      87%, 100% { opacity: 0; transform: scale(0.6); }
    }
  `;

  const legend = t.squares
    .map((sq, i) => `<rect x="${814 + i * 16}" y="226" width="12" height="12" rx="2.5" fill="${sq}"/>`)
    .join('');

  const metricsPanel = `
    <g transform="translate(950, 72)">
      <rect x="0" y="0" width="290" height="58" rx="9" fill="${t.cardAlt}" stroke="${t.border}" stroke-width="1"/>
      <text x="16" y="23" font-size="11.5" font-weight="700" fill="${t.muted}">Total Contributions</text>
      <text x="16" y="45" font-size="18" font-weight="700" fill="${t.text}">${escapeXml(totalStr)}</text>
      <text x="274" y="44" text-anchor="end" font-size="11" font-weight="400" fill="${t.muted}">${escapeXml(totalDates)}</text>

      <rect x="0" y="68" width="290" height="58" rx="9" fill="${t.cardAlt}" stroke="${t.border}" stroke-width="1"/>
      <text x="16" y="91" font-size="11.5" font-weight="700" fill="${t.muted}">Current Streak</text>
      <text x="16" y="113" font-size="18" font-weight="700" fill="${t.text}">${escapeXml(curStr)}</text>
      <text x="274" y="112" text-anchor="end" font-size="11" font-weight="400" fill="${t.muted}">${escapeXml(curDates)}</text>

      <rect x="0" y="136" width="290" height="58" rx="9" fill="${t.cardAlt}" stroke="${t.squares[4]}" stroke-width="1.2"/>
      <text x="16" y="159" font-size="11.5" font-weight="700" fill="${t.squares[4]}">Longest Streak</text>
      <text x="16" y="181" font-size="18" font-weight="700" fill="${t.text}">${escapeXml(longStr)}</text>
      <text x="274" y="180" text-anchor="end" font-size="11" font-weight="400" fill="${t.muted}">${escapeXml(longDates)}</text>
    </g>
  `;

  const body = `
    ${cardShell(W, H, t)}
    <rect x="40" y="29" width="12" height="12" rx="3" fill="${t.squares[4]}"/>
    <text x="60" y="40" font-size="14" font-weight="700" fill="${t.text}">STREAK &amp; CONTRIBUTIONS</text>
    ${data.isSample ? sampleBadge(1144, 24, t) : ''}
    ${monthLabels.join('')}
    ${baseRects.join('')}
    <text x="780" y="236" font-size="11" font-weight="400" fill="${t.muted}">Less</text>
    ${legend}
    <text x="898" y="236" font-size="11" font-weight="400" fill="${t.muted}">More</text>
    ${metricsPanel}
  `;

  return wrapSvg({ width: W, height: H, textForFont, extraCss, body });
}

/* ---------------- CARD 7: PROJECTS (Heading + 4 Project Cards) ---------------- */
async function renderProjectsHeading(config, mode) {
  const t = config.theme[mode];
  const W = 1280;
  const H = 68;
  const textForFont = 'PROJECTS Selected repositories';
  const squares = t.squares
    .map((sq, i) => `<rect class="pop" x="${1146 + i * 19}" y="27" width="14" height="14" rx="3" fill="${sq}" style="animation-delay:${(i * 0.1).toFixed(2)}s"/>`)
    .join('');

  const body = `
    ${cardShell(W, H, t)}
    <rect x="38" y="28" width="12" height="12" rx="3" fill="${t.squares[4]}"/>
    <text x="58" y="39" font-size="14" font-weight="700" fill="${t.text}">PROJECTS</text>
    <text x="150" y="39" font-size="12.5" font-weight="400" fill="${t.muted}">Selected repositories</text>
    ${squares}
  `;

  return wrapSvg({ width: W, height: H, textForFont, body });
}

async function renderProjectCard(config, project, idx, mode) {
  const t = config.theme[mode];
  const W = 630;
  const H = 210;

  const descLines = wrapText(project.description, 56).slice(0, 2);
  let textForFont = `${project.name} ${project.language} ->`;
  descLines.forEach((l) => {
    textForFont += l;
  });
  (project.tags || []).forEach((tg) => {
    textForFont += tg;
  });

  const descSvg = descLines
    .map(
      (line, i) =>
        `<text x="32" y="${84 + i * 24}" font-size="13.5" font-weight="400" fill="${t.muted}">${escapeXml(line)}</text>`
    )
    .join('');

  // Language color square + tags
  let tagX = 148;
  const tagsSvg = (project.tags || [])
    .slice(0, 3)
    .map((tag, tIdx) => {
      const tw = Math.max(46, tag.length * 8.2 + 20);
      const tx = tagX;
      tagX += tw + 10;
      const delay = (0.2 + idx * 0.1 + tIdx * 0.08).toFixed(2);
      return `
        <g class="pop" style="animation-delay:${delay}s">
          <rect x="${tx}" y="148" width="${tw}" height="26" rx="6" fill="${t.cardAlt}" stroke="${t.border}" stroke-width="1"/>
          <text x="${tx + tw / 2}" y="165" text-anchor="middle" font-size="11.5" font-weight="700" fill="${t.muted}">${escapeXml(tag)}</text>
        </g>
      `;
    })
    .join('');

  const accentSquares = [0, 1, 2, 3]
    .map((i) => {
      const delay = (0.1 + idx * 0.1 + i * 0.08).toFixed(2);
      return `<rect class="pop" x="${532 + i * 16}" y="30" width="11" height="11" rx="2.5" fill="${t.squares[i + 1]}" style="animation-delay:${delay}s"/>`;
    })
    .join('');

  const body = `
    ${cardShell(W, H, t)}
    ${renderIconSvg('repo', t.squares[4], 20, 30, 26)}
    <text x="58" y="42" font-size="16" font-weight="700" fill="${t.text}">${escapeXml(project.name)}</text>
    ${accentSquares}
    ${descSvg}
    <rect x="32" y="155" width="12" height="12" rx="3" fill="${t.squares[4]}"/>
    <text x="52" y="165" font-size="13" font-weight="700" fill="${t.text}">${escapeXml(project.language)}</text>
    ${tagsSvg}
  `;

  return wrapSvg({ width: W, height: H, textForFont, body });
}

/* ---------------- CARD 8: LINKS (4 buttons, 305 x 88 each) ---------------- */
async function renderLinkCard(config, link, idx, mode) {
  const t = config.theme[mode];
  const W = 305;
  const H = 88;
  const textForFont = `${link.label} ${link.sublabel}`;
  const delay = (idx * 0.12).toFixed(2);

  const body = `
    ${cardShell(W, H, t)}
    <g class="pop" style="animation-delay:${delay}s">
      <rect x="18" y="20" width="48" height="48" rx="10" fill="${t.cardAlt}" stroke="${t.border}" stroke-width="1"/>
      ${renderIconSvg(link.icon || link.label, t.squares[4], 24, 30, 32)}
    </g>
    <text x="80" y="40" font-size="15" font-weight="700" fill="${t.text}">${escapeXml(link.label)}</text>
    <text x="80" y="60" font-size="11.5" font-weight="400" fill="${t.muted}">${escapeXml(link.sublabel)}</text>
    <rect class="pop" x="276" y="38" width="10" height="10" rx="2.5" fill="${t.squares[3]}" style="animation-delay:${(idx * 0.12 + 0.18).toFixed(2)}s"/>
  `;

  return wrapSvg({ width: W, height: H, textForFont, body });
}

/* ---------------- CARD 9: FOOTER (1280 x 136) ---------------- */
async function renderFooter(config, mode) {
  const t = config.theme[mode];
  const W = 1280;
  const H = 136;

  const cmd = '$ git push origin main';
  const doneMsg = 'Everything up-to-date';
  const metaMsg = `@${config.username} · updated daily via GitHub Actions`;
  const textForFont = cmd + doneMsg + metaMsg;

  const barCount = 67;
  const barX = 40;
  const barY = 58;
  const cell = 14;
  const gap = 4;
  const stride = cell + gap;

  const emptyBar = [];
  const fillBar = [];
  for (let i = 0; i < barCount; i++) {
    const x = barX + i * stride;
    emptyBar.push(`<rect x="${x}" y="${barY}" width="${cell}" height="${cell}" rx="3" fill="${t.squares[0]}"/>`);
    const shadeIdx = Math.min(4, Math.max(1, Math.ceil(((i + 1) / barCount) * 4)));
    const delay = (0.15 + i * 0.022).toFixed(2);
    fillBar.push(
      `<rect class="pop" x="${x}" y="${barY}" width="${cell}" height="${cell}" rx="3" fill="${t.squares[shadeIdx]}" style="animation-delay:${delay}s"/>`
    );
  }

  const doneDelay = (0.15 + barCount * 0.022 + 0.1).toFixed(2);

  const body = `
    ${cardShell(W, H, t)}
    <text x="40" y="42" font-size="14" font-weight="700" fill="${t.text}">${escapeXml(cmd)}</text>
    ${emptyBar.join('')}
    ${fillBar.join('')}
    <g class="fadeIn" style="animation-delay:${doneDelay}s">
      <rect x="40" y="94" width="10" height="10" rx="2.5" fill="${t.squares[4]}"/>
      <text x="58" y="103" font-size="13.5" font-weight="700" fill="${t.squares[4]}">${doneMsg}</text>
    </g>
    <text x="1240" y="103" text-anchor="end" font-size="12" font-weight="400" fill="${t.muted}">${escapeXml(metaMsg)}</text>
  `;

  return wrapSvg({ width: W, height: H, textForFont, body });
}

/* ---------------- README GENERATOR ---------------- */
function pictureTag({ baseName, alt, width }) {
  return `<picture>
    <source media="(prefers-color-scheme: dark)" srcset="profile/cards/${baseName}-dark.svg" />
    <source media="(prefers-color-scheme: light)" srcset="profile/cards/${baseName}-light.svg" />
    <img width="${width}" alt="${escapeXml(alt)}" src="profile/cards/${baseName}-light.svg" />
  </picture>`;
}

function buildReadme(config) {
  const projectLinks = config.projects
    .slice(0, 4)
    .map((p, idx) => {
      const pic = pictureTag({
        baseName: `project-${idx + 1}`,
        alt: `${p.name} — ${p.description}`,
        width: '49%',
      });
      return `<a href="${escapeXml(p.url)}">\n  ${pic}\n  </a>`;
    });

  const socialLinks = config.links
    .slice(0, 4)
    .map((l, idx) => {
      const pic = pictureTag({
        baseName: `link-${idx + 1}`,
        alt: `${l.label}: ${l.sublabel}`,
        width: '23%',
      });
      return `<a href="${escapeXml(l.url)}">\n  ${pic}\n  </a>`;
    });

  return `<div align="center">

  ${pictureTag({ baseName: 'header', alt: `${config.name} — ${config.role}`, width: '100%' })}

  ${pictureTag({ baseName: 'about', alt: `Git log about @${config.username}`, width: '100%' })}

  ${pictureTag({ baseName: 'stack', alt: `Tech stack for @${config.username}`, width: '100%' })}

  ${pictureTag({ baseName: 'stats', alt: `GitHub stats for @${config.username}`, width: '49%' })}
  ${pictureTag({ baseName: 'languages', alt: `Top languages for @${config.username}`, width: '49%' })}

  ${pictureTag({ baseName: 'streak', alt: `Contribution calendar and streaks for @${config.username}`, width: '100%' })}

  ${pictureTag({ baseName: 'projects-heading', alt: 'Selected repositories', width: '100%' })}

  ${projectLinks[0]}
  ${projectLinks[1]}

  ${projectLinks[2]}
  ${projectLinks[3]}

  ${socialLinks.join('\n  ')}

  ${pictureTag({ baseName: 'footer', alt: 'git push origin main — Everything up-to-date', width: '100%' })}

</div>
`;
}

async function main() {
  const config = JSON.parse(await fs.readFile(CONFIG_PATH, 'utf8'));
  const data = await loadGithubData(config);
  const avatarPath = path.resolve(ROOT_DIR, config.avatar);
  const avatarGrid = await buildAvatarGrid(avatarPath, config.avatarCrop);

  await fs.mkdir(CARDS_DIR, { recursive: true });

  const outputs = [];
  for (const mode of ['light', 'dark']) {
    outputs.push([`header-${mode}.svg`, await renderHeader(config, avatarGrid, mode)]);
    outputs.push([`about-${mode}.svg`, await renderAbout(config, mode)]);
    outputs.push([`stack-${mode}.svg`, await renderStack(config, mode)]);
    outputs.push([`stats-${mode}.svg`, await renderStats(config, data, mode)]);
    outputs.push([`languages-${mode}.svg`, await renderLanguages(config, data, mode)]);
    outputs.push([`streak-${mode}.svg`, await renderStreak(config, data, mode)]);
    outputs.push([`projects-heading-${mode}.svg`, await renderProjectsHeading(config, mode)]);

    for (let i = 0; i < Math.min(4, config.projects.length); i++) {
      outputs.push([`project-${i + 1}-${mode}.svg`, await renderProjectCard(config, config.projects[i], i, mode)]);
    }
    for (let i = 0; i < Math.min(4, config.links.length); i++) {
      outputs.push([`link-${i + 1}-${mode}.svg`, await renderLinkCard(config, config.links[i], i, mode)]);
    }

    outputs.push([`footer-${mode}.svg`, await renderFooter(config, mode)]);
  }

  await Promise.all(
    outputs.map(([name, svg]) => fs.writeFile(path.join(CARDS_DIR, name), svg, 'utf8'))
  );

  const readme = buildReadme(config);
  await fs.writeFile(path.join(ROOT_DIR, 'README.md'), readme, 'utf8');

  console.log(`Rendered ${outputs.length} SVG cards to profile/cards/ and updated README.md (sample=${data.isSample}).`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
