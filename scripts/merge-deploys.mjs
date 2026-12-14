import { readFileSync } from "node:fs";

const OUTCOMES = new Set(["success", "failure"]);
const RESERVED = ["__proto__", "constructor", "prototype"];
const rfc3339 = (v) => typeof v === "string" && /^\d{4}-\d\d-\d\dT[\d:.]+(Z|[+-]\d\d:\d\d)$/.test(v) && !Number.isNaN(Date.parse(v));

export function merge(existing, entry) {
  if (typeof entry.environment !== "string" || entry.environment === "" || RESERVED.includes(entry.environment)) {
    throw new Error(`environment must be a usable name: ${JSON.stringify(entry.environment)}`);
  }
  if (!OUTCOMES.has(entry.outcome)) {
    throw new Error(`outcome must be one of ${[...OUTCOMES].join(", ")}: ${JSON.stringify(entry.outcome)}`);
  }
  if (!/^[0-9a-f]{40}$/.test(entry.sha ?? "")) {
    throw new Error(`sha must be 40 hex characters: ${JSON.stringify(entry.sha)}`);
  }
  if (!rfc3339(entry.at)) {
    throw new Error(`at must be RFC3339: ${JSON.stringify(entry.at)}`);
  }
  // A failed deploy may have died before the image was verified, so its tag is never trusted as the deployed version.
  const version = entry.outcome === "failure" ? "unknown" : entry.version;
  if (!version) {
    throw new Error("version must not be empty for a successful deploy");
  }
  const { environment, ...rest } = entry;
  const environments = { ...(existing?.environments ?? {}) };
  const current = environments[environment];
  if (current) {
    const latest = Math.max(Date.parse(current.at), Date.parse(current.last_failure_at ?? current.at));
    if (latest > Date.parse(entry.at)) return { environments };
  }
  if (entry.outcome === "success") {
    environments[environment] = { ...rest, version };
  } else if (current) {
    // A failure leaves the last deployed version in place and only notes when the latest attempt failed.
    environments[environment] = { ...current, outcome: "failure", last_failure_at: entry.at };
  } else {
    environments[environment] = { ...rest, version, last_failure_at: entry.at };
  }
  return { environments };
}

// CLI: merge-deploys.mjs <existing deploys.json, or - for none>; the entry comes from DEPLOY_* variables.
if (process.argv[1] === new URL(import.meta.url).pathname) {
  const env = process.env;
  const file = process.argv[2];
  const existing = file && file !== "-" ? JSON.parse(readFileSync(file, "utf8")) : null;
  const entry = {
    environment: env.DEPLOY_ENVIRONMENT,
    version: env.DEPLOY_VERSION,
    sha: env.DEPLOY_SHA,
    outcome: env.DEPLOY_OUTCOME,
    at: env.DEPLOY_AT,
    run_url: env.DEPLOY_RUN_URL,
  };
  try {
    process.stdout.write(`${JSON.stringify(merge(existing, entry))}\n`);
  } catch (err) {
    console.error(err.message);
    process.exit(1);
  }
}
