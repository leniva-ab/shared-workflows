import { test } from "node:test";
import assert from "node:assert/strict";
import { merge, workflowPath } from "./merge-runs.mjs";

const entry = (over = {}) => ({
  workflow: "ci",
  path: ".github/workflows/ci.yml",
  conclusion: "success",
  sha: "a".repeat(40),
  run_id: 2,
  run_started_at: "2026-12-14T10:00:00Z",
  url: "https://github.com/leniva-ab/x/actions/runs/2",
  ...over,
});

test("merge adds a new workflow", () => {
  const out = merge({ workflows: { deploy: { conclusion: "success" } } }, entry());
  assert.deepEqual(Object.keys(out.workflows).sort(), ["ci", "deploy"]);
  assert.deepEqual(out.workflows.ci, {
    conclusion: "success",
    path: ".github/workflows/ci.yml",
    sha: "a".repeat(40),
    run_id: 2,
    run_started_at: "2026-12-14T10:00:00Z",
    url: "https://github.com/leniva-ab/x/actions/runs/2",
  });
});

test("merge starts from no file", () => {
  assert.deepEqual(Object.keys(merge(null, entry()).workflows), ["ci"]);
});

test("merge keeps the later run_started_at", () => {
  const newer = entry({ run_id: 3, run_started_at: "2026-12-14T11:00:00Z" });
  const kept = merge({ workflows: { ci: newer } }, entry());
  assert.equal(kept.workflows.ci.run_id, 3);
  const replaced = merge({ workflows: { ci: entry() } }, newer);
  assert.equal(replaced.workflows.ci.run_id, 3);
});

test("merge records cancelled and skipped runs", () => {
  for (const conclusion of ["cancelled", "skipped", "failure"]) {
    assert.equal(merge(null, entry({ conclusion })).workflows.ci.conclusion, conclusion);
  }
});

test("merge rejects a conclusion outside the four values", () => {
  assert.throws(() => merge(null, entry({ conclusion: "neutral" })), /conclusion/);
});

test("merge rejects a sha that is not 40 hex characters", () => {
  assert.throws(() => merge(null, entry({ sha: "abc" })), /sha/);
});

test("merge does not mutate its input", () => {
  const existing = { workflows: {} };
  merge(existing, entry());
  assert.deepEqual(existing, { workflows: {} });
});

test("merge rejects an empty or reserved workflow name", () => {
  for (const workflow of [undefined, "", "__proto__", "constructor", "prototype"]) {
    assert.throws(() => merge(null, entry({ workflow })), /workflow/);
  }
});

test("merge rejects a path outside .github/workflows or without a yml extension", () => {
  for (const path of [undefined, "", "ci.yml", ".github/workflows/ci.txt", ".github/workflows/a/b.yml", "../.github/workflows/ci.yml"]) {
    assert.throws(() => merge(null, entry({ path })), /path/);
  }
  assert.equal(merge(null, entry({ path: ".github/workflows/ci.yaml" })).workflows.ci.path, ".github/workflows/ci.yaml");
});

test("workflowPath strips the repository prefix and the ref suffix", () => {
  assert.equal(workflowPath("o/r/.github/workflows/ci.yml@refs/heads/a@b", "o/r"), ".github/workflows/ci.yml");
  assert.equal(workflowPath("o/r/.github/workflows/ci.yml@refs/heads/main", "o/r"), ".github/workflows/ci.yml");
  assert.throws(() => workflowPath("x/y/.github/workflows/ci.yml@main", "o/r"), /workflow_ref/);
  assert.throws(() => workflowPath("o/r/.github/workflows/ci.yml", "o/r"), /workflow_ref/);
});
