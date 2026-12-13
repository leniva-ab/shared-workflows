import { test } from "node:test";
import assert from "node:assert/strict";
import { checkPR } from "../scripts/pr-policy.mjs";

const signed = (subject = "feat: x") => `${subject}\n\nSigned-off-by: A Dev <dev@example.com>`;

test("conventional title and signed-off commits pass", () => {
  const r = checkPR({ title: "feat: x", body: "", commits: [signed(), signed("fix: y")] });
  assert.deepEqual(r, { ok: true, problems: [] });
});

test("scoped and breaking titles pass", () => {
  assert.equal(checkPR({ title: "fix(api)!: drop field", commits: [signed()] }).ok, true);
});

test("a 73-character title fails", () => {
  const title = "feat: " + "a".repeat(67);
  assert.equal(title.length, 73);
  const r = checkPR({ title, commits: [signed()] });
  assert.equal(r.ok, false);
  assert.match(r.problems.join("\n"), /72/);
});

test("a 72-character title passes", () => {
  assert.equal(checkPR({ title: "feat: " + "a".repeat(66), commits: [signed()] }).ok, true);
});

test("a non-conventional title fails", () => {
  const r = checkPR({ title: "Add stuff", commits: [signed()] });
  assert.equal(r.ok, false);
  assert.match(r.problems.join("\n"), /Conventional/);
});

test("a commit without sign-off fails", () => {
  const r = checkPR({ title: "feat: x", commits: [signed(), "fix: y"] });
  assert.equal(r.ok, false);
  assert.match(r.problems.join("\n"), /Signed-off-by/);
});

test("an AI Co-Authored-By trailer fails", () => {
  for (const who of ["Claude", "Copilot", "GPT-5"]) {
    const msg = `${signed()}\nCo-Authored-By: ${who} <noreply@example.com>`;
    const r = checkPR({ title: "feat: x", commits: [msg] });
    assert.equal(r.ok, false, who);
    assert.match(r.problems.join("\n"), /AI/);
  }
});

test("a Generated with line fails", () => {
  const r = checkPR({ title: "feat: x", commits: [`${signed()}\n\nGenerated with a tool`] });
  assert.equal(r.ok, false);
});

test("a human Co-Authored-By trailer passes", () => {
  const msg = `${signed()}\nCo-Authored-By: Pat Dev <pat@example.com>`;
  assert.equal(checkPR({ title: "feat: x", commits: [msg] }).ok, true);
});

test("allowlisted bot authors are exempt from sign-off only", () => {
  const unsigned = [{ message: "build(deps): bump x", authorId: 49699333 }];
  assert.equal(checkPR({ title: "build(deps): bump x", commits: unsigned }).ok, true);
  const renovate = [{ message: "chore(deps): bump y", authorId: 29139614 }];
  assert.equal(checkPR({ title: "chore(deps): bump y", commits: renovate }).ok, true);
  const human = [{ message: "fix: y", authorId: 1 }];
  assert.equal(checkPR({ title: "fix: y", commits: human }).ok, false);
  const botAi = [{ message: "fix: y\n\nCo-Authored-By: Claude <a@b.c>", authorId: 49699333 }];
  assert.equal(checkPR({ title: "fix: y", commits: botAi }).ok, false);
});
