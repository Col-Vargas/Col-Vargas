import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const configPath = path.join(__dirname, 'config.json');
const outDir = path.join(__dirname, 'data');
const outPath = path.join(outDir, 'github.json');

const token = process.env.GITHUB_TOKEN;
if (!token) {
  console.log('No GITHUB_TOKEN found; skipping GitHub fetch (cards will use sample data).');
  process.exit(0);
}

const config = JSON.parse(await fs.readFile(configPath, 'utf8'));
const username = config.username;
const avatarPath = path.join(rootDir, config.avatar || 'profile/avatar.jpg');

const query = `
query($login: String!) {
  user(login: $login) {
    avatarUrl(size: 460)
    followers { totalCount }
    repositories(first: 100, ownerAffiliations: OWNER, isFork: false, privacy: PUBLIC, orderBy: {field: UPDATED_AT, direction: DESC}) {
      totalCount
      nodes {
        name
        stargazerCount
        languages(first: 10, orderBy: {field: SIZE, direction: DESC}) {
          edges {
            size
            node {
              name
              color
            }
          }
        }
      }
    }
    contributionsCollection {
      totalCommitContributions
      restrictedContributionsCount
      totalPullRequestContributions
      totalIssueContributions
      contributionCalendar {
        totalContributions
        weeks {
          contributionDays {
            date
            contributionCount
            weekday
          }
        }
      }
    }
  }
}
`;

const res = await fetch('https://api.github.com/graphql', {
  method: 'POST',
  headers: {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
    'User-Agent': 'col-vargas-profile-cards'
  },
  body: JSON.stringify({ query, variables: { login: username } })
});

if (!res.ok) {
  const body = await res.text();
  throw new Error(`GitHub GraphQL error ${res.status}: ${body}`);
}

const json = await res.json();
if (json.errors?.length) {
  throw new Error(`GitHub GraphQL errors: ${JSON.stringify(json.errors)}`);
}

const user = json.data?.user;
if (!user) {
  throw new Error(`GitHub user "${username}" not found.`);
}

const cc = user.contributionsCollection;
const calendar = cc.contributionCalendar;
const days = calendar.weeks.flatMap((w) => w.contributionDays);

// Compute longest streak and current streak
let longestLen = 0;
let longestStart = null;
let longestEnd = null;
let runLen = 0;
let runStart = null;

for (const day of days) {
  if (day.contributionCount > 0) {
    if (runLen === 0) runStart = day.date;
    runLen += 1;
    if (runLen >= longestLen) {
      longestLen = runLen;
      longestStart = runStart;
      longestEnd = day.date;
    }
  } else {
    runLen = 0;
    runStart = null;
  }
}

// Current streak (allow today to be 0 if yesterday > 0)
let currentLen = 0;
let currentStart = null;
let currentEnd = null;
if (days.length > 0) {
  let idx = days.length - 1;
  if (days[idx].contributionCount === 0 && idx > 0 && days[idx - 1].contributionCount > 0) {
    idx -= 1;
  }
  if (days[idx].contributionCount > 0) {
    currentEnd = days[idx].date;
    while (idx >= 0 && days[idx].contributionCount > 0) {
      currentStart = days[idx].date;
      currentLen += 1;
      idx -= 1;
    }
  }
}

// Aggregate stars & languages
let stars = 0;
const langMap = new Map();
for (const repo of user.repositories.nodes) {
  stars += repo.stargazerCount || 0;
  for (const edge of repo.languages?.edges || []) {
    const name = edge.node.name;
    const prev = langMap.get(name) || { name, size: 0, color: edge.node.color || '#E1141A' };
    prev.size += edge.size;
    langMap.set(name, prev);
  }
}

const languages = [...langMap.values()].sort((a, b) => b.size - a.size);

const output = {
  fetchedAt: new Date().toISOString(),
  username,
  stats: {
    commits: (cc.totalCommitContributions || 0) + (cc.restrictedContributionsCount || 0),
    prs: cc.totalPullRequestContributions || 0,
    issues: cc.totalIssueContributions || 0,
    stars,
    repos: user.repositories.totalCount || 0,
    followers: user.followers.totalCount || 0
  },
  languages,
  streak: {
    totalContributions: calendar.totalContributions || 0,
    longest: {
      length: longestLen,
      start: longestStart,
      end: longestEnd
    },
    current: {
      length: currentLen,
      start: currentStart,
      end: currentEnd
    }
  },
  calendar: {
    weeks: calendar.weeks
  }
};

await fs.mkdir(outDir, { recursive: true });
await fs.writeFile(outPath, JSON.stringify(output, null, 2) + '\n', 'utf8');
console.log(`Fetched GitHub stats for ${username} -> ${path.relative(rootDir, outPath)}`);

// Fetch latest GitHub avatar into the configured avatar path
const avatarUrl = user.avatarUrl || `https://github.com/${encodeURIComponent(username)}.png?size=460`;
try {
  const avatarRes = await fetch(avatarUrl, {
    headers: { 'User-Agent': 'col-vargas-profile-cards' }
  });
  if (!avatarRes.ok) {
    throw new Error(`HTTP ${avatarRes.status}`);
  }
  const avatarBuf = Buffer.from(await avatarRes.arrayBuffer());
  await fs.mkdir(path.dirname(avatarPath), { recursive: true });
  await fs.writeFile(avatarPath, avatarBuf);
  console.log(`Fetched GitHub avatar for ${username} -> ${path.relative(rootDir, avatarPath)}`);
} catch (err) {
  console.warn(`Warning: failed to fetch avatar from ${avatarUrl}: ${err.message}`);
}
