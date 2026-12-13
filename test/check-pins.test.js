import { test } from "node:test";
import assert from "node:assert/strict";
import { checkUses } from "../scripts/check-pins.mjs";

const sha = "3d3c42e5aac5ba805825da76410c181273ba90b1";
const wf = (uses) => `jobs:\n  a:\n    steps:\n      - uses: ${uses}\n`;

test("accepted forms", () => {
  for (const u of [
    `actions/checkout@${sha} # v7.0.1`,
    `github/codeql-action@${sha} # v4.1.0-beta.1`,
    "./.github/actions/x",
    "leniva-ab/repo-templates/.github/workflows/seed.yml@main",
    `leniva-ab/identity-broker/action@${sha} # v0.1.0-alpha.1`,
    `leniva-ab/identity-broker/action@${sha}`,
  ]) {
    assert.deepEqual(checkUses(wf(u)), [], u);
  }
});

test("rejected forms", () => {
  for (const u of [
    "actions/checkout@v7",
    `actions/checkout@${sha}`,
    `jdx/mise-action@${sha} # v4.2.3`,
    "leniva-ab/repo-templates/.github/workflows/seed.yml@v1",
    "leniva-ab/identity-broker/action@main",
    "docker://alpine:3",
  ]) {
    assert.equal(checkUses(wf(u)).length, 1, u);
  }
});

test("reports each bad line once and ignores non-uses text", () => {
  const text = `name: x\n# uses: nope@v1\njobs:\n  a:\n    steps:\n      - run: echo "uses: x"\n      - uses: a/b@v1\n`;
  assert.equal(checkUses(text).length, 1);
});

test("flow-style and quoted uses are checked", () => {
  assert.equal(checkUses("steps:\n  - {name: a, uses: actions/checkout@v7}\n").length, 1);
  assert.equal(checkUses('steps:\n  - uses: "actions/checkout@v7"\n').length, 1);
  assert.deepEqual(checkUses(`steps:\n  - {uses: actions/checkout@${sha}}\n`).length, 1);
  assert.deepEqual(checkUses(`steps:\n  - uses: "actions/checkout@${sha} # v7.0.1"\n`), []);
});
