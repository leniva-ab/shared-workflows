import { readFileSync } from "node:fs";

const CONCLUSIONS = new Set(["success", "failure", "cancelled", "skipped"]);

export function merge(existing, entry) {
  if (!CONCLUSIONS.has(entry.conclusion)) {
    throw new Error(`conclusion must be one of ${[...CONCLUSIONS].join(", ")}: ${JSON.stringify(entry.conclusion)}`);
  }
  if (!/^[0-9a-f]{40}$/.test(entry.sha ?? "")) {
    throw new Error(`sha must be 40 hex characters: ${JSON.stringify(entry.sha)}`);
  }
  if (Number.isNaN(Date.parse(entry.run_started_at))) {
    throw new Error(`run_started_at must be RFC3339: ${JSON.stringify(entry.run_started_at)}`);
  }
  if (typeof entry.workflow !== "string" || entry.workflow === "" || ["__proto__", "constructor", "prototype"].includes(entry.workflow)) {
    throw new Error(`workflow must be a usable name: ${JSON.stringify(entry.workflow)}`);
  }
  const { workflow, ...run } = entry;
  const workflows = { ...(existing?.workflows ?? {}) };
  const current = workflows[workflow];
  if (current && Date.parse(current.run_started_at) > Date.parse(run.run_started_at)) {
    return { workflows };
  }
  workflows[workflow] = run;
  return { workflows };
}

// CLI: merge-runs.mjs <existing runs.json, or - for none>; the entry comes from RUN_* variables.
if (process.argv[1] === new URL(import.meta.url).pathname) {
  const env = process.env;
  const file = process.argv[2];
  const existing = file && file !== "-" ? JSON.parse(readFileSync(file, "utf8")) : null;
  const entry = {
    workflow: env.RUN_WORKFLOW,
    conclusion: env.RUN_CONCLUSION,
    sha: env.RUN_SHA,
    run_id: Number(env.RUN_ID),
    run_started_at: env.RUN_STARTED_AT,
    url: env.RUN_URL,
  };
  try {
    process.stdout.write(`${JSON.stringify(merge(existing, entry))}\n`);
  } catch (err) {
    console.error(err.message);
    process.exit(1);
  }
}
