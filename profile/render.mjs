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

function formatShortDate(isoDate, withYear = false) {
  if (!isoDate) return '';
  const d = new Date(isoDate + 'T00:00:00Z');
  return d.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    ...(withYear ? { year: '2-digit' } : {}),
    timeZone: 'UTC',
  });
}

function seededNoise(x, y) {
  const val = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return val - Math.floor(val);
}

function baseCss(fontCss) {
  return `
${fontCss}
text {
  font-family: 'JetBrains Mono', 'Courier New', Courier, monospace;
}
.pop {
  opacity: 1;
  transform: scale(1);
  transform-box: fill-box;
  transform-origin: center;
  animation: asciiPop ${CYCLE_SEC}s cubic-bezier(0.22, 1, 0.36, 1) infinite both;
}
@keyframes asciiPop {
  0% { opacity: 0; transform: scale(0.72); }
  5% { opacity: 1; transform: scale(1.03); }
  8%, 80% { opacity: 1; transform: scale(1); }
  87%, 100% { opacity: 0; transform: scale(0.8); }
}
.scanRow {
  opacity: 1;
  animation: rowScan ${CYCLE_SEC}s ease-out infinite both;
}
@keyframes rowScan {
  0% { opacity: 0; }
  4%, 80% { opacity: 1; }
  87%, 100% { opacity: 0; }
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

/**
 * ASCII-inspired terminal frame with crisp corner '+' markers and hairline dashed border.
 */
function asciiShell(width, height, t, radius = 8) {
  const r = radius;
  return `
    <rect x="1" y="1" width="${width - 2}" height="${height - 2}" rx="${r}" fill="${t.card}" stroke="${t.border}" stroke-width="1.5"/>
    <rect x="7" y="7" width="${width - 14}" height="${height - 14}" rx="4" fill="none" stroke="${t.border}" stroke-width="1" stroke-dasharray="4 4" opacity="0.65"/>
    <text x="11" y="16" font-size="11" font-weight="700" fill="${t.squares[4]}">+</text>
    <text x="${width - 18}" y="16" font-size="11" font-weight="700" fill="${t.squares[4]}">+</text>
    <text x="11" y="${height - 9}" font-size="11" font-weight="700" fill="${t.squares[4]}">+</text>
    <text x="${width - 18}" y="${height - 9}" font-size="11" font-weight="700" fill="${t.squares[4]}">+</text>
  `;
}

function sampleBadge(x, y, t) {
  return `<text x="${x}" y="${y}" text-anchor="end" font-size="11" font-weight="700" fill="${t.squares[4]}">[sample-data]</text>`;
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
      const dayIndex = w * 7 + d;
      if (dayIndex >= 238 && dayIndex <= 255) count = 3 + ((dayIndex * 7) % 6);
      else if (w === 52 && d >= 0) count = 2 + (d % 4);
      else {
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
    stats: { commits: 412, pullRequests: 28, issues: 14, stars: 19, repos: 16, followers: 3 },
    languages: [
      { name: 'Python', size: 520000 },
      { name: 'Jupyter Notebook', size: 200000 },
      { name: 'Java', size: 140000 },
      { name: 'C++', size: 90000 },
      { name: 'Dockerfile', size: 50000 },
    ],
    calendar: { totalContributions, weeks },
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
    // Fallback cleanly to sample data
  }
  return buildSampleData(config);
}

function computeStreaks(calendar) {
  const days = [];
  for (const w of calendar?.weeks || []) {
    for (const d of w.contributionDays || []) days.push(d);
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
        longest = { length: runLen, start: runStart, end: d.date, dates: new Set(runDates) };
      }
    } else {
      runLen = 0;
      runStart = null;
      runDates = [];
    }
  }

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

  return {
    days,
    longest,
    current,
    firstDate: days[0]?.date || '',
    lastDate: days[days.length - 1]?.date || '',
  };
}

/* ---------------- CARD 1: HEADER (1280 x 420) ---------------- */
async function renderHeader(config, avatarGrid, mode) {
  const t = config.theme[mode];
  const W = 1280;
  const H = 420;

  // Left: 48x34 ASCII-art portrait inside terminal box
  const avX = 40;
  const avY = 48;
  const rowPitch = 9.6;
  const bgGlyphColor = mode === 'dark' ? '#351B1D' : '#DEC8C0';

  const asciiRows = avatarGrid
    .map((row, rIdx) => {
      const tspans = [];
      let curColor = null;
      let curStr = '';

      const flush = () => {
        if (!curStr) return;
        tspans.push(`<tspan fill="${curColor}">${escapeXml(curStr)}</tspan>`);
        curStr = '';
      };

      for (const cell of row) {
        const ch = cell.isBg ? '.' : mode === 'light' ? cell.lightChar : cell.darkChar;
        const color = cell.isBg
          ? bgGlyphColor
          : t.avatarShades[mode === 'light' ? cell.lightShade : cell.darkShade];
        if (color !== curColor) {
          flush();
          curColor = color;
        }
        curStr += ch;
      }
      flush();

      const delay = (rIdx * 0.036).toFixed(2);
      const py = (avY + 18 + rIdx * rowPitch).toFixed(1);
      return `<text class="scanRow" x="${avX + 22}" y="${py}" font-size="9.4" font-weight="700" xml:space="preserve" style="animation-delay:${delay}s">${tspans.join('')}</text>`;
    })
    .join('');

  // Right: 39x11 ASCII matrix for name (AVM)
  const gCols = 39;
  const gRows = 11;
  const colStep = 19;
  const rowStep = 19;
  const gX = 446;
  const gY = 66;
  const activePixels = layoutPixelText(config.name, gCols, gRows);
  const noiseChars = ['.', ':', '-', '+', '*', '='];

  const randEls = [];
  const nameEls = [];
  const sweepEls = [];

  for (let r = 0; r < gRows; r++) {
    for (let c = 0; c < gCols; c++) {
      const px = gX + c * colStep;
      const py = gY + r * rowStep;
      const n = seededNoise(c + 5, r + 9);
      const ch = noiseChars[Math.floor(n * noiseChars.length)];
      const randLevel = n > 0.78 ? 3 : n > 0.5 ? 2 : 1;
      const randFill = t.squares[randLevel];

      randEls.push(
        `<text class="randCh" x="${px}" y="${py}" font-size="16" font-weight="400" fill="${randFill}" style="animation-delay:${(c * 0.012).toFixed(2)}s">${escapeXml(ch)}</text>`
      );

      if (activePixels.has(`${c},${r}`)) {
        const delay = (0.55 + c * 0.032).toFixed(2);
        const sweepDelay = (c * 0.035).toFixed(2);
        const glyph = (r + c) % 2 === 0 ? '#' : '@';
        nameEls.push(
          `<text class="nameCh" x="${px}" y="${py}" font-size="17" font-weight="700" fill="${t.squares[4]}" style="animation-delay:${delay}s">${glyph}</text>`
        );
        sweepEls.push(
          `<text class="sweepCh" x="${px}" y="${py}" font-size="17" font-weight="700" fill="${t.text}" style="animation-delay:${sweepDelay}s">${glyph}</text>`
        );
      }
    }
  }

  const termHeader = `+-- [ ${config.username}@github:~ ] --------------------------------------------------------------- [ tty0 :: ASCII ] --+`;
  const roleLine = `> role     :: ${config.role}`;
  const locLine = `> location :: ${config.location}  |  @${config.username}`;
  const rampLine = `> ramp     :: [ . : - = + * # % @ ]`;

  const textForFont =
    `+.:-=+*#%@${config.name}${termHeader}${roleLine}${locLine}${rampLine}` +
    noiseChars.join('');

  const extraCss = `
    .randCh {
      opacity: 0.25;
      animation: randLoop ${CYCLE_SEC}s ease infinite both;
    }
    @keyframes randLoop {
      0%, 7% { opacity: 0.9; }
      14%, 80% { opacity: 0.24; }
      87%, 100% { opacity: 0.9; }
    }
    .nameCh {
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
    .sweepCh {
      opacity: 0;
      animation: sweepLight ${CYCLE_SEC}s ease-in-out infinite both;
    }
    @keyframes sweepLight {
      0%, 26% { opacity: 0; }
      31% { opacity: ${mode === 'dark' ? '0.65' : '0.45'}; }
      37%, 54% { opacity: 0; }
      59% { opacity: ${mode === 'dark' ? '0.65' : '0.45'}; }
      65%, 100% { opacity: 0; }
    }
  `;

  const body = `
    ${asciiShell(W, H, t, 10)}
    <text x="36" y="28" font-size="11.5" font-weight="700" fill="${t.muted}">${escapeXml(termHeader)}</text>
    <rect x="${avX}" y="${avY}" width="352" height="346" rx="6" fill="${t.cardAlt}" stroke="${t.border}" stroke-width="1"/>
    ${asciiRows}

    <rect x="424" y="${avY}" width="816" height="224" rx="6" fill="${t.cardAlt}" stroke="${t.border}" stroke-width="1"/>
    ${randEls.join('')}
    ${nameEls.join('')}
    ${sweepEls.join('')}

    <g class="fadeIn" style="animation-delay:0.45s">
      <text x="428" y="308" font-size="15.5" font-weight="700" fill="${t.text}">${escapeXml(roleLine)}</text>
      <text x="428" y="338" font-size="14" font-weight="400" fill="${t.muted}">${escapeXml(locLine)}</text>
      <text x="428" y="368" font-size="13" font-weight="400" fill="${t.squares[4]}">${escapeXml(rampLine)}</text>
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

  const startY = 104;
  const stepY = 46;
  const lineEndY = startY + (commits.length - 1) * stepY;
  const lineLen = lineEndY - startY;

  const title = `+-- [ $ git log --graph --oneline -n ${commits.length} ] --------------------------------------------------- [ ABOUT ] --+`;
  let textForFont = title + '*|()HEAD->main[]';

  const rows = commits
    .map((item, idx) => {
      const y = startY + idx * stepY;
      const hash = shortHash(`${item.message}|${item.date}|${idx}`);
      const isHead = idx === 0;
      const delay = (0.2 + idx * 0.28).toFixed(2);
      const dateTag = `[${item.date}]`;
      textForFont += hash + item.message + dateTag;

      const nodeColor = isHead ? t.squares[4] : t.squares[3 - Math.min(2, idx)];
      return `
        <g class="fadeIn" style="animation-delay:${delay}s">
          <text x="46" y="${y + 5}" font-size="16" font-weight="700" fill="${nodeColor}">*</text>
          <text x="74" y="${y + 5}" font-size="14" font-weight="700" fill="${t.squares[isHead ? 4 : 3]}">${hash}</text>
          ${
            isHead
              ? `<text x="148" y="${y + 5}" font-size="13.5" font-weight="700" fill="${t.squares[4]}">(HEAD -&gt; main)</text>`
              : ''
          }
          <text x="${isHead ? 282 : 148}" y="${y + 5}" font-size="14.5" font-weight="${isHead ? '700' : '400'}" fill="${t.text}">${escapeXml(item.message)}</text>
          <text x="1240" y="${y + 5}" text-anchor="end" font-size="13" font-weight="400" fill="${t.muted}">${escapeXml(dateTag)}</text>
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
    ${asciiShell(W, H, t, 10)}
    <text x="36" y="34" font-size="12.5" font-weight="700" fill="${t.muted}">${escapeXml(title)}</text>
    <line x1="36" y1="54" x2="1244" y2="54" stroke="${t.border}" stroke-width="1" stroke-dasharray="3 3"/>
    <line class="branchLine" x1="51" y1="${startY}" x2="51" y2="${lineEndY}" stroke="${t.squares[3]}" stroke-width="2" stroke-dasharray="4 3"/>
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
  const startY = 72;

  const title = `+-- [ $ cat ~/.config/stack.toml ] ---------------------------------------------------- [ ${tools.length} TOOLS ] --+`;
  let textForFont = title + '+[]';

  const tiles = tools
    .map((tool, idx) => {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const x = startX + col * (tileW + gap);
      const y = startY + row * (tileH + gap);
      const delay = (idx * 0.08).toFixed(2);
      textForFont += tool;

      const iconSvg = renderIconSvg(tool, t.squares[4], 28, x + (tileW - 28) / 2, y + 22);
      return `
        <g class="flipTile" style="animation-delay:${delay}s">
          <rect x="${x}" y="${y}" width="${tileW}" height="${tileH}" rx="6" fill="${t.cardAlt}" stroke="${t.border}" stroke-width="1.2"/>
          <text x="${x + 7}" y="${y + 14}" font-size="10" font-weight="700" fill="${t.squares[3]}">+</text>
          <text x="${x + tileW - 13}" y="${y + 14}" font-size="10" font-weight="700" fill="${t.squares[3]}">+</text>
          ${iconSvg}
          <text x="${x + tileW / 2}" y="${y + 82}" text-anchor="middle" font-size="12" font-weight="700" fill="${t.text}">${escapeXml(tool)}</text>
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
    ${asciiShell(W, H, t, 10)}
    <text x="39" y="34" font-size="12.5" font-weight="700" fill="${t.muted}">${escapeXml(title)}</text>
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

  const maxBlocks = 10;
  const colW = 88;
  const colGap = 22;
  const startX = 50;
  const baseY = 304;
  const blockStride = 17;

  const title = `+-- [ $ gh stats --user ${config.username} ] --+`;
  const sub = `> followers :: ${s.followers}`;
  let textForFont = title + sub + '[####]....[sample-data]+';

  const towers = metrics
    .map((m, colIdx) => {
      const valStr = formatNumber(m.value);
      textForFont += m.label + valStr;
      const activeCount =
        m.value === 0 ? 1 : Math.min(maxBlocks, Math.max(2, Math.round(Math.log10(m.value + 1) * 3.5)));
      const cx = startX + colIdx * (colW + colGap) + colW / 2;

      const slots = [];
      const blocks = [];
      const slotColor = mode === 'dark' ? '#3F2123' : '#CBB4AC';
      for (let b = 0; b < maxBlocks; b++) {
        const by = baseY - b * blockStride;
        slots.push(
          `<text x="${cx}" y="${by}" text-anchor="middle" font-size="13" font-weight="400" fill="${slotColor}">[....]</text>`
        );
        if (b < activeCount) {
          const shadeIdx =
            m.value === 0 ? 1 : Math.min(4, Math.max(1, Math.ceil(((b + 1) / activeCount) * 4)));
          const glyph = m.value === 0 ? '[----]' : '[####]';
          const delay = (colIdx * 0.14 + b * 0.045).toFixed(2);
          blocks.push(
            `<text class="dropBlock" x="${cx}" y="${by}" text-anchor="middle" font-size="13" font-weight="700" fill="${t.squares[shadeIdx]}" style="animation-delay:${delay}s">${glyph}</text>`
          );
        }
      }

      const numY = baseY - activeCount * blockStride - 6;
      const numDelay = (colIdx * 0.14 + activeCount * 0.045).toFixed(2);

      return `
        ${slots.join('')}
        ${blocks.join('')}
        <text class="fadeIn" x="${cx}" y="${numY}" text-anchor="middle" font-size="17" font-weight="700" fill="${t.text}" style="animation-delay:${numDelay}s">${escapeXml(valStr)}</text>
        <text x="${cx}" y="330" text-anchor="middle" font-size="12.5" font-weight="700" fill="${t.muted}">[${escapeXml(m.label)}]</text>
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
    ${asciiShell(W, H, t, 10)}
    <text x="32" y="34" font-size="12.5" font-weight="700" fill="${t.muted}">${escapeXml(title)}</text>
    <text x="32" y="58" font-size="12" font-weight="400" fill="${t.squares[4]}">${escapeXml(sub)}</text>
    ${data.isSample ? sampleBadge(598, 34, t) : ''}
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
      ? [t.squares[4], t.squares[3], t.squares[2], t.squares[1], '#7A5E5A']
      : [t.squares[4], t.squares[3], t.squares[2], t.squares[1], '#9E827E'];
  const glyphs = ['#', '%', '*', '+', ':'];

  const cells = [];
  slices.forEach((slice, idx) => {
    const color = palette[idx % palette.length];
    const glyph = glyphs[idx % glyphs.length];
    for (let k = 0; k < slice.pct; k++) {
      cells.push({ color, glyph });
    }
  });
  while (cells.length < 100) cells.push({ color: t.squares[0], glyph: '.' });

  const gX = 36;
  const gY = 92;
  const colPitch = 23;
  const rowPitch = 24;

  const emptyCells = [];
  const filledCells = [];
  for (let i = 0; i < 100; i++) {
    const r = Math.floor(i / 10);
    const c = i % 10;
    const x = gX + c * colPitch;
    const y = gY + r * rowPitch + 16;
    emptyCells.push(
      `<text x="${x}" y="${y}" font-size="18" font-weight="400" fill="${t.squares[0]}">.</text>`
    );
    const delay = (i * 0.014).toFixed(2);
    filledCells.push(
      `<text class="pop" x="${x}" y="${y}" font-size="18" font-weight="700" fill="${cells[i].color}" style="animation-delay:${delay}s">${cells[i].glyph}</text>`
    );
  }

  const title = `+-- [ $ cloc --percent --100-cells ] --+`;
  const sub = `> 1 glyph == 1% of codebase`;
  let textForFont = title + sub + '#%*+:.[]0123456789%[sample-data]';

  const legendItems = slices
    .map((slice, idx) => {
      const y = 112 + idx * 46;
      const color = palette[idx % palette.length];
      const glyph = glyphs[idx % glyphs.length];
      const pctText = `${slice.pct}%`;
      const barFill = Math.max(1, Math.round(slice.pct / 10));
      const barStr = `[${'#'.repeat(barFill)}${'.'.repeat(10 - barFill)}]`;
      textForFont += slice.name + pctText + barStr;
      const delay = (0.15 + idx * 0.14).toFixed(2);

      return `
        <g class="fadeIn" style="animation-delay:${delay}s">
          <text x="292" y="${y}" font-size="15" font-weight="700" fill="${color}">${glyph}</text>
          <text x="312" y="${y}" font-size="13.5" font-weight="700" fill="${t.text}">${escapeXml(slice.name)}</text>
          <text x="594" y="${y}" text-anchor="end" font-size="13.5" font-weight="700" fill="${t.muted}">${pctText}</text>
          <text x="312" y="${y + 18}" font-size="11.5" font-weight="400" fill="${color}">${barStr}</text>
        </g>
      `;
    })
    .join('');

  const body = `
    ${asciiShell(W, H, t, 10)}
    <text x="32" y="34" font-size="12.5" font-weight="700" fill="${t.muted}">${escapeXml(title)}</text>
    <text x="32" y="58" font-size="12" font-weight="400" fill="${t.squares[4]}">${escapeXml(sub)}</text>
    ${data.isSample ? sampleBadge(598, 34, t) : ''}
    <rect x="28" y="84" width="242" height="248" rx="6" fill="${t.cardAlt}" stroke="${t.border}" stroke-width="1"/>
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

  const gX = 42;
  const gY = 104;
  const colStride = 16.5;
  const rowStride = 17.5;
  const densityGlyphs = ['.', ':', '+', '*', '#'];

  const baseEls = [];
  const streakOrder = Array.from(longest.dates).sort();
  const streakIndexMap = new Map(streakOrder.map((d, i) => [d, i]));

  const monthLabels = [];
  let prevMonth = '';
  let lastLabelWeek = -10;
  const title = `+-- [ $ git-heatmap --year ] --------------------------------------------------------- [ STREAKS ] --+`;
  let textForFont =
    title +
    '.:+*#@ TOTAL CONTRIBUTIONS CURRENT STREAK LONGEST STREAK less more days day [sample-data]';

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
          `<text x="${(gX + wIdx * colStride).toFixed(1)}" y="80" font-size="11" font-weight="400" fill="${t.muted}">${m}</text>`
        );
      }
    }

    (week.contributionDays || []).forEach((day, dIdx) => {
      const px = (gX + wIdx * colStride).toFixed(1);
      const py = (gY + dIdx * rowStride).toFixed(1);
      const shadeIdx = levelToShadeIndex(day.contributionLevel, day.contributionCount);
      const fill = t.squares[shadeIdx];
      const glyph = densityGlyphs[shadeIdx];

      const emptyCellColor = mode === 'dark' ? '#422325' : '#C9B1A8';
      baseEls.push(
        `<text x="${px}" y="${py}" font-size="15" font-weight="400" fill="${emptyCellColor}">.</text>`
      );
      if (day.contributionCount > 0) {
        const delay = ((wIdx / Math.max(1, weeks.length)) * 0.85).toFixed(2);
        baseEls.push(
          `<text class="pop" x="${px}" y="${py}" font-size="15" font-weight="700" fill="${fill}" style="animation-delay:${delay}s">${glyph}</text>`
        );
      }

      if (streakIndexMap.has(day.date)) {
        const sIdx = streakIndexMap.get(day.date);
        const sDelay = (1.05 + sIdx * 0.055).toFixed(2);
        baseEls.push(
          `<text class="streakLit" x="${px}" y="${py}" font-size="15" font-weight="700" fill="${t.text}" style="animation-delay:${sDelay}s">@</text>`
        );
      }
    });
  });

  const totalStr = formatNumber(data.calendar?.totalContributions || 0);
  const totalDates = firstDate && lastDate ? `${formatShortDate(firstDate, true)} - ${formatShortDate(lastDate, true)}` : 'Past year';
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
      10% { opacity: 1; transform: scale(1.22); }
      14%, 80% { opacity: 1; transform: scale(1); }
      87%, 100% { opacity: 0; transform: scale(0.6); }
    }
  `;

  const legend = densityGlyphs
    .map((g, i) => `<text x="${814 + i * 16}" y="246" font-size="14" font-weight="700" fill="${t.squares[i]}">${g}</text>`)
    .join('');

  const metricsPanel = `
    <g transform="translate(946, 68)">
      <rect x="0" y="0" width="294" height="60" rx="6" fill="${t.cardAlt}" stroke="${t.border}" stroke-width="1"/>
      <text x="14" y="22" font-size="11" font-weight="700" fill="${t.muted}">[ TOTAL CONTRIBUTIONS ]</text>
      <text x="14" y="46" font-size="18" font-weight="700" fill="${t.text}">${escapeXml(totalStr)}</text>
      <text x="280" y="45" text-anchor="end" font-size="11" font-weight="400" fill="${t.muted}">${escapeXml(totalDates)}</text>

      <rect x="0" y="70" width="294" height="60" rx="6" fill="${t.cardAlt}" stroke="${t.border}" stroke-width="1"/>
      <text x="14" y="92" font-size="11" font-weight="700" fill="${t.muted}">[ CURRENT STREAK ]</text>
      <text x="14" y="116" font-size="18" font-weight="700" fill="${t.text}">${escapeXml(curStr)}</text>
      <text x="280" y="115" text-anchor="end" font-size="11" font-weight="400" fill="${t.muted}">${escapeXml(curDates)}</text>

      <rect x="0" y="140" width="294" height="60" rx="6" fill="${t.cardAlt}" stroke="${t.squares[4]}" stroke-width="1.2"/>
      <text x="14" y="162" font-size="11" font-weight="700" fill="${t.squares[4]}">[ LONGEST STREAK :: @ ]</text>
      <text x="14" y="186" font-size="18" font-weight="700" fill="${t.text}">${escapeXml(longStr)}</text>
      <text x="280" y="185" text-anchor="end" font-size="11" font-weight="400" fill="${t.muted}">${escapeXml(longDates)}</text>
    </g>
  `;

  const body = `
    ${asciiShell(W, H, t, 10)}
    <text x="36" y="34" font-size="12.5" font-weight="700" fill="${t.muted}">${escapeXml(title)}</text>
    ${data.isSample ? sampleBadge(1240, 56, t) : ''}
    ${monthLabels.join('')}
    ${baseEls.join('')}
    <text x="772" y="246" font-size="11" font-weight="400" fill="${t.muted}">less</text>
    ${legend}
    <text x="900" y="246" font-size="11" font-weight="400" fill="${t.muted}">more</text>
    ${metricsPanel}
  `;

  return wrapSvg({ width: W, height: H, textForFont, extraCss, body });
}

/* ---------------- CARD 7: PROJECTS (Heading + 4 Project Cards) ---------------- */
async function renderProjectsHeading(config, mode) {
  const t = config.theme[mode];
  const W = 1280;
  const H = 68;
  const title = `+== [ $ ls -la ~/projects ] ========================================================== [ 4 SELECTED ] ==+`;
  const textForFont = title;

  const body = `
    ${asciiShell(W, H, t, 8)}
    <text x="36" y="39" font-size="12.5" font-weight="700" fill="${t.text}">${escapeXml(title)}</text>
  `;

  return wrapSvg({ width: W, height: H, textForFont, body });
}

async function renderProjectCard(config, project, idx, mode) {
  const t = config.theme[mode];
  const W = 630;
  const H = 210;

  const descLines = wrapText(project.description, 56).slice(0, 2);
  const headerCmd = `./${project.name}`;
  let textForFont = `${headerCmd} [*] ${project.language} []->.:+#`;
  descLines.forEach((l) => {
    textForFont += l;
  });
  (project.tags || []).forEach((tg) => {
    textForFont += tg;
  });

  const descSvg = descLines
    .map(
      (line, i) =>
        `<text x="30" y="${88 + i * 24}" font-size="13.5" font-weight="400" fill="${t.muted}">${escapeXml(line)}</text>`
    )
    .join('');

  let tagX = 148;
  const tagsSvg = (project.tags || [])
    .slice(0, 3)
    .map((tag, tIdx) => {
      const label = `[${tag}]`;
      const tw = Math.max(48, label.length * 8 + 8);
      const tx = tagX;
      tagX += tw + 10;
      const delay = (0.2 + idx * 0.1 + tIdx * 0.08).toFixed(2);
      return `<text class="pop" x="${tx}" y="168" font-size="12" font-weight="700" fill="${t.muted}" style="animation-delay:${delay}s">${escapeXml(label)}</text>`;
    })
    .join('');

  const meterGlyphs = ['.', ':', '+', '#'];
  const accentGlyphs = meterGlyphs
    .map((g, i) => {
      const delay = (0.1 + idx * 0.1 + i * 0.08).toFixed(2);
      return `<text class="pop" x="${544 + i * 14}" y="42" font-size="14" font-weight="700" fill="${t.squares[i + 1]}" style="animation-delay:${delay}s">${g}</text>`;
    })
    .join('');

  const body = `
    ${asciiShell(W, H, t, 8)}
    ${renderIconSvg('repo', t.squares[4], 18, 30, 27)}
    <text x="56" y="42" font-size="15.5" font-weight="700" fill="${t.text}">${escapeXml(headerCmd)}</text>
    ${accentGlyphs}
    <line x1="28" y1="58" x2="602" y2="58" stroke="${t.border}" stroke-width="1" stroke-dasharray="3 3"/>
    ${descSvg}
    <text x="30" y="168" font-size="12.5" font-weight="700" fill="${t.squares[4]}">[*] ${escapeXml(project.language)}</text>
    ${tagsSvg}
  `;

  return wrapSvg({ width: W, height: H, textForFont, body });
}

/* ---------------- CARD 8: LINKS (4 buttons, 305 x 88 each) ---------------- */
async function renderLinkCard(config, link, idx, mode) {
  const t = config.theme[mode];
  const W = 305;
  const H = 88;
  const label = `[ ${link.label} ]`;
  const sub = link.sublabel.length > 22 ? link.sublabel.replace('@gmail.com', '') : link.sublabel;
  const textForFont = `${label} ${sub} ->`;
  const delay = (idx * 0.12).toFixed(2);

  const body = `
    ${asciiShell(W, H, t, 8)}
    <g class="pop" style="animation-delay:${delay}s">
      <rect x="20" y="21" width="46" height="46" rx="6" fill="${t.cardAlt}" stroke="${t.border}" stroke-width="1"/>
      ${renderIconSvg(link.icon || link.label, t.squares[4], 22, 32, 33)}
    </g>
    <text x="78" y="41" font-size="14.5" font-weight="700" fill="${t.text}">${escapeXml(label)}</text>
    <text x="78" y="61" font-size="11.5" font-weight="400" fill="${t.muted}">${escapeXml(sub)}</text>
    <text class="pop" x="276" y="42" font-size="13" font-weight="700" fill="${t.squares[4]}" style="animation-delay:${(idx * 0.12 + 0.18).toFixed(2)}s">-&gt;</text>
  `;

  return wrapSvg({ width: W, height: H, textForFont, body });
}

/* ---------------- CARD 9: FOOTER (1280 x 136) ---------------- */
async function renderFooter(config, mode) {
  const t = config.theme[mode];
  const W = 1280;
  const H = 136;

  const cmd = '$ git push origin main';
  const doneMsg = '> Everything up-to-date';
  const metaMsg = `@${config.username} :: synced every 2h via GitHub Actions`;
  const textForFont = cmd + doneMsg + metaMsg + '[#.]100%';

  const barCount = 72;
  const barX = 48;
  const barY = 72;
  const colPitch = 15.2;

  const emptyBar = [];
  const fillBar = [];
  for (let i = 0; i < barCount; i++) {
    const x = (barX + i * colPitch).toFixed(1);
    emptyBar.push(`<text x="${x}" y="${barY}" font-size="15" font-weight="400" fill="${t.squares[0]}">.</text>`);
    const shadeIdx = Math.min(4, Math.max(1, Math.ceil(((i + 1) / barCount) * 4)));
    const delay = (0.15 + i * 0.02).toFixed(2);
    fillBar.push(
      `<text class="pop" x="${x}" y="${barY}" font-size="15" font-weight="700" fill="${t.squares[shadeIdx]}" style="animation-delay:${delay}s">#</text>`
    );
  }

  const doneDelay = (0.15 + barCount * 0.02 + 0.1).toFixed(2);

  const body = `
    ${asciiShell(W, H, t, 10)}
    <text x="36" y="42" font-size="14" font-weight="700" fill="${t.text}">${escapeXml(cmd)}</text>
    <text x="34" y="${barY}" font-size="15" font-weight="700" fill="${t.muted}">[</text>
    ${emptyBar.join('')}
    ${fillBar.join('')}
    <text x="1144" y="${barY}" font-size="15" font-weight="700" fill="${t.muted}">]</text>
    <text class="fadeIn" x="1164" y="${barY}" font-size="13.5" font-weight="700" fill="${t.squares[4]}" style="animation-delay:${doneDelay}s">100%</text>
    <text class="fadeIn" x="36" y="106" font-size="13.5" font-weight="700" fill="${t.squares[4]}" style="animation-delay:${doneDelay}s">${escapeXml(doneMsg)}</text>
    <text x="1244" y="106" text-anchor="end" font-size="12" font-weight="400" fill="${t.muted}">${escapeXml(metaMsg)}</text>
  `;

  return wrapSvg({ width: W, height: H, textForFont, body });
}

/* ---------------- README GENERATOR ---------------- */
function pictureTag({ baseName, alt, width }) {
  return `<picture><source media="(prefers-color-scheme: dark)" srcset="profile/cards/${baseName}-dark.svg" /><source media="(prefers-color-scheme: light)" srcset="profile/cards/${baseName}-light.svg" /><img width="${width}" alt="${escapeXml(alt)}" src="profile/cards/${baseName}-light.svg" /></picture>`;
}

function buildReadme(config) {
  const projectLinks = config.projects.slice(0, 4).map((p, idx) => {
    const pic = pictureTag({
      baseName: `project-${idx + 1}`,
      alt: `${p.name} — ${p.description}`,
      width: '49%',
    });
    return `<a href="${escapeXml(p.url)}">${pic}</a>`;
  });

  const socialLinks = config.links.slice(0, 4).map((l, idx) => {
    const pic = pictureTag({
      baseName: `link-${idx + 1}`,
      alt: `${l.label}: ${l.sublabel}`,
      width: '23%',
    });
    return `<a href="${escapeXml(l.url)}">${pic}</a>`;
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

${socialLinks.join('\n')}

${pictureTag({ baseName: 'footer', alt: 'git push origin main — Everything up-to-date', width: '100%' })}

</div>
`;
}

async function main() {
  const config = JSON.parse(await fs.readFile(CONFIG_PATH, 'utf8'));
  const data = await loadGithubData(config);
  const avatarPath = path.resolve(ROOT_DIR, config.avatar);
  const avatarGrid = await buildAvatarGrid(avatarPath, config.avatarCrop, 48, 34);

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

  console.log(`Rendered ${outputs.length} ASCII SVG cards to profile/cards/ and updated README.md (sample=${data.isSample}).`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
