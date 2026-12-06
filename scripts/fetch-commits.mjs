// Pulls the last year of the GitHub contribution calendar into public/data/commits.json.
// Needs a token (GITHUB_TOKEN, or the local gh login). If the fetch fails, the last saved file is kept.
import { writeFile, access } from 'node:fs/promises';
import { execSync } from 'node:child_process';

const out = new URL('../public/data/commits.json', import.meta.url);
const login = 'abtinmbm';
const have = await access(out).then(() => true, () => false);

let token = process.env.GITHUB_TOKEN;
if (!token) try { token = execSync('gh auth token', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); } catch {}

try {
  if (!token) throw new Error('no token');
  const query = `query { user(login: "${login}") { contributionsCollection { contributionCalendar { totalContributions weeks { contributionDays { date contributionCount } } } } } }`;
  const res = await fetch('https://api.github.com/graphql', { method: 'POST', headers: { Authorization: `bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ query }) });
  const j = await res.json();
  const cal = j?.data?.user?.contributionsCollection?.contributionCalendar;
  if (!cal) throw new Error(JSON.stringify(j.errors ?? j));
  const days = cal.weeks.flatMap((w) => w.contributionDays);
  const counts = days.map((d) => d.contributionCount);
  await writeFile(out, JSON.stringify({ start: days[0].date, end: days.at(-1).date, total: cal.totalContributions, max: Math.max(1, ...counts), counts }));
  console.log(`commits: ${cal.totalContributions} contributions, ${days[0].date} to ${days.at(-1).date}`);
} catch (e) {
  if (!have) throw e;
  console.warn(`commits: fetch failed (${e.message}); keeping the saved calendar`);
}
