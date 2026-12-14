import { readFileSync } from "node:fs";

const CONCLUSIONS = new Set(["success", "failure", "cancelled", "skipped"]);

// workflow_ref is "<owner>/<repo>/<path>@<ref>"; the path is the caller workflow file.
export function workflowPath(ref, repository) {
  const prefix = `${repository}/`;
  if (typeof ref !== "string" || !ref.startsWith(prefix) || !ref.includes("@", prefix.length)) {
    throw new Error(`workflow_ref must be ${prefix}<path>@<ref>: ${JSON.stringify(ref)}`);
  }
  return ref.slice(prefix.length, ref.indexOf("@", prefix.length));
}

const validPath = (p) => typeof p === "string" && /^\.github\/workflows\/[^/\s]+\.ya?ml$/.test(p);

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
  if (!validPath(entry.path)) {
    throw new Error(`path must be .github/workflows/<name>.yml or .yaml: ${JSON.stringify(entry.path)}`);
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
  let entry;
  try {
    entry = {
    workflow: env.RUN_WORKFLOW,
    conclusion: env.RUN_CONCLUSION,
    path: workflowPath(env.RUN_WORKFLOW_REF, env.RUN_REPOSITORY),
    sha: env.RUN_SHA,
    run_id: Number(env.RUN_ID),
    run_started_at: env.RUN_STARTED_AT,
    url: env.RUN_URL,
    };
    process.stdout.write(`${JSON.stringify(merge(existing, entry))}\n`);
  } catch (err) {
    console.error(err.message);
    process.exit(1);
  }
}
