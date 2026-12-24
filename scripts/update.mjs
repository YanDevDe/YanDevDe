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
const query = `{user(login:"${USER}"){contributionsCollection{contributionCalendar{totalContributions weeks{contributionDays{contributionCount}}}}}}`;
const [profile, repo, releases, crate] = await Promise.all([
  json('https://api.github.com/graphql', { method: 'POST', headers, body: JSON.stringify({ query }) }),
  json(`https://api.github.com/repos/${REPO}`, { headers }),
  json(`https://api.github.com/repos/${REPO}/releases?per_page=3`, { headers }),
  json(`https://crates.io/api/v1/crates/${CRATE}`, { headers: { 'user-agent': 'profile-readme' } }),
]);
if (profile.errors) throw new Error(profile.errors[0].message);
const calendar = profile.data.user.contributionsCollection.contributionCalendar;
const weeks = calendar.weeks.map((w) => w.contributionDays.reduce((n, d) => n + d.contributionCount, 0)).slice(-26);

const font = readFileSync(at('scripts/geologica.woff2')).toString('base64');
const num = (n) => n.toLocaleString('en-US');
const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
const THEMES = {
  dark: { ink: '#ffffff', soft: '#9a9a9a', line: '#2f343b', fill: '#12161c', bar: '#d6d6d6' },
  light: { ink: '#0a0a0a', soft: '#5e5e5e', line: '#d6d6d6', fill: '#fafafa', bar: '#2b2b2b' },
};
const svg = (t, w, h, label, body) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(label)}">
<style>@font-face{font-family:G;src:url(data:font/woff2;base64,${font});font-weight:100 900}
text{font-family:G,system-ui,sans-serif;fill:${t.ink}}.s{fill:${t.soft}}
.b{transform-box:fill-box;transform-origin:bottom;animation:g .9s cubic-bezier(.2,.8,.2,1) backwards}@keyframes g{from{transform:scaleY(0)}}
@media (prefers-reduced-motion:reduce){.b{animation:none}}</style>
<rect x=".5" y=".5" width="${w - 1}" height="${h - 1}" rx="12" fill="${t.fill}" stroke="${t.line}"/>
${body}
</svg>
`;

const project = (t, name, lines, foot) => svg(t, 272, 164, `${name}: ${lines.join(' ')} ${foot}`,
  `<text x="20" y="42" font-size="24" font-weight="620">${name}</text>
${lines.map((l, i) => `<text x="20" y="${70 + i * 21}" font-size="14.5" class="s">${esc(l)}</text>`).join('\n')}
<text x="20" y="142" font-size="14.5" font-weight="520">${esc(foot)}</text>`);

const activity = (t) => {
  const W = 824, top = Math.max(...weeks, 1), step = (W - 48) / weeks.length;
  const bars = weeks.map((n, i) => {
    const h = Math.max(2, (n / top) * 92);
    return `<rect class="b" style="animation-delay:${i * 35}ms" x="${(24 + i * step).toFixed(1)}" y="${(196 - h).toFixed(1)}" width="${(step - 6).toFixed(1)}" height="${h.toFixed(1)}" rx="2" fill="${t.bar}"/>`;
  }).join('');
  const label = `${num(calendar.totalContributions)} contributions in the last year`;
  return svg(t, W, 220, label, `<text x="24" y="54" font-size="36" font-weight="620" letter-spacing="-.8">${num(calendar.totalContributions)}</text>
<text x="24" y="80" font-size="15" class="s">contributions in the last year</text>
<text x="800" y="54" font-size="15" class="s" text-anchor="end">last 26 weeks</text>
${bars}`);
};

const files = {};
for (const [name, t] of Object.entries(THEMES)) {
  files[`assets/crater-${name}.svg`] = project(t, 'Crater', ['Cuts 2.7 million triangles', 'in 13 milliseconds'], `★ ${num(repo.stargazers_count)} · v${crate.crate.max_stable_version} · ${num(crate.crate.downloads)} downloads`);
  files[`assets/uverse-${name}.svg`] = project(t, 'Uverse', ['A browser-first game engine', 'that also exports natively'], 'uverse.dev');
  files[`assets/pollenly-${name}.svg`] = project(t, 'Pollenly', ['Organic growth on X,', 'Instagram and Bluesky'], 'pollenly.io');
  files[`assets/activity-${name}.svg`] = activity(t);
}
const date = (d) => new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const latest = releases.filter((r) => !r.draft).map((r) => `- [${r.name || r.tag_name}](${r.html_url}), ${date(r.published_at)}`).join('\n');
const readme = readFileSync(at('README.md'), 'utf8');
const next = readme.replace(/(<!-- latest:start -->\n)[\s\S]*?(<!-- latest:end -->)/, (_, a, b) => `${a}${latest}\n${b}`);
if (!next.includes(latest)) throw new Error('README.md has no latest:start / latest:end markers');
files['README.md'] = next;
for (const [path, text] of Object.entries(files)) writeFileSync(at(path), text);
console.log(`${num(calendar.totalContributions)} contributions, ${repo.stargazers_count} stars, ${crate.crate.downloads} downloads`);
