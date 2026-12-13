import { test } from "node:test";
import assert from "node:assert/strict";
import { isTag } from "../scripts/semver.mjs";

test("accepts release and prerelease tags", () => {
  assert.equal(isTag("v1.2.3"), true);
  assert.equal(isTag("v0.1.0-alpha.1"), true);
});

test("rejects malformed tags", () => {
  for (const bad of ["1.2.3", "v1.2", "v1.2.3\n", "v01.2.3", "v1.2.3 ", ""]) {
    assert.equal(isTag(bad), false, JSON.stringify(bad));
  }
});
