// Adds the missing Wix redirects for every page: /<page> -> /<page>/index.html.
// Wix's static host serves exact files only, so a new page 404s without one.
// Run after `npm run build:wix`. Needs WIX_API_KEY and WIX_SITE_ID in the environment.
// Only creates redirects; never deletes or replaces existing ones.
import { readFile } from 'node:fs/promises';

const { WIX_API_KEY: apiKey, WIX_SITE_ID: siteId } = process.env;
if (!apiKey || !siteId) {
  console.error('WIX_API_KEY and WIX_SITE_ID must be set.');
  process.exit(1);
}

const base = 'https://www.wixapis.com/seo-redirects-service/v1';
const headers = { Authorization: apiKey, 'wix-site-id': siteId, 'Content-Type': 'application/json' };

async function call(method, path, body) {
  const res = await fetch(base + path, { method, headers, body: body && JSON.stringify(body) });
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${path} -> ${res.status}: ${text}`);
  return text ? JSON.parse(text) : {};
}

const norm = (p) => p.replace(/\/$/, '') || '/';

// Page routes from the generated CSV: rows whose target is the page's own index.html.
const csv = await readFile('.wix-static/redirects.csv', 'utf8');
const pages = csv.trim().split('\n').slice(1)
  .map((line) => line.split(','))
  .filter(([from, to]) => to === `${from}/index.html`);

const { redirects = [] } = await call('GET', '/redirects');
const existingFrom = new Set(redirects.map((r) => norm(r.from)));

let created = 0;
for (const [from, to] of pages) {
  if (existingFrom.has(norm(from))) continue;
  // Wix redirects don't chain: creating one whose target is another redirect's source deletes that one.
  if (existingFrom.has(norm(to))) {
    console.warn(`Skipped ${from}: an existing redirect starts at ${to}. Fix it by hand.`);
    continue;
  }
  await call('POST', '/create-redirect', { redirect: { from, to } });
  console.log(`Created redirect ${from} -> ${to}`);
  created++;
}
console.log(`${created} redirect(s) created; ${pages.length} page routes checked.`);
