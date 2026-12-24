// Refreshes the cards in assets/ and the "Latest" list in README.md.
// Everything is fetched before anything is written, so a failed request
// leaves the profile as it was. Needs GITHUB_TOKEN; no packages.
import { readFileSync, writeFileSync } from 'node:fs';

const USER = 'YanDevDe', REPO = 'UverseLabs/crater', CRATE = 'crater-mesh';
const at = (path) => new URL(`../${path}`, import.meta.url);
const headers = { authorization: `Bearer ${process.env.GITHUB_TOKEN}`, 'user-agent': 'profile-readme' };
const json = async (url, init) => {
  const r = await fetch(url, { ...init, signal: AbortSignal.timeout(20_000) });
  if (!r.ok) throw new Error(`${url} answered ${r.status}`);
  return r.json();
};
const query = `{user(login:"${USER}"){contributionsCollection{contributionCalendar{totalContributions weeks{contributionDays{date contributionCount weekday}}}}}}`;
const [profile, repo, releases, crate] = await Promise.all([
  json('https://api.github.com/graphql', { method: 'POST', headers, body: JSON.stringify({ query }) }),
  json(`https://api.github.com/repos/${REPO}`, { headers }),
  json(`https://api.github.com/repos/${REPO}/releases?per_page=3`, { headers }),
  json(`https://crates.io/api/v1/crates/${CRATE}`, { headers: { 'user-agent': 'profile-readme' } }),
]);
if (profile.errors) throw new Error(profile.errors[0].message);
const calendar = profile.data.user.contributionsCollection.contributionCalendar;
const weeks = calendar.weeks.slice(-26);

const font = readFileSync(at('scripts/geologica.woff2')).toString('base64');
const num = (n) => n.toLocaleString('en-US');
const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
const THEMES = {
  dark: { ink: '#ffffff', soft: '#9a9a9a', line: '#2f343b', fill: '#12161c', tile: '#1c222a', ramp: ['#8f3f06', '#e8650a', '#ff8f1f', '#ffd27a'], glint: '#ffffff' },
  light: { ink: '#0a0a0a', soft: '#5e5e5e', line: '#d6d6d6', fill: '#fafafa', tile: '#ececea', ramp: ['#ffe0bd', '#ffb169', '#ff8014', '#e04e00'], glint: '#ffffff' },
};
// GitHub drops CSS from a README, so the gap between cards is part of the picture.
const GAP = 16;
const svg = (t, w, h, right, below, label, body) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w + right}" height="${h + below}" viewBox="0 0 ${w + right} ${h + below}" role="img" aria-label="${esc(label)}">
<style>@font-face{font-family:G;src:url(data:font/woff2;base64,${font});font-weight:100 900}
text{font-family:G,system-ui,sans-serif;fill:${t.ink}}.s{fill:${t.soft}}
.b{animation:drop .7s cubic-bezier(.2,.9,.3,1) backwards}@keyframes drop{from{transform:translateY(-46px);opacity:0}}
.g{opacity:0;animation:glint 7s ease-in-out infinite}@keyframes glint{0%,14%,100%{opacity:0}6%{opacity:.5}}
@media (prefers-reduced-motion:reduce){.b,.g{animation:none}}</style>
<rect x=".5" y=".5" width="${w - 1}" height="${h - 1}" rx="12" fill="${t.fill}" stroke="${t.line}"/>
${body}
</svg>
`;

const icon = (name) => `data:image/png;base64,${readFileSync(at(`scripts/icons/${name}.png`)).toString('base64')}`;
const MARKS = { '★': '#ff8014', '●': '#e5ae32', '◍': '#a9b0b8' };
const project = (t, img, name, lines, foot) => svg(t, 396, 172, GAP, GAP, `${name}: ${lines.join(' ')} ${foot.replace(/[★●◍] ?/g, '')}`,
  `<image x="20" y="20" width="44" height="44" href="${icon(img)}"/>
