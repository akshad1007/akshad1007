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

async function main() {
  const token = process.env.GITHUB_TOKEN?.trim();
  if (!token) {
    console.log('GITHUB_TOKEN is not set. Skipping GitHub data fetch (sample data will be used).');
    process.exit(0);
  }

  const config = JSON.parse(await fs.readFile(CONFIG_PATH, 'utf8'));
  const login = config.username;

  let cursor = null;
  let userSnapshot = null;
  const allRepos = [];

  do {
    const data = await graphqlRequest(token, GRAPHQL_QUERY, { login, cursor });
    const user = data?.user;
    if (!user) {
      throw new Error(`GitHub user "${login}" not found.`);
    }
    if (!userSnapshot) {
      userSnapshot = user;
    }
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

  const payload = {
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

  await fs.mkdir(DATA_DIR, { recursive: true });
  await fs.writeFile(OUTPUT_PATH, JSON.stringify(payload, null, 2) + '\n', 'utf8');
  console.log(`Saved GitHub profile data for @${login} to ${path.relative(ROOT_DIR, OUTPUT_PATH)}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
