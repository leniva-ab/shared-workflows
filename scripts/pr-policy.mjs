import { readFileSync, appendFileSync } from "node:fs";

const TITLE = /^(build|chore|ci|docs|feat|fix|perf|refactor|revert|style|test)(\([^)\r\n]+\))?!?: \S.*$/;
const MAX_TITLE = 72;
const SIGNOFF = /^Signed-off-by: .+ <[^>]+>\s*$/m;
const AI_TRAILER = /^Co-Authored-By:.*\b(claude|copilot|gpt)/im;
const AI_FOOTER = /^(?:\p{Extended_Pictographic}\uFE0F?\s*Generated with\b|Generated with \[)/imu;
// Bot user IDs, not logins, so a lookalike account cannot claim the exemption.
const SIGNOFF_EXEMPT_IDS = new Set([49699333 /* dependabot[bot] */, 29139614 /* renovate[bot] */]);

const hasAI = (text) => AI_TRAILER.test(text) || AI_FOOTER.test(text);

export function checkPR({ title = "", body = "", commits = [], commitCount, openerId }) {
  const problems = [];
  if (!TITLE.test(title)) problems.push("PR title is not a Conventional Commits title (type(scope)!: subject)");
  if (title.length > MAX_TITLE) problems.push(`PR title is ${title.length} characters; the limit is ${MAX_TITLE}`);
  if (commitCount !== undefined && commits.length !== commitCount) {
    problems.push(`checked ${commits.length} commits but the PR has ${commitCount}; the commits API is capped`);
  }
  if (hasAI(body)) problems.push("PR body has an AI attribution trailer");
  // The author email can be forged to map to a bot, so the PR opener must be the bot too.
  const openerIsBot = SIGNOFF_EXEMPT_IDS.has(openerId);
  for (const c of commits) {
    const { message, authorId, sha } = typeof c === "string" ? { message: c } : c;
    const label = (sha ?? message.split("\n")[0]).slice(0, 40);
    if (!(openerIsBot && SIGNOFF_EXEMPT_IDS.has(authorId)) && !SIGNOFF.test(message)) {
      problems.push(`commit "${label}" has no Signed-off-by line`);
    }
    if (hasAI(message)) {
      problems.push(`commit "${label}" has an AI attribution trailer`);
    }
  }
  return { ok: problems.length === 0, problems };
}

async function main() {
  const event = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, "utf8"));
  const pr = event.pull_request;
  const headers = {
    Authorization: `Bearer ${process.env.GITHUB_TOKEN}`,
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
  };
  const commits = [];
  for (let page = 1; ; page++) {
    const url = `${process.env.GITHUB_API_URL}/repos/${process.env.GITHUB_REPOSITORY}/pulls/${pr.number}/commits?per_page=100&page=${page}`;
    const res = await fetch(url, { headers });
    if (!res.ok) throw new Error(`commits API ${res.status}`);
    const batch = await res.json();
    for (const c of batch) commits.push({ sha: c.sha, message: c.commit.message, authorId: c.author?.id });
    if (batch.length < 100) break;
  }
  const result = checkPR({ title: pr.title, body: pr.body ?? "", commits, commitCount: pr.commits, openerId: pr.user?.id });
  const summary = result.ok ? "All checks passed." : result.problems.map((p) => `- ${p}`).join("\n");
  console.log(summary);
  if (process.env.GITHUB_OUTPUT) {
    appendFileSync(
      process.env.GITHUB_OUTPUT,
      `conclusion=${result.ok ? "success" : "failure"}\nsummary<<EOF_SUMMARY\n${summary}\nEOF_SUMMARY\n`,
    );
  }
}

if (process.argv[1] === new URL(import.meta.url).pathname) {
  main().catch((e) => {
    console.error(e.message);
    process.exit(2);
  });
}
