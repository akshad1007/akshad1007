import fs from 'node:fs/promises';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const CARDS_DIR = path.join(__dirname, 'cards');
const CONFIG_PATH = path.join(__dirname, 'config.json');

export async function validateAllSvgs() {
  const files = (await fs.readdir(CARDS_DIR)).filter((f) => f.endsWith('.svg'));
  if (files.length === 0) {
    throw new Error('No SVG files found in profile/cards/. Run `node profile/render.mjs` first.');
  }
  for (const file of files) {
    const svg = await fs.readFile(path.join(CARDS_DIR, file), 'utf8');
    if (!svg.startsWith('<?xml') || !svg.includes('<svg') || !svg.trim().endsWith('</svg>')) {
      throw new Error(`Invalid SVG envelope in ${file}`);
    }
    if (/<script/i.test(svg)) {
      throw new Error(`Disallowed <script> tag in ${file}`);
    }
    const withoutXmlns = svg.replace(/xmlns="http:\/\/www\.w3\.org\/2000\/svg"/g, '');
    if (/https?:\/\//i.test(withoutXmlns)) {
      throw new Error(`Disallowed external URL in ${file}`);
    }
    if (/:hover/i.test(svg)) {
      throw new Error(`Disallowed :hover rule in ${file}`);
    }
  }
  return files;
}

