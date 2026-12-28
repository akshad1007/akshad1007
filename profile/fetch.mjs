import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const CONFIG_PATH = path.join(__dirname, 'config.json');
const DATA_DIR = path.join(__dirname, 'data');
const OUTPUT_PATH = path.join(DATA_DIR, 'github.json');

const GRAPHQL_QUERY = `
  query ProfileData($login: String!, $cursor: String) {
    user(login: $login) {
      login
      followers {
        totalCount
      }
      pullRequests(states: [OPEN, CLOSED, MERGED]) {
        totalCount
      }
      issues(states: [OPEN, CLOSED]) {
        totalCount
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
              contributionLevel
            }
          }
        }
      }
      repositories(
        ownerAffiliations: OWNER
        isFork: false
        first: 100
        after: $cursor
        orderBy: { field: STARGAZERS, direction: DESC }
      ) {
        totalCount
        pageInfo {
          hasNextPage
          endCursor
        }
        nodes {
          name
          stargazerCount
          languages(first: 10, orderBy: { field: SIZE, direction: DESC }) {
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
    }
  }
`;

const LEVEL_NAMES = [
  'NONE',
  'FIRST_QUARTILE',
  'SECOND_QUARTILE',
  'THIRD_QUARTILE',
  'FOURTH_QUARTILE',
];

async function graphqlRequest(token, query, variables) {
  const res = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: {
      Authorization: `bearer ${token}`,
      'Content-Type': 'application/json',
      'User-Agent': 'akshad1007-profile-cards',
    },
    body: JSON.stringify({ query, variables }),
  });

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`GitHub GraphQL HTTP ${res.status}: ${body}`);
  }

  const json = await res.json();
  if (json.errors && json.errors.length > 0) {
    throw new Error(`GitHub GraphQL errors: ${JSON.stringify(json.errors)}`);
  }
  return json.data;
}

async function fetchViaGraphQL(login, token) {
  let cursor = null;
  let userSnapshot = null;
  const allRepos = [];

  do {
    const data = await graphqlRequest(token, GRAPHQL_QUERY, { login, cursor });
    const user = data?.user;
    if (!user) throw new Error(`GitHub user "${login}" not found.`);
    if (!userSnapshot) userSnapshot = user;
    const repos = user.repositories;
    allRepos.push(...(repos.nodes || []));
    cursor = repos.pageInfo?.hasNextPage ? repos.pageInfo.endCursor : null;
  } while (cursor);

  const cc = userSnapshot.contributionsCollection;
  const totalStars = allRepos.reduce((sum, repo) => sum + (repo.stargazerCount || 0), 0);

  const languageMap = new Map();
  for (const repo of allRepos) {
    for (const edge of repo.languages?.edges || []) {
      const name = edge.node?.name;
      if (!name) continue;
      const prev = languageMap.get(name) || { name, size: 0, color: edge.node.color || '#E1141A' };
      prev.size += edge.size || 0;
      languageMap.set(name, prev);
    }
  }

  const languages = Array.from(languageMap.values())
    .filter((l) => l.size > 0)
    .sort((a, b) => b.size - a.size);

  return {
    fetchedAt: new Date().toISOString(),
    username: userSnapshot.login,
    stats: {
      commits: (cc.totalCommitContributions || 0) + (cc.restrictedContributionsCount || 0),
      pullRequests: Math.max(userSnapshot.pullRequests?.totalCount || 0, cc.totalPullRequestContributions || 0),
      issues: Math.max(userSnapshot.issues?.totalCount || 0, cc.totalIssueContributions || 0),
      stars: totalStars,
      repos: userSnapshot.repositories?.totalCount || allRepos.length,
      followers: userSnapshot.followers?.totalCount || 0,
    },
    languages,
    calendar: cc.contributionCalendar,
  };
}

