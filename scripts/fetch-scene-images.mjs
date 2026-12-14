#!/usr/bin/env node
/**
 * Fetch candidate scene images via an image search, driven by `playwright-cli`.
 *
 * NOTE: Google Images aggressively blocks automated browsers (HTTP 429 "sorry"
 * page), so this defaults to Bing Images. Override with ENGINE=google at your
 * own risk. Downloaded images are search results and may be copyrighted — you
 * are responsible for verifying licensing before shipping. Prefer Openverse /
 * Wikimedia / Pexels for production assets.
 *
 * Usage:
 *   node scripts/fetch-scene-images.mjs
 *   PER_SCENE=8 ENGINE=bing node scripts/fetch-scene-images.mjs
 *
 * Output: public/images/raw/<slug>/<label>-<n>.<ext> and .../sources.json
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..');
const OUT = join(ROOT, 'public/images/raw');

const PER_QUERY = Number(process.env.PER_SCENE || 5);
const ENGINE = (process.env.ENGINE || 'bing').toLowerCase();
const ONLY = process.env.SLUGS ? process.env.SLUGS.split(',').map((s) => s.trim()) : null;

// 20 scenes. `queries` lets a scene pull more than one picture (city vs village).
const scenes = [
  { slug: 'living-room', queries: ['indian living room interior furniture'] },
  { slug: 'open-fridge', queries: ['open refrigerator full of food'] },
  { slug: 'kitchen-shelf', queries: ['indian kitchen utensils shelf'] },
  { slug: 'classroom', queries: ['indian classroom students desks'] },
  { slug: 'family-photo', queries: ['indian family portrait together'] },
  { slug: 'office-desk', queries: ['indian office worker typing laptop'] },
  { slug: 'boy-football', queries: ['indian boy kicking football park'] },
  { slug: 'chai-stall', queries: ['indian chai stall tea seller pouring'] },
  { slug: 'daily-routine', queries: ['man brushing teeth bathroom morning'] },
  { slug: 'bus-stop', queries: ['indian bus stop people waiting'] },
  { slug: 'rain-umbrella', queries: ['people umbrella rain indian street'] },
  { slug: 'railway-station', queries: ['indian railway station family luggage'] },
  { slug: 'veg-market', queries: ['indian woman buying vegetables market'] },
  { slug: 'weekend-plan', queries: ['person packing suitcase travel'] },
  { slug: 'street-cricket', queries: ['indian boys playing cricket street'] },
  { slug: 'workplace-safety', queries: ['construction worker helmet safety india'] },
  {
    slug: 'city-vs-village',
    queries: ['indian city busy street skyline', 'indian village fields house'],
    labels: ['city', 'village'],
  },
  { slug: 'weather-conditional', queries: ['dark rain clouds umbrella'] },
  { slug: 'crowded-market', queries: ['crowded indian market stalls'] },
  { slug: 'recycling', queries: ['person sorting waste into recycling bins'] },
];

const CT_EXT = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
  'image/avif': '.avif',
};

function cli(args) {
  return execFileSync('playwright-cli', args, {
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'ignore'],
  });
}

function searchUrl(query) {
  const q = encodeURIComponent(query);
  if (ENGINE === 'google') {
    return `https://www.google.com/search?tbm=isch&tbs=il:cl&q=${q}&hl=en`;
  }
  return `https://www.bing.com/images/search?q=${q}&qft=+filterui:imagesize-large&form=IRFLTR&first=1`;
}

const EXTRACT_JS = `(() => {
  try { const b = document.querySelector('#bnp_btn_accept'); if (b) b.click(); } catch (e) {}
  const seen = new Set();
  const out = [];
  for (const a of document.querySelectorAll('a.iusc')) {
    try {
      const m = JSON.parse(a.getAttribute('m') || '{}');
      if (!m.murl || seen.has(m.murl)) continue;
      seen.add(m.murl);
      out.push({ u: m.murl, t: (m.t || '').slice(0, 160) });
    } catch (e) {}
  }
  return out;
})()`;

function pickExt(contentType, url) {
  const ct = (contentType || '').split(';')[0].trim().toLowerCase();
  if (CT_EXT[ct]) return CT_EXT[ct];
  const m = url.split('?')[0].match(/\.(jpe?g|png|webp|gif|avif)$/i);
  if (m) return '.' + m[1].toLowerCase().replace('jpeg', 'jpg');
  return null;
}

async function download(url, destBase) {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), 20000);
  try {
    const res = await fetch(url, {
      signal: ac.signal,
      redirect: 'follow',
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36',
        Referer: 'https://www.bing.com/',
        Accept: 'image/avif,image/webp,image/png,image/jpeg,*/*',
      },
    });
    if (!res.ok) return { ok: false, reason: `HTTP ${res.status}` };
    const ext = pickExt(res.headers.get('content-type'), url);
    if (!ext) return { ok: false, reason: `not an image (${res.headers.get('content-type')})` };
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length < 8 * 1024) return { ok: false, reason: 'too small' };
    if (buf.length > 15 * 1024 * 1024) return { ok: false, reason: 'too large' };
    const file = destBase + ext;
    writeFileSync(file, buf);
    return { ok: true, file, bytes: buf.length };
  } catch (e) {
    return { ok: false, reason: e.name === 'AbortError' ? 'timeout' : e.message };
  } finally {
    clearTimeout(timer);
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function extractCandidates() {
  for (let attempt = 0; attempt < 6; attempt++) {
    try {
      const arr = JSON.parse(cli(['--raw', 'eval', EXTRACT_JS]).trim());
      if (Array.isArray(arr) && arr.length) return arr;
    } catch {}
    await sleep(900);
  }
  return [];
}

async function main() {
  const selected = ONLY ? scenes.filter((s) => ONLY.includes(s.slug)) : scenes;
  console.log(`Engine: ${ENGINE} | per query: ${PER_QUERY} | scenes: ${selected.length} | out: ${OUT}\n`);
  cli(['open']);

  let total = 0;
  for (let i = 0; i < selected.length; i++) {
    const scene = selected[i];
    const dir = join(OUT, scene.slug);
    mkdirSync(dir, { recursive: true });
    const items = [];
    process.stdout.write(`[${i + 1}/${selected.length}] ${scene.slug} ... `);

    for (let qi = 0; qi < scene.queries.length; qi++) {
      const query = scene.queries[qi];
      const label = (scene.labels && scene.labels[qi]) || 'img';
      let candidates = [];
      try {
        cli(['goto', searchUrl(query)]);
        candidates = await extractCandidates();
      } catch (e) {
        continue;
      }

      let saved = 0;
      for (const c of candidates) {
        if (saved >= PER_QUERY) break;
        if (!/^https?:/i.test(c.u)) continue;
        const destBase = join(dir, `${label}-${String(saved + 1).padStart(2, '0')}`);
        const r = await download(c.u, destBase);
        if (r.ok) {
          items.push({
            file: r.file.replace(ROOT + '/', ''),
            bytes: r.bytes,
            url: c.u,
            title: c.t,
          });
          saved++;
          total++;
        }
      }
      await sleep(400);
    }

    writeFileSync(
      join(dir, 'sources.json'),
      JSON.stringify({ slug: scene.slug, queries: scene.queries, engine: ENGINE, items }, null, 2)
    );
    console.log(`${items.length} saved`);
    await sleep(500);
  }

  cli(['close']);
  console.log(`\nDone. ${total} images under ${OUT}`);
}

main().catch((e) => {
  console.error(e);
  try {
    cli(['close']);
  } catch {}
  process.exit(1);
});