function buildPreviewHtml(config) {
  const renderBlock = (mode) => {
    const bg = mode === 'dark' ? '#0d1117' : '#ffffff';
    const border = mode === 'dark' ? '#30363d' : '#d0d7de';
    const fg = mode === 'dark' ? '#e6edf3' : '#1f2328';
    const muted = mode === 'dark' ? '#8b949e' : '#656d76';

    const projects = config.projects.slice(0, 4);
    const links = config.links.slice(0, 4);

    return `
      <section class="pane" style="background:${bg};color:${fg};border-color:${border};">
        <div class="pane-head" style="border-color:${border};color:${muted};">
          <span>GitHub README Preview — <strong>${mode.toUpperCase()}</strong> mode (896px GitHub width)</span>
          <span>@${config.username}</span>
        </div>
        <div class="readme-col">
          <img class="full" src="/cards/header-${mode}.svg" alt="Header (${mode})" />
          <img class="full" src="/cards/about-${mode}.svg" alt="About (${mode})" />
          <img class="full" src="/cards/stack-${mode}.svg" alt="Stack (${mode})" />
          <div class="row-2">
            <img class="half" src="/cards/stats-${mode}.svg" alt="Stats (${mode})" />
            <img class="half" src="/cards/languages-${mode}.svg" alt="Languages (${mode})" />
          </div>
          <img class="full" src="/cards/streak-${mode}.svg" alt="Streak (${mode})" />
          <img class="full" src="/cards/projects-heading-${mode}.svg" alt="Projects heading (${mode})" />
          <div class="row-2">
            <a href="${projects[0].url}" target="_blank" rel="noreferrer"><img class="half-link" src="/cards/project-1-${mode}.svg" alt="${projects[0].name}" /></a>
            <a href="${projects[1].url}" target="_blank" rel="noreferrer"><img class="half-link" src="/cards/project-2-${mode}.svg" alt="${projects[1].name}" /></a>
          </div>
          <div class="row-2">
            <a href="${projects[2].url}" target="_blank" rel="noreferrer"><img class="half-link" src="/cards/project-3-${mode}.svg" alt="${projects[2].name}" /></a>
            <a href="${projects[3].url}" target="_blank" rel="noreferrer"><img class="half-link" src="/cards/project-4-${mode}.svg" alt="${projects[3].name}" /></a>
          </div>
          <div class="row-4">
            ${links
              .map(
                (l, i) =>
                  `<a href="${l.url}" target="_blank" rel="noreferrer"><img class="quarter-link" src="/cards/link-${i + 1}-${mode}.svg" alt="${l.label}" /></a>`
              )
              .join('')}
          </div>
          <img class="full" src="/cards/footer-${mode}.svg" alt="Footer (${mode})" />
        </div>
      </section>
    `;
  };

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>GitHub Profile Cards Preview — ${config.name} (@${config.username})</title>
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 24px 16px 48px;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Helvetica, Arial, sans-serif;
      background: #161b22;
      color: #e6edf3;
    }
    .toolbar {
      max-width: 960px;
      margin: 0 auto 20px;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
    }
    .toolbar h1 {
      font-size: 16px;
      margin: 0;
      font-weight: 600;
    }
    .tabs {
      display: flex;
      gap: 8px;
    }
    button {
      cursor: pointer;
      border: 1px solid #30363d;
      background: #21262d;
      color: #e6edf3;
      padding: 7px 14px;
      border-radius: 8px;
      font-size: 13px;
      font-weight: 600;
    }
    button.active {
      background: #e1141a;
      border-color: #e1141a;
      color: #ffffff;
    }
    .panes {
      display: flex;
      flex-direction: column;
      gap: 28px;
      align-items: center;
    }
    .pane {
      width: 100%;
      max-width: 960px;
      border: 1px solid;
      border-radius: 12px;
      padding: 20px 32px 32px;
    }
    .pane-head {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding-bottom: 14px;
      margin-bottom: 18px;
      border-bottom: 1px solid;
      font-size: 13px;
    }
    .readme-col {
      width: 100%;
      max-width: 896px;
      margin: 0 auto;
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .full { width: 100%; display: block; }
    .row-2 {
      display: flex;
      justify-content: space-between;
      gap: 2%;
    }
    .half { width: 49%; display: block; }
    .row-2 a { width: 49%; display: block; }
    .half-link { width: 100%; display: block; }
    .row-4 {
      display: flex;
      justify-content: space-between;
      gap: 2.66%;
    }
    .row-4 a { width: 23%; display: block; }
    .quarter-link { width: 100%; display: block; }
    .hidden { display: none; }
  </style>
</head>
<body>
  <div class="toolbar">
    <h1>Profile Cards Local Preview · ${config.name} (@${config.username})</h1>
    <div class="tabs">
      <button id="btn-both" class="active" onclick="setMode('both')">Dark + Light</button>
      <button id="btn-dark" onclick="setMode('dark')">Dark Only</button>
      <button id="btn-light" onclick="setMode('light')">Light Only</button>
    </div>
  </div>
  <div class="panes">
    <div id="wrap-dark" style="width:100%;display:flex;justify-content:center;">${renderBlock('dark')}</div>
    <div id="wrap-light" style="width:100%;display:flex;justify-content:center;">${renderBlock('light')}</div>
  </div>
  <script>
    function setMode(m) {
      document.getElementById('wrap-dark').style.display = (m === 'both' || m === 'dark') ? 'flex' : 'none';
      document.getElementById('wrap-light').style.display = (m === 'both' || m === 'light') ? 'flex' : 'none';
      ['both','dark','light'].forEach(k => {
        document.getElementById('btn-' + k).classList.toggle('active', k === m);
      });
    }
  </script>
</body>
</html>`;
}

async function main() {
  const files = await validateAllSvgs();
  console.log(`Validated ${files.length} SVG cards.`);

  if (process.argv.includes('--check-only')) {
    return;
  }

  const config = JSON.parse(await fs.readFile(CONFIG_PATH, 'utf8'));
  const html = buildPreviewHtml(config);
  const port = Number(process.env.PORT || 4173);

  const server = http.createServer(async (req, res) => {
    const urlPath = (req.url || '/').split('?')[0];
    if (urlPath === '/' || urlPath === '/index.html') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(html);
      return;
    }
    if (urlPath.startsWith('/cards/')) {
      const safeName = path.basename(urlPath);
      const filePath = path.join(CARDS_DIR, safeName);
      try {
        const data = await fs.readFile(filePath);
        res.writeHead(200, { 'Content-Type': 'image/svg+xml; charset=utf-8' });
        res.end(data);
        return;
      } catch {
        res.writeHead(404);
        res.end('Not found');
        return;
      }
    }
    res.writeHead(404);
    res.end('Not found');
  });

  server.listen(port, '127.0.0.1', () => {
    console.log(`Preview server running at http://localhost:${port}`);
  });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