<text x="78" y="50" font-size="24" font-weight="620" letter-spacing="-.3">${esc(name)}</text>
${lines.map((l, i) => `<text x="20" y="${92 + i * 21}" font-size="15" class="s">${esc(l)}</text>`).join('\n')}
<text x="20" y="150" font-size="13.5" font-weight="520">${esc(foot).replace(/[★●◍]/g, (c) => `<tspan fill="${MARKS[c]}">${c === '◍' ? '●' : c}</tspan>`)}</text>`);

const mix = (a, b, k) => '#' + [1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - k) + parseInt(b.slice(i, i + 2), 16) * k).toString(16).padStart(2, '0')).join('');
const ramp = (stops, k) => {
  const x = Math.min(0.9999, k) * (stops.length - 1);
  return mix(stops[Math.floor(x)], stops[Math.floor(x) + 1], x % 1);
};

// One block per day: weeks run to the right, weekdays to the front. Heights
// are compressed (power 0.45), or a single busy day would flatten the rest.
const activity = (t) => {
  const W = 808, H = 320, U = [24.8, -4.4], V = [12.5, 8.6], X = 26, Y = 236, TALL = 104, FILL = 0.84;
  const top = Math.max(1, ...weeks.flatMap((w) => w.contributionDays.map((d) => d.contributionCount)));
  const at2 = (c, r, h) => `${(X + c * U[0] + r * V[0]).toFixed(1)},${(Y + c * U[1] + r * V[1] - h).toFixed(1)}`;
  const face = (points, fill, more = '') => `<polygon points="${points.join(' ')}" fill="${fill}"${more}/>`;
  const blocks = [];
  for (let c = weeks.length - 1; c >= 0; c--) {
    for (const d of weeks[c].contributionDays) {
      const r = d.weekday, k = (d.contributionCount / top) ** 0.45, h = d.contributionCount ? 4 + k * TALL : 1.5;
      const color = d.contributionCount ? ramp(t.ramp, k) : t.tile, a = c + FILL, b = r + FILL;
      const lid = [at2(c, r, h), at2(a, r, h), at2(a, b, h), at2(c, b, h)];
      blocks.push(`<g class="b" style="animation-delay:${c * 28 + r * 22}ms">${face([at2(c, r, h), at2(c, b, h), at2(c, b, 0), at2(c, r, 0)], mix(color, '#000000', 0.42))}${face([at2(c, b, h), at2(a, b, h), at2(a, b, 0), at2(c, b, 0)], mix(color, '#000000', 0.2))}${face(lid, color)}${d.contributionCount ? face(lid, t.glint, ` class="g" style="animation-delay:${1800 + c * 70 + r * 40}ms"`) : ''}</g>`);
    }
  }
  const total = num(calendar.totalContributions);
  return svg(t, W, H, GAP, 0, `${total} contributions in the last year. Below, the last 26 weeks with one block per day.`, `<text x="24" y="58" font-size="42" font-weight="640" letter-spacing="-1">${total}</text>
<text x="24" y="84" font-size="15" class="s">contributions in the last year</text>
<text x="784" y="296" font-size="14" class="s" text-anchor="end">last 26 weeks, one block per day. Click to play with it</text>
${blocks.join('\n')}`);
};

const files = {};
for (const [name, t] of Object.entries(THEMES)) {
  files[`assets/uverse-${name}.svg`] = project(t, 'uverse', 'Uverse', ['A game engine that runs in your browser', 'and exports native apps'], 'uverse.dev');
  files[`assets/sociedade-canina-${name}.svg`] = project(t, 'sociedade', 'Sociedade Canina', ['The online store of a Brazilian dog-food', 'brand, built end to end'], '● Gold, LAD Awards   ◍ Silver, Brasil Design Award'.replace('   ', '\u2003'));
  files[`assets/crater-${name}.svg`] = project(t, `crater-${name}`, 'Crater', ['Open-source geometry engine. Cuts 2.7 million', 'triangles in 13 milliseconds'], `★ ${num(repo.stargazers_count)} · v${crate.crate.max_stable_version} · ${num(crate.crate.downloads)} downloads`);
  files[`assets/pollenly-${name}.svg`] = project(t, 'pollenly', 'Pollenly', ['Organic growth on X, Instagram and', 'Bluesky: web app and browser extension'], 'pollenly.io');
  files[`assets/activity-${name}.svg`] = activity(t);
}
const date = (d) => new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const latest = releases.filter((r) => !r.draft).map((r) => `- [${r.name || r.tag_name}](${r.html_url}), ${date(r.published_at)}`).join('\n');
const readme = readFileSync(at('README.md'), 'utf8');
const next = readme.replace(/(<!-- latest:start -->\n)[\s\S]*?(<!-- latest:end -->)/, (_, a, b) => `${a}${latest}\n${b}`);
if (!next.includes(latest)) throw new Error('README.md has no latest:start / latest:end markers');
files['README.md'] = next;
files['docs/data.json'] = JSON.stringify({ total: calendar.totalContributions, days: calendar.weeks.flatMap((w) => w.contributionDays.map((d) => [d.date, d.contributionCount])) }) + '\n';
for (const [path, text] of Object.entries(files)) writeFileSync(at(path), text);
console.log(`${num(calendar.totalContributions)} contributions, ${repo.stargazers_count} stars, ${crate.crate.downloads} downloads`);
