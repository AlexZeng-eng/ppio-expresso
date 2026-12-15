#!/usr/bin/env node

/**
 * PPIO 产业政策信息流 — Monthly renderer
 *
 * Input:  data/monthly-<YYYY-MM>.json
 * Output: monthly.html (current month)
 *
 * The daily site's styles live inline in index.html; this script reuses the
 * same <style> blocks so the monthly page stays visually consistent.
 */

import { readFileSync, writeFileSync, existsSync, readdirSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');

function esc(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function loadJSON(path) {
  return JSON.parse(readFileSync(path, 'utf-8'));
}

function latestMonthlyFile() {
  const dir = resolve(ROOT, 'data');
  const files = readdirSync(dir)
    .filter((f) => /^monthly-\d{4}-\d{2}\.json$/.test(f))
    .sort();
  return files.length ? resolve(dir, files[files.length - 1]) : null;
}

function extractStyles() {
  const indexHtml = readFileSync(resolve(ROOT, 'index.html'), 'utf-8');
  const blocks = [...indexHtml.matchAll(/<style>([\s\S]*?)<\/style>/g)].map((m) => m[1]);
  return blocks.join('\n');
}

const MONTHLY_CSS = `
  .monthly-hero { margin: 1.5rem 0 1.2rem; padding-bottom: 1rem; border-bottom: 2px solid var(--ink); }
  .monthly-kicker { display: block; font-family: var(--mono); font-size: 0.72rem; letter-spacing: 0.1em; text-transform: uppercase; color: var(--ink-mute); margin-bottom: 0.45rem; }
  .monthly-hero h1 { font-family: var(--sans); font-size: clamp(1.7rem, 3.2vw, 2.4rem); line-height: 1.15; letter-spacing: -0.03em; margin: 0 0 0.55rem; max-width: 820px; }
  .monthly-meta { font-family: var(--mono); font-size: 0.74rem; color: var(--ink-mute); margin: 0; }
  .monthly-signals { display: flex; flex-wrap: wrap; align-items: center; gap: 0.45rem; margin: 0.8rem 0 1rem; }
  .monthly-signal-label { font-family: var(--mono); font-size: 0.7rem; letter-spacing: 0.05em; color: var(--ink-mute); margin-right: 0.15rem; }
  .monthly-signal-stat { display: inline-flex; align-items: center; gap: 0.28rem; padding: 0.2rem 0.45rem; border: 1px solid var(--rule); background: var(--bg); font-family: var(--mono); font-size: 0.7rem; color: var(--ink-soft); }
  .monthly-signal-stat strong { color: var(--ink); }
  .monthly-section { margin-top: 2.2rem; padding-top: 1.1rem; border-top: 2px solid var(--ink); }
  .monthly-section-title { font-family: var(--mono); font-size: 0.85rem; letter-spacing: 0.1em; text-transform: uppercase; color: var(--ink); margin: 0 0 0.8rem; display: flex; align-items: baseline; gap: 0.6rem; flex-wrap: wrap; }
  .monthly-count { font-family: var(--sans); font-size: 0.78rem; letter-spacing: 0; text-transform: none; color: var(--ink-mute); }
  .monthly-deep { font-family: var(--mono); font-size: 0.64rem; color: var(--ink-mute); border: 1px solid var(--rule); padding: 0.05rem 0.3rem; margin-left: 0.15rem; }
  .monthly-card-excerpt { margin: 0.25rem 0 0; }
  .monthly-related { margin: 0.45rem 0 0; font-family: var(--mono); font-size: 0.7rem; color: var(--ink-mute); line-height: 1.5; }
  .monthly-related a { color: var(--ink-soft); text-decoration: none; border-bottom: 1px dotted var(--rule); }
  .monthly-related a:hover { color: var(--link); border-bottom-color: var(--link); }
  .monthly-related .sep { margin: 0 0.35rem; color: var(--rule); }
  .monthly-speed-note { font-family: var(--sans); font-size: 0.78rem; color: var(--ink-mute); margin: -0.35rem 0 0.8rem; }
  .monthly-speed-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 0.8rem; }
  .monthly-speed-card { border: 1px solid var(--rule); background: var(--bg); padding: 0.85rem 0.95rem; }
  .monthly-speed-card h4 { font-family: var(--mono); font-size: 0.7rem; letter-spacing: 0.05em; text-transform: uppercase; margin: 0 0 0.5rem; color: var(--ink); }
  .monthly-speed-card ul { margin: 0; padding-left: 1.05rem; }
  .monthly-speed-card li { font-family: var(--sans); font-size: 0.82rem; line-height: 1.55; color: var(--ink-soft); margin-bottom: 0.32rem; }
  .monthly-speed-card li:last-child { margin-bottom: 0; }
  .monthly-speed-card.positive { border-left: 4px solid #2f6f3a; }
  .monthly-speed-card.risk { border-left: 4px solid #a13d2b; }
  .monthly-speed-card.watch { border-left: 4px solid #a2781a; }
  .monthly-speed-card.action { border-left: 4px solid #2e5c8a; }
  .monthly-competitor-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 0.8rem; }
  .monthly-competitor-card { border: 1px solid var(--rule); background: var(--bg); padding: 0.85rem 0.95rem; }
  .monthly-competitor-card h4 { font-family: var(--mono); font-size: 0.8rem; margin: 0 0 0.15rem; color: var(--ink); }
  .monthly-competitor-meta { font-family: var(--mono); font-size: 0.66rem; color: var(--ink-mute); margin: 0 0 0.4rem; }
  .monthly-competitor-card p { font-family: var(--sans); font-size: 0.82rem; line-height: 1.55; color: var(--ink-soft); margin: 0; }
  .monthly-footer { margin-top: 2.6rem; padding-top: 1.1rem; border-top: 1px dotted var(--rule); font-family: var(--mono); font-size: 0.75rem; color: var(--ink-mute); text-align: center; line-height: 1.8; }
  .monthly-footer a { color: var(--ink-soft); text-decoration: none; border-bottom: 1px dotted var(--rule); }
  .monthly-footer a:hover { color: var(--link); border-bottom-color: var(--link); }
  @media (max-width: 640px) {
    .monthly-speed-grid { grid-template-columns: 1fr; }
    .monthly-hero h1 { font-size: 1.55rem; }
  }
`;

function signalChip(emoji, label, tip) {
  return `<span class="signal-chip" data-tip="${esc(tip || label)}" aria-label="${esc(label)}">${esc(emoji)}</span>`;
}

function buildTabs(items) {
  const categories = ['政策', '竞品', '监管', '资本', '海外', '技术', '治理'];
  const counts = Object.fromEntries(categories.map((c) => [c, items.filter((i) => i.category === c).length]));
  const buttons = [
    `<button class="tab is-active" data-tab="all" role="tab" aria-selected="true">全部 <span class="tab-count">${items.length}</span></button>`,
    ...categories.map(
      (c) => `<button class="tab" data-tab="${esc(c)}" role="tab" aria-selected="false">${esc(c)} <span class="tab-count">${counts[c]}</span></button>`
    ),
  ];
  return `<nav class="feed-tabs monthly-tabs" role="tablist" aria-label="按分类筛选">${buttons.join('\n')}</nav>`;
}

function buildSignalOverview(data) {
  const counts = {};
  const labels = data.signal_labels || {};
  for (const item of data.items || []) {
    for (const s of item.signals || []) counts[s] = (counts[s] || 0) + 1;
  }
  const stats = Object.keys(labels)
    .map((emoji) => {
      const label = labels[emoji];
      return `<span class="monthly-signal-stat">${signalChip(emoji, label, label)} ${esc(label)} <strong>${counts[emoji] || 0}</strong></span>`;
    })
    .join('');
  return `<div class="monthly-signals" aria-label="本月信号概览"><span class="monthly-signal-label">本月信号</span>${stats}</div>`;
}

function buildCard(item, index, data) {
  const labels = data.signal_labels || {};
  const chips = (item.signals || [])
    .map((s) => signalChip(s, labels[s] || s, labels[s] || s))
    .join('');
  const ppio = item.ppio_signal
    ? `<details class="ppio-signal">
        <summary>PPIO 信号</summary>
        <p><strong>🟢 利好信号：</strong>${esc(item.ppio_signal.positive)}</p>
        <p><strong>🔴 风险信号：</strong>${esc(item.ppio_signal.risk)}</p>
        <p><strong>🟡 待观察：</strong>${esc(item.ppio_signal.watch)}</p>
        <p><strong>📋 行动建议：</strong>${esc(item.ppio_signal.action)}</p>
      </details>`
    : '';
  const related = (item.related || []).length
    ? `<p class="monthly-related">相关：${(item.related || [])
        .map((r) => `<a href="${esc(r.url)}" target="_blank" rel="noopener">${esc(r.label)}</a>`)
        .join('<span class="sep">·</span>')}</p>`
    : '';
  const deep = item.deep ? '<span class="monthly-deep">深度</span>' : '';
  const excerpt = `<p class="card-excerpt monthly-card-excerpt">${esc(item.summary)}</p>`;

  return `<li class="feed-card" data-deep="${item.deep ? 'true' : 'false'}" data-tags="${esc(item.category)}">
        <div class="card-header">
          <span class="card-source">${esc(item.source)}</span>
          <span class="card-sep">·</span>
          <time class="card-date">${esc(item.date)}</time>
          <span class="card-sep">·</span>
          <span class="card-cat">${esc(item.category)}</span>
          ${deep}
          <span class="signal-chips">${chips}</span>
          <span class="card-rank">#${String(index + 1).padStart(2, '0')}</span>
        </div>
        <h2 class="card-title">
          <a href="${esc(item.url)}" target="_blank" rel="noopener">${esc(item.title)}</a>
        </h2>
        ${excerpt}
        ${ppio}
        ${related}
      </li>`;
}

function buildSpeedRead(data) {
  const quadrants = [
    ['positive', '🟢 利好信号', data.speed_read?.positive || []],
    ['risk', '🔴 风险信号', data.speed_read?.risk || []],
    ['watch', '🟡 待观察', data.speed_read?.watch || []],
    ['action', '📋 行动建议', data.speed_read?.action || []],
  ];
  const cards = quadrants
    .map(
      ([kind, title, bullets]) => `<div class="monthly-speed-card ${kind}">
        <h4>${title}</h4>
        <ul>${bullets.map((b) => `<li>${esc(b)}</li>`).join('')}</ul>
      </div>`
    )
    .join('');
  return `<section class="monthly-section">
    <h2 class="monthly-section-title">PPIO 信号速读 <span class="monthly-count">仅 lane:attend 条目</span></h2>
    <p class="monthly-speed-note">本月重点条目中的深度处理部分；lane:silent 条目保留在上方要闻区，不进入速读。</p>
    <div class="monthly-speed-grid">${cards}</div>
  </section>`;
}

function buildCompetitors(data) {
  const cards = (data.competitor_updates || [])
    .map(
      (c) => `<article class="monthly-competitor-card">
        <h4>${esc(c.name)}</h4>
        <p class="monthly-competitor-meta">${esc(c.meta || '')}</p>
        <p>${esc(c.summary)}</p>
      </article>`
    )
    .join('');
  return `<section class="monthly-section">
    <h2 class="monthly-section-title">竞品档案更新 <span class="monthly-count">${(data.competitor_updates || []).length} 条</span></h2>
    <div class="monthly-competitor-grid">${cards}</div>
  </section>`;
}

function render(data, styles) {
  const items = data.items || [];
  const deepCount = items.filter((i) => i.deep).length;
  const html = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(data.title)}</title>
<meta name="description" content="${esc(data.mainline)}">
<link rel="stylesheet" href="reader.css">
<style>${styles}${MONTHLY_CSS}</style>
</head>
<body class="feed-page monthly-page">
<header class="page-header">
  <span class="brand">PPIO 产业政策信息流</span>
  <span class="header-meta">${esc(data.id)} 月报</span>
  <nav class="header-nav" aria-label="导航">
    <a href="index.html">今日</a>
    <a href="monthly.html" aria-current="page">月报</a>
    <a href="archive.html">日报存档 →</a>
    <a href="manage.html">管理</a>
  </nav>
</header>
<main class="feed">
  <section class="monthly-hero">
    <span class="monthly-kicker">PPIO 产业政策信息流 · Monthly</span>
    <h1>${esc(data.hero_title || data.title)}</h1>
    <p class="monthly-meta">覆盖 ${esc(data.period)} · 更新 ${esc(data.updated_at)} · 数据来自 12 月日报与公开来源</p>
  </section>
  <p class="speed-read-mainline"><strong>本月主线：</strong>${esc(data.mainline)}</p>
  ${buildSignalOverview(data)}
  ${buildTabs(items)}
  <section class="monthly-section">
    <h2 class="monthly-section-title">本月重点 <span class="monthly-count">${items.length} 条 · 深度 ${deepCount} 条</span></h2>
    <ol class="feed-list">
      ${items.map((item, i) => buildCard(item, i, data)).join('\n')}
    </ol>
  </section>
  ${buildSpeedRead(data)}
  ${buildCompetitors(data)}
  <div class="monthly-footer">
    <a href="archive.html">日报存档 →</a> · <a href="index.html">今日信息流 →</a> · <a href="manage.html">管理</a><br>
    月报不替代日报；日报与数据见 <a href="https://github.com/AlexZeng-eng/ppio-expresso" target="_blank" rel="noopener">GitHub 仓库</a>。
  </div>
</main>
<script>
  (function () {
    const tabs = document.querySelectorAll('.monthly-tabs .tab');
    const rows = document.querySelectorAll('.feed-card');
    tabs.forEach((tab) => {
      tab.addEventListener('click', () => {
        tabs.forEach((t) => { t.classList.remove('is-active'); t.setAttribute('aria-selected', 'false'); });
        tab.classList.add('is-active');
        tab.setAttribute('aria-selected', 'true');
        const tag = tab.dataset.tab;
        rows.forEach((row) => {
          if (tag === 'all') row.classList.remove('is-tab-hidden');
          else row.classList.toggle('is-tab-hidden', !(row.dataset.tags || '').split(/\\s+/).includes(tag));
        });
      });
    });
  })();
</script>
</body>
</html>`;
  return html;
}

function main() {
  const arg = process.argv.find((a) => a.startsWith('--data='));
  const dataPath = arg ? resolve(ROOT, arg.slice('--data='.length)) : latestMonthlyFile();
  if (!dataPath || !existsSync(dataPath)) {
    console.error('Monthly data not found. Use --data=data/monthly-YYYY-MM.json');
    process.exit(1);
  }
  const data = loadJSON(dataPath);
  const styles = extractStyles();
  const html = render(data, styles);
  const out = resolve(ROOT, 'monthly.html');
  writeFileSync(out, html, 'utf-8');
  const deep = (data.items || []).filter((i) => i.deep).length;
  console.log(`✓ Rendered monthly.html (${html.length} chars) from ${dataPath}`);
  console.log(`  ${data.items?.length || 0} items · ${deep} deep · ${data.competitor_updates?.length || 0} competitor updates`);
}

main();
