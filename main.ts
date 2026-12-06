// Launch Radar — main.ts
// Builds the token-launch radar dashboard from a real DexScreener snapshot.
// Reads data/launches.json + data/protocols.json, renders three static pages
// (board, protocol detail, filtered view) plus their assets into out/.
// Stdlib only. No network. Fully deterministic: same data in, same files out.

import { readFileSync, writeFileSync, mkdirSync, copyFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = dirname(fileURLToPath(import.meta.url));
const OUT = process.env.MAKEFUN_OUTPUT_DIR || join(ROOT, 'out');

type Launch = {
  address: string; symbol: string; name: string; description: string;
  dex: string; pairAddress: string; priceUsd: number | null;
  marketCap: number; liquidityUsd: number | null;
  volume24: number; volume6: number; volume1: number;
  buys24: number; sells24: number; buys1: number; sells1: number;
  change24: number | null; change6: number | null; change1: number | null; change5m: number | null;
  createdAt: number; ageMin: number; buyShare: number; volMcap: number;
  score: number; scoreParts: Record<string, number>;
  flags: string[]; graduated: boolean; pairs: number; rank: number;
};

type Meta = {
  source: string; chain: string; fetchedAt: string; count: number;
  totalVolume24: number; totalMarketCap: number; avgScore: number;
  flagged: number; graduated: number;
};

type Protocol = {
  dex: string; description: string; launches: number; share: number;
  volume24: number; marketCap: number; avgScore: number;
};

function loadJson<T>(path: string): T {
  return JSON.parse(readFileSync(path, 'utf8')) as T;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function fmtUsd(n: number): string {
  if (n >= 1_000_000) return '$' + (n / 1_000_000).toFixed(2) + 'M';
  if (n >= 10_000) return '$' + Math.round(n).toLocaleString('en-US');
  if (n >= 100) return '$' + n.toFixed(0);
  return '$' + n.toFixed(2);
}

function fmtUsdFull(n: number): string {
  return '$' + Math.round(n).toLocaleString('en-US');
}

function fmtPrice(p: number | null): string {
  const n = typeof p === 'number' ? p : Number(p);
  if (p === null || p === undefined || Number.isNaN(n)) return '—';
  if (n === 0) return '$0';
  if (n < 0.000001) return '$' + n.toExponential(2);
  if (n < 0.01) return '$' + n.toFixed(6);
  return '$' + n.toFixed(4);
}

function fmtAge(min: number): string {
  if (min < 60) return min + 'm';
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (h < 48) return h + 'h ' + String(m).padStart(2, '0') + 'm';
  return Math.floor(h / 24) + 'd ' + (h % 24) + 'h';
}

function fmtPct(v: number | null): string {
  if (v === null || v === undefined || Number.isNaN(v)) return '—';
  const sign = v > 0 ? '+' : '';
  return sign + v.toFixed(1) + '%';
}

function pctClass(v: number | null): string {
  if (v === null || v === undefined || Number.isNaN(v)) return 'mut';
  return v >= 0 ? 'up' : 'dn';
}

function scoreBand(score: number): { label: string; cls: string } {
  if (score >= 70) return { label: 'LOW RISK', cls: 'b-low' };
  if (score >= 55) return { label: 'WATCH', cls: 'b-watch' };
  return { label: 'HIGH RISK', cls: 'b-high' };
}

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function flagChips(flags: string[]): string {
  const cls: Record<string, string> = {
    'FRESH': 'f-fresh', 'LOW LIQ': 'f-liq', 'SELL HEAVY': 'f-sell',
    'VOL SPIKE': 'f-vol', 'PUMP': 'f-pump', 'DUMP': 'f-dump', 'GRADUATED': 'f-grad',
  };
  return flags.map((f) => `<span class="flag ${cls[f] || ''}">${f}</span>`).join('');
}

function buySellBar(buys: number, sells: number): string {
  const total = buys + sells;
  const pct = total === 0 ? 50 : Math.round((buys / total) * 100);
  return `<div class="bsbar" title="${buys} buys / ${sells} sells"><i style="width:${pct}%"></i><span>${pct}% buy</span></div>`;
}

function scoreGauge(score: number): string {
  const band = scoreBand(score);
  return `<div class="score"><b class="${band.cls}">${score}</b><div class="gauge"><i class="${band.cls}" style="width:${score}%"></i></div><span class="${band.cls}">${band.label}</span></div>`;
}

function launchRow(l: Launch): string {
  const liq = l.liquidityUsd === null ? '<span class="mut">bonding</span>' : fmtUsd(l.liquidityUsd);
  return `<tr data-symbol="${esc(l.symbol.toLowerCase())}" data-name="${esc(l.name.toLowerCase())}" data-score="${l.score}" data-flags="${l.flags.join(' ')}" data-dex="${l.dex}">
    <td class="num">${l.rank}</td>
    <td class="tok"><a class="tlink" href="protocol.html#${esc(l.symbol.toLowerCase())}"><b>${esc(l.symbol)}</b><span>${esc(l.name)}</span></a></td>
    <td class="num">${fmtAge(l.ageMin)}</td>
    <td class="num">${fmtPrice(l.priceUsd)}</td>
    <td class="num">${fmtUsd(l.marketCap)}</td>
    <td class="num">${liq}</td>
    <td class="num">${fmtUsd(l.volume24)}</td>
    <td>${buySellBar(l.buys24, l.sells24)}</td>
    <td class="num ${pctClass(l.change24)}">${fmtPct(l.change24)}</td>
    <td>${scoreGauge(l.score)}</td>
    <td class="flags">${flagChips(l.flags)}</td>
  </tr>`;
}

function statStrip(meta: Meta): string {
  const items: Array<[string, string, string]> = [
    ['LAUNCHES TRACKED', String(meta.count), 'Solana · last 24 h'],
    ['24H VOLUME', fmtUsdFull(meta.totalVolume24), 'across all tracked pairs'],
    ['TOTAL MCAP', fmtUsdFull(meta.totalMarketCap), 'of tracked launches'],
    ['AVG RISK SCORE', String(meta.avgScore), '0–100 · higher is safer'],
    ['FLAGGED', String(meta.flagged), 'low-liq / sell-heavy / spike'],
    ['GRADUATED', String(meta.graduated), 'migrated to Raydium'],
  ];
  return items.map(([label, value, sub]) =>
    `<div class="stat"><span>${label}</span><b>${value}</b><i>${sub}</i></div>`).join('');
}

function radarBlips(launches: Launch[]): string {
  const rand = mulberry32(20261206);
  const blips = launches.map((l) => {
    const angle = Math.round(rand() * 360);
    const radius = Math.min(96, 12 + Math.min(l.ageMin, 300) / 300 * 84);
    const color = l.score >= 70 ? '#2bffa3' : l.score >= 55 ? '#ffb224' : '#ff5252';
    return { symbol: l.symbol, angle, radius, color, score: l.score, ageMin: l.ageMin, volume24: l.volume24 };
  });
  return JSON.stringify(blips);
}

function protoRows(protocols: Protocol[]): string {
  return protocols.map((p) => {
    const bar = Math.round(p.share * 100);
    return `<tr>
      <td class="tok"><b>${esc(p.dex.toUpperCase())}</b><span>${esc(p.description)}</span></td>
      <td class="num">${p.launches}</td>
      <td><div class="sharebar"><i style="width:${bar}%"></i><span>${bar}%</span></div></td>
      <td class="num">${fmtUsd(p.volume24)}</td>
      <td class="num">${fmtUsd(p.marketCap)}</td>
      <td class="num">${p.avgScore}</td>
    </tr>`;
  }).join('');
}

// Slim four-column version for the board's side card: name, count, share, volume.
function protoRowsSlim(protocols: Protocol[]): string {
  return protocols.map((p) => {
    const bar = Math.round(p.share * 100);
    return `<tr>
      <td class="tok"><b>${esc(p.dex.toUpperCase())}</b></td>
      <td class="num">${p.launches}</td>
      <td><div class="sharebar"><i style="width:${bar}%"></i><span>${bar}%</span></div></td>
      <td class="num">${fmtUsd(p.volume24)}</td>
    </tr>`;
  }).join('');
}

function main(): void {
  const launchesData = loadJson<{ meta: Meta; launches: Launch[] }>(join(ROOT, 'data', 'launches.json'));
  const protoData = loadJson<{ meta: { fetchedAt: string }; protocols: Protocol[] }>(join(ROOT, 'data', 'protocols.json'));
  const { meta, launches } = launchesData;
  const protocols = protoData.protocols;
  mkdirSync(OUT, { recursive: true });

  const readTpl = (name: string): string => readFileSync(join(ROOT, 'dashboard', name), 'utf8');
  const dataJson = JSON.stringify({ meta, launches });
  const stamp = meta.fetchedAt.replace('T', ' ').replace('Z', ' UTC');

  // ---- Board: index.html ----
  const hot = [...launches].sort((a, b) => b.volume24 - a.volume24).slice(0, 5);
  const hotRows = hot.map((l, i) => {
    const share = Math.round((l.volume24 / meta.totalVolume24) * 100);
    return `<div class="hotrow"><span class="hn">${i + 1}</span><b>${esc(l.symbol)}</b><div class="hotbar"><i style="width:${Math.max(4, share)}%"></i></div><span class="num">${fmtUsd(l.volume24)}</span><span class="num ${pctClass(l.change24)}">${fmtPct(l.change24)}</span></div>`;
  }).join('');
  const board = readTpl('board.html')
    .replaceAll('%%STAMP%%', stamp)
    .replaceAll('%%STATS%%', statStrip(meta))
    .replaceAll('%%HOT%%', hotRows)
    .replaceAll('%%PROTO_ROWS%%', protoRows(protocols))
    .replaceAll('%%PROTO_ROWS_SLIM%%', protoRowsSlim(protocols))
    .replaceAll('%%ROWS%%', launches.map(launchRow).join('\n'))
    .replaceAll('%%COUNT%%', String(launches.length))
    .replaceAll('%%RADAR%%', radarBlips(launches))
    .replaceAll('%%DATA_JSON%%', dataJson);
  writeFileSync(join(OUT, 'index.html'), board);

  // ---- Protocol detail: protocol.html (pumpswap leads the snapshot) ----
  const lead = protocols[0];
  const leadLaunches = launches.filter((l) => l.dex === lead.dex);
  const leadVol = leadLaunches.reduce((s, l) => s + l.volume24, 0);
  const leadAvg = Math.round((leadLaunches.reduce((s, l) => s + l.score, 0) / Math.max(1, leadLaunches.length)) * 10) / 10;
  const protocol = readTpl('protocol.html')
    .replaceAll('%%STAMP%%', stamp)
    .replaceAll('%%DEX%%', lead.dex.toUpperCase())
    .replaceAll('%%DEX_DESC%%', esc(lead.description))
    .replaceAll('%%P_LAUNCHES%%', String(leadLaunches.length))
    .replaceAll('%%P_SHARE%%', Math.round(lead.share * 100) + '%')
    .replaceAll('%%P_VOL%%', fmtUsdFull(leadVol))
    .replaceAll('%%P_SCORE%%', String(leadAvg))
    .replaceAll('%%PROTO_ROWS%%', protoRows(protocols))
    .replaceAll('%%ROWS%%', leadLaunches.map(launchRow).join('\n'))
    .replaceAll('%%COUNT%%', String(leadLaunches.length))
    .replaceAll('%%DATA_JSON%%', dataJson);
  writeFileSync(join(OUT, 'protocol.html'), protocol);

  // ---- Filtered view: filtered.html (risk score >= 65) ----
  const filtered = launches.filter((l) => l.score >= 65);
  const filteredPage = readTpl('filtered.html')
    .replaceAll('%%STAMP%%', stamp)
    .replaceAll('%%F_COUNT%%', String(filtered.length))
    .replaceAll('%%T_COUNT%%', String(launches.length))
    .replaceAll('%%F_VOL%%', fmtUsdFull(filtered.reduce((s, l) => s + l.volume24, 0)))
    .replaceAll('%%F_AVG%%', String(Math.round((filtered.reduce((s, l) => s + l.score, 0) / Math.max(1, filtered.length)) * 10) / 10))
    .replaceAll('%%ROWS%%', filtered.map(launchRow).join('\n'))
    .replaceAll('%%DATA_JSON%%', dataJson);
  writeFileSync(join(OUT, 'filtered.html'), filteredPage);

  // ---- Assets ----
  copyFileSync(join(ROOT, 'dashboard', 'styles.css'), join(OUT, 'styles.css'));
  copyFileSync(join(ROOT, 'dashboard', 'app.js'), join(OUT, 'app.js'));
  writeFileSync(join(OUT, 'data.json'), dataJson);

  console.log('launch-radar build ok');
  console.log('snapshot: ' + stamp);
  console.log('launches: ' + launches.length);
  console.log('total volume 24h: ' + fmtUsdFull(meta.totalVolume24));
  console.log('total market cap: ' + fmtUsdFull(meta.totalMarketCap));
  console.log('avg risk score: ' + meta.avgScore);
  console.log('flagged: ' + meta.flagged + ' / graduated: ' + meta.graduated);
  console.log('pages: index.html, protocol.html, filtered.html');
  console.log('out: ' + OUT);
}

main();
