import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { chmodSync, mkdtempSync, readFileSync, cpSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const repo = new URL("..", import.meta.url).pathname;
const workflow = readFileSync(join(repo, ".github/workflows/report.yml"), "utf8");
const block = workflow.slice(workflow.indexOf("Write runs.json"));
const script = block.slice(block.indexOf("run: |\n") + 7).replace(/^ {10}/gm, "");

const SHA_A = "a".repeat(40);
const entryFor = (id, started) => ({ conclusion: "success", sha: SHA_A, run_id: id, run_started_at: started, url: `u${id}` });
const file = (workflows) => ({ sha: "blob1", content: Buffer.from(JSON.stringify({ workflows })).toString("base64") });

// Fake gh: GET n answers get.n (HTTP 404 text or JSON), PUT n answers put.n (empty = success, else stderr text, exit 1).
const FAKE_GH = `#!/bin/sh
d="$FAKE_DIR"
case "$*" in
  *actions/runs/*) echo 2026-12-14T10:00:00Z; exit 0 ;;
  *"-X PUT"*)
    n=$(( $(cat "$d/puts" 2>/dev/null || echo 0) + 1 )); echo $n > "$d/puts"
    cat > "$d/put.$n.body"
    if [ -s "$d/put.$n" ]; then cat "$d/put.$n" >&2; exit 1; fi
    exit 0 ;;
  *)
    n=$(( $(cat "$d/gets" 2>/dev/null || echo 0) + 1 )); echo $n > "$d/gets"
    cat "$d/get.$n"; if grep -q "HTTP 404" "$d/get.$n"; then exit 1; fi
    exit 0 ;;
esac
`;

function run({ gets, puts, ref = "o/r/.github/workflows/ci.yml@refs/heads/main" }) {
  const dir = mkdtempSync(join(tmpdir(), "report-runs-"));
  gets.forEach((g, i) => writeFileSync(join(dir, `get.${i + 1}`), typeof g === "string" ? g : JSON.stringify(g)));
  puts.forEach((p, i) => writeFileSync(join(dir, `put.${i + 1}`), p));
  writeFileSync(join(dir, "gh"), FAKE_GH);
  chmodSync(join(dir, "gh"), 0o755);
  cpSync(join(repo, "scripts"), join(dir, ".shared-workflows/scripts"), { recursive: true });
  const r = spawnSync("bash", ["-eo", "pipefail", "-c", script], {
    cwd: dir,
    encoding: "utf8",
    env: {
      PATH: `${dir}:${process.env.PATH}`,
      FAKE_DIR: dir,
      OWNER: "o", CALLER: "r", GITHUB_REPOSITORY: "o/r", RUN_API_TOKEN: "t",
      RUN_WORKFLOW: "ci", RUN_WORKFLOW_REF: ref, RUN_REPOSITORY: "o/r", RUN_CONCLUSION: "success", RUN_SHA: SHA_A, RUN_ID: "2", RUN_URL: "u2",
    },
  });
  const putBody = (n) => (existsSync(join(dir, `put.${n}.body`)) ? JSON.parse(readFileSync(join(dir, `put.${n}.body`), "utf8")) : null);
  const merged = (n) => JSON.parse(Buffer.from(putBody(n).content, "base64").toString());
  return { r, putBody, merged, puts: Number(existsSync(join(dir, "puts")) ? readFileSync(join(dir, "puts"), "utf8") : 0) };
}

test("the entry records the caller workflow file path", () => {
  const out = run({ gets: ["HTTP 404"], puts: [""] });
  assert.equal(out.merged(1).workflows.ci.path, ".github/workflows/ci.yml");
});

test("a workflow_ref outside .github/workflows fails the step", () => {
  const out = run({ gets: ["HTTP 404"], puts: [""], ref: "o/r/ci.yml@refs/heads/main" });
  assert.notEqual(out.r.status, 0);
  assert.equal(out.puts, 0);
});

test("a first create writes branch status without a sha", () => {
  const out = run({ gets: ["HTTP 404"], puts: [""] });
  assert.equal(out.r.status, 0, out.r.stderr);
  assert.equal(out.putBody(1).branch, "status");
  assert.equal("sha" in out.putBody(1), false);
  assert.deepEqual(Object.keys(out.merged(1).workflows), ["ci"]);
});

for (const code of ["409", "422"]) {
  test(`HTTP ${code} on the PUT re-reads, re-merges and retries once`, () => {
    const other = file({ deploy: entryFor(9, "2026-12-14T09:00:00Z") });
    const out = run({ gets: ["HTTP 404", other], puts: [`gh: HTTP ${code}`, ""] });
    assert.equal(out.r.status, 0, out.r.stderr);
    assert.equal(out.puts, 2);
    assert.equal(out.putBody(2).sha, "blob1");
    assert.deepEqual(Object.keys(out.merged(2).workflows).sort(), ["ci", "deploy"]);
  });
}

test("a second conflict fails the step", () => {
  const out = run({ gets: ["HTTP 404", "HTTP 404"], puts: ["HTTP 409", "HTTP 409"] });
  assert.notEqual(out.r.status, 0);
  assert.equal(out.puts, 2);
});

test("other PUT errors are not retried", () => {
  const out = run({ gets: ["HTTP 404"], puts: ["HTTP 500"] });
  assert.notEqual(out.r.status, 0);
  assert.equal(out.puts, 1);
});

test("a newer stored run is kept and nothing is written when unchanged", () => {
  const newer = file({ ci: entryFor(7, "2026-12-14T11:00:00Z") });
  const out = run({ gets: [newer], puts: [] });
  assert.equal(out.r.status, 0, out.r.stderr);
  assert.equal(out.puts, 0);
});
