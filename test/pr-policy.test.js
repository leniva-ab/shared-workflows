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
  const r = checkPR({ title: "feat: x", commits: [`${signed()}\n\n🤖 Generated with [Claude Code](https://x.invalid)`] });
  assert.equal(r.ok, false);
});

test("a human Co-Authored-By trailer passes", () => {
  const msg = `${signed()}\nCo-Authored-By: Pat Dev <pat@example.com>`;
  assert.equal(checkPR({ title: "feat: x", commits: [msg] }).ok, true);
});

test("allowlisted bot authors are exempt from sign-off only", () => {
  const unsigned = [{ message: "build(deps): bump x", authorId: 49699333 }];
  assert.equal(checkPR({ title: "build(deps): bump x", commits: unsigned, openerId: 49699333 }).ok, true);
  const renovate = [{ message: "chore(deps): bump y", authorId: 29139614 }];
  assert.equal(checkPR({ title: "chore(deps): bump y", commits: renovate, openerId: 29139614 }).ok, true);
  const human = [{ message: "fix: y", authorId: 1 }];
  assert.equal(checkPR({ title: "fix: y", commits: human, openerId: 49699333 }).ok, false);
  const botAi = [{ message: "fix: y\n\nCo-Authored-By: Claude <a@b.c>", authorId: 49699333 }];
  assert.equal(checkPR({ title: "fix: y", commits: botAi, openerId: 49699333 }).ok, false);
});

test("a forged bot author on a human-opened PR still needs sign-off", () => {
  const forged = [{ message: "fix: y", authorId: 49699333 }];
  const r = checkPR({ title: "fix: y", commits: forged, openerId: 1 });
  assert.equal(r.ok, false);
  assert.match(r.problems.join("\n"), /Signed-off-by/);
});

test("a commit count mismatch fails", () => {
  const r = checkPR({ title: "feat: x", commits: [signed()], commitCount: 251 });
  assert.equal(r.ok, false);
  assert.match(r.problems.join("\n"), /capped/);
  assert.equal(checkPR({ title: "feat: x", commits: [signed()], commitCount: 1 }).ok, true);
});

test("Code generated with protoc is not an AI footer", () => {
  const msg = `${signed()}\n\nCode generated with protoc.\nGenerated with care.`;
  assert.equal(checkPR({ title: "feat: x", commits: [msg] }).ok, true);
});

test("AI trailers and footers in the PR body fail", () => {
  for (const body of ["Co-Authored-By: Claude <a@b.c>", "🤖 Generated with [Claude Code](https://x.invalid)"]) {
    const r = checkPR({ title: "feat: x", body, commits: [signed()] });
    assert.equal(r.ok, false, body);
    assert.match(r.problems.join("\n"), /PR body/);
  }
});
