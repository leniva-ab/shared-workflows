import { test } from "node:test";
import assert from "node:assert/strict";
import { merge } from "./merge-deploys.mjs";

const entry = (over = {}) => ({
  environment: "prod",
  version: "v1.0.0",
  sha: "a".repeat(40),
  outcome: "success",
  at: "2026-12-14T10:00:00Z",
  run_url: "https://github.com/o/r/actions/runs/2",
  ...over,
});

test("merge adds a new environment", () => {
  const out = merge({ environments: { dev: { version: "v0" } } }, entry());
  assert.deepEqual(Object.keys(out.environments).sort(), ["dev", "prod"]);
  assert.deepEqual(out.environments.prod, {
    version: "v1.0.0",
    sha: "a".repeat(40),
    outcome: "success",
    at: "2026-12-14T10:00:00Z",
    run_url: "https://github.com/o/r/actions/runs/2",
  });
});

test("merge starts from no file", () => {
  assert.deepEqual(Object.keys(merge(null, entry()).environments), ["prod"]);
});

test("later deploy wins", () => {
  const newer = entry({ version: "v2", at: "2026-12-14T11:00:00Z" });
  assert.equal(merge({ environments: { prod: newer } }, entry()).environments.prod.version, "v2");
  assert.equal(merge({ environments: { prod: entry() } }, newer).environments.prod.version, "v2");
});

test("failure is recorded without replacing the last success's version", () => {
  const out = merge({ environments: { prod: entry() } }, entry({ version: "v2", outcome: "failure", sha: "b".repeat(40), at: "2026-12-14T11:00:00Z" }));
  assert.equal(out.environments.prod.version, "v1.0.0");
  assert.equal(out.environments.prod.sha, "a".repeat(40));
  assert.equal(out.environments.prod.outcome, "failure");
  assert.equal(out.environments.prod.last_failure_at, "2026-12-14T11:00:00Z");
});

test("a success after a failure clears the failure marker", () => {
  const failed = merge({ environments: { prod: entry() } }, entry({ outcome: "failure", at: "2026-12-14T11:00:00Z" }));
  const out = merge(failed, entry({ version: "v3", at: "2026-12-14T12:00:00Z" }));
  assert.equal(out.environments.prod.version, "v3");
  assert.equal(out.environments.prod.outcome, "success");
  assert.equal("last_failure_at" in out.environments.prod, false);
});

test("an older failure does not overwrite a newer failure", () => {
  const failed = merge({ environments: { prod: entry() } }, entry({ outcome: "failure", at: "2026-12-14T12:00:00Z" }));
  const out = merge(failed, entry({ outcome: "failure", at: "2026-12-14T11:00:00Z" }));
  assert.equal(out.environments.prod.last_failure_at, "2026-12-14T12:00:00Z");
});

test("a first failure records unknown, never the unverified tag", () => {
  const out = merge(null, entry({ outcome: "failure", version: "v-unverified" }));
  assert.equal(out.environments.prod.version, "unknown");
  assert.equal(out.environments.prod.last_failure_at, "2026-12-14T10:00:00Z");
});

test("merge rejects a successful deploy without a version", () => {
  assert.throws(() => merge(null, entry({ version: "" })), /version/);
});

test("merge rejects an outcome outside success and failure", () => {
  assert.throws(() => merge(null, entry({ outcome: "cancelled" })), /outcome/);
});

test("merge rejects a sha that is not 40 hex characters", () => {
  assert.throws(() => merge(null, entry({ sha: "abc" })), /sha/);
});

test("merge rejects a timestamp that is not RFC3339", () => {
  assert.throws(() => merge(null, entry({ at: "yesterday" })), /at must/);
});

test("merge does not mutate its input", () => {
  const existing = { environments: {} };
  merge(existing, entry());
  assert.deepEqual(existing, { environments: {} });
});

test("merge rejects an empty or reserved environment name", () => {
  for (const environment of [undefined, "", "__proto__", "constructor", "prototype"]) {
    assert.throws(() => merge(null, entry({ environment })), /environment/);
  }
});