async function fetchJson(url) {
  const res = await fetch(url, {
    headers: {
      Accept: 'application/vnd.github+json',
      'User-Agent': 'akshad1007-profile-cards',
    },
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} for ${url}`);
  }
  return res.json();
}

async function fetchViaPublicEndpoints(login) {
  const [user, repos, prSearch, issueSearch, contribHtml] = await Promise.all([
    fetchJson(`https://api.github.com/users/${encodeURIComponent(login)}`),
    fetchJson(`https://api.github.com/users/${encodeURIComponent(login)}/repos?per_page=100&type=owner`),
    fetchJson(`https://api.github.com/search/issues?q=${encodeURIComponent(`author:${login} type:pr`)}&per_page=1`).catch(
      () => ({ total_count: 0 })
    ),
    fetchJson(`https://api.github.com/search/issues?q=${encodeURIComponent(`author:${login} type:issue`)}&per_page=1`).catch(
      () => ({ total_count: 0 })
    ),
    fetch(`https://github.com/users/${encodeURIComponent(login)}/contributions`, {
      headers: { 'User-Agent': 'akshad1007-profile-cards' },
    }).then((r) => {
      if (!r.ok) throw new Error(`Contributions HTTP ${r.status}`);
      return r.text();
    }),
  ]);

  const ownedRepos = repos.filter((r) => !r.fork);
  const totalStars = ownedRepos.reduce((sum, r) => sum + (r.stargazers_count || 0), 0);

  const langResults = await Promise.all(
    ownedRepos.map((r) =>
      fetchJson(`https://api.github.com/repos/${encodeURIComponent(login)}/${encodeURIComponent(r.name)}/languages`).catch(
        () => ({})
      )
    )
  );
  const languageMap = new Map();
  for (const langObj of langResults) {
    for (const [name, size] of Object.entries(langObj || {})) {
      languageMap.set(name, (languageMap.get(name) || 0) + Number(size || 0));
    }
  }
  const languages = Array.from(languageMap.entries())
    .filter(([, size]) => size > 0)
    .map(([name, size]) => ({ name, size }))
    .sort((a, b) => b.size - a.size);

  const tooltipCounts = new Map();
  const tipRegex = /<tool-tip[^>]*for="([^"]+)"[^>]*>([^<]+)<\/tool-tip>/g;
  let tm;
  while ((tm = tipRegex.exec(contribHtml)) !== null) {
    const id = tm[1];
    const txt = tm[2].trim();
    const numMatch = txt.match(/^(\d+)\s+contribution/i);
    tooltipCounts.set(id, numMatch ? Number(numMatch[1]) : 0);
  }

  const days = [];
  const tdRegex = /<td\b[^>]*>/g;
  let cm;
  while ((cm = tdRegex.exec(contribHtml)) !== null) {
    const tag = cm[0];
    const dateMatch = tag.match(/data-date="(\d{4}-\d{2}-\d{2})"/);
    if (!dateMatch) continue;
    const idMatch = tag.match(/id="([^"]+)"/);
    const levelMatch = tag.match(/data-level="([0-4])"/);
    const levelIdx = levelMatch ? Number(levelMatch[1]) : 0;
    const count = idMatch && tooltipCounts.has(idMatch[1]) ? tooltipCounts.get(idMatch[1]) : levelIdx;
    days.push({
      date: dateMatch[1],
      contributionCount: count,
      contributionLevel: LEVEL_NAMES[levelIdx] || 'NONE',
    });
  }

  days.sort((a, b) => a.date.localeCompare(b.date));

  const weeks = [];
  let currentWeek = [];
  for (const day of days) {
    const dow = new Date(day.date + 'T00:00:00Z').getUTCDay();
    if (dow === 0 && currentWeek.length > 0) {
      weeks.push({ contributionDays: currentWeek });
      currentWeek = [];
    }
    currentWeek.push(day);
  }
  if (currentWeek.length > 0) {
    weeks.push({ contributionDays: currentWeek });
  }

  const totalMatch = contribHtml.match(/([\d,]+)\s+contributions?\s+in\s+the\s+last\s+year/i);
  const sumDays = days.reduce((s, d) => s + d.contributionCount, 0);
  const totalContributions = totalMatch ? Number(totalMatch[1].replace(/,/g, '')) : sumDays;

  return {
    fetchedAt: new Date().toISOString(),
    username: user.login || login,
    stats: {
      commits: totalContributions,
      pullRequests: prSearch.total_count || 0,
      issues: issueSearch.total_count || 0,
      stars: totalStars,
      repos: ownedRepos.length || user.public_repos || 0,
      followers: user.followers || 0,
    },
    languages,
    calendar: {
      totalContributions,
      weeks,
    },
  };
}

async function main() {
  const config = JSON.parse(await fs.readFile(CONFIG_PATH, 'utf8'));
  const login = config.username;
  const token = process.env.GITHUB_TOKEN?.trim();

  let payload;
  if (token) {
    payload = await fetchViaGraphQL(login, token);
  } else {
    console.log('GITHUB_TOKEN is not set. Fetching public GitHub stats without a token...');
    try {
      payload = await fetchViaPublicEndpoints(login);
    } catch (err) {
      console.log(`Could not fetch public GitHub data (${err.message}). Keeping existing/sample data.`);
      return;
    }
  }

  await fs.mkdir(DATA_DIR, { recursive: true });
  await fs.writeFile(OUTPUT_PATH, JSON.stringify(payload, null, 2) + '\n', 'utf8');
  console.log(`Saved GitHub profile data for @${login} to ${path.relative(ROOT_DIR, OUTPUT_PATH)}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
