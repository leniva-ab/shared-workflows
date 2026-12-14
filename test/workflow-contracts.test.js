import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (name) => readFileSync(new URL(`../.github/workflows/${name}`, import.meta.url), "utf8");

// The step blocks of one job, keyed by step id, as raw text.
function steps(text) {
  const out = {};
  for (const block of text.split(/\n(?=      - )/)) {
    const id = block.match(/^      - id: (\S+)/m)?.[1];
    if (id) out[id] = block;
  }
  return out;
}

test("deploy reader token covers the policy repositories from bundles.json", () => {
  const s = steps(read("deploy.yml").split("\n  report-deploy:")[0]);
  assert.match(s["policy-repos"], /\.repo \| split\("\/"\)\[1\]/);
  assert.match(s.ibroker, /role: reader/);
  assert.match(s.ibroker, /repositories: \$\{\{ steps\.policy-repos\.outputs\.repositories \}\}/);
});

test("deploy writes each verified bundle where the OpenTofu root reads it", () => {
  const text = read("deploy.yml");
  const verify = text.slice(text.indexOf("Verify the policy bundles"), text.indexOf("Authenticate to GCP"));
  const check = verify.indexOf("sha256sum --check");
  const attest = verify.indexOf("gh attestation verify \"$file\"");
  const copy = verify.indexOf('cp "$file" "policy-bundles/$id.tar.gz"');
  assert.ok(check > 0 && attest > check && copy > attest, "copy only after the sha256 and attestation checks");
  assert.ok(text.indexOf("policy-bundles/") < text.indexOf("tofu plan"));
});

test("org-config-apply probes templated repositories with a token scoped to them", () => {
  const s = steps(read("org-config-apply.yml"));
  assert.match(s.reader, /role: reader/);
  assert.match(s.reader, /repositories: \$\{\{ steps\.templated\.outputs\.names \}\}/);
  assert.match(s.empty, /GH_TOKEN: \$\{\{ steps\.reader\.outputs\.token \}\}/);
  assert.match(s.empty, /exit 1/);
});

test("org-config-apply adds new repositories to the org-admin installation before seeding", () => {
  const text = read("org-config-apply.yml");
  const job = text.slice(text.indexOf("  add-repositories:"), text.indexOf("  seed:"));
  assert.match(text, /seed:\n    needs: \[apply, add-repositories\]/);
  assert.match(job, /role: installer/);
  assert.match(job, /"enterprise_organization_installation_repositories":"write"/);
  assert.match(job, /app_slug == \$slug/);
  assert.match(job, /repositories\/add/);
  assert.match(job, /id-token: write\n    env:/);
  assert.doesNotMatch(job, /contents: read/);
});

test("org-config-apply seeds without an enterprise after a warning with the owner step", () => {
  const text = read("org-config-apply.yml");
  const job = text.slice(text.indexOf("  add-repositories:"), text.indexOf("  seed:"));
  const seed = text.slice(text.indexOf("  seed:"));
  assert.match(job, /if: env\.ENTERPRISE == ''\n        run: \|\n[^]*::warning::Add \$name to the org-admin App installation[^]*the seed job fails until you do\. Then rerun the seed job\./);
  assert.match(job, /id: installer\n        if: env\.ENTERPRISE != ''/);
  assert.match(seed, /!cancelled\(\) && needs\.apply\.result == 'success'/);
  assert.match(seed, /needs\.add-repositories\.result == 'success' \|\| needs\.add-repositories\.result == 'skipped'/);
  assert.match(seed, /empty_repositories != '\[\]'/);
});

test("report records the last run per workflow on the status branch for the input owner", () => {
  const text = read("report.yml");
  assert.match(text, /owner:\n[^]*default: \$\{\{ github\.repository_owner \}\}/);
  assert.match(text, /conclusion:\n[^]*required: true/);
  assert.doesNotMatch(text, /leniva-ab\/platform-manifest/);
  const step = text.slice(text.indexOf("Write runs.json"));
  assert.match(step, /merge-runs\.mjs/);
  assert.match(step, /branch: "status"/);
  assert.match(step, /\?ref=status/);
  assert.match(step, /HTTP 409/);
  assert.match(text, /persist-credentials: false/);
  assert.doesNotMatch(text, /schedule:/);
});

test("report writes runs.json for a caller without a results artifact", () => {
  const text = read("report.yml");
  assert.match(text, /- id: artifact\n[^]*continue-on-error: true\n[^]*actions\/download-artifact/);
  assert.match(text, /Write contract-results\.json[^]*if: steps\.artifact\.outcome == 'success'/);
  const step = text.slice(text.indexOf("Write runs.json"));
  assert.match(step, /if: always\(\)\n/);
  assert.match(step, /RUN_API_TOKEN: \$\{\{ github\.token \}\}/);
  assert.match(step, /GH_TOKEN="\$RUN_API_TOKEN" gh api "repos\/\$GITHUB_REPOSITORY\/actions\/runs/);
});

test("report records cancelled runs and fails on a missing artifact for success or failure", () => {
  const s = steps(read("report.yml"));
  for (const id of ["node", "artifact", "ibroker"]) assert.match(s[id], /\n        if: always\(\)\n/, id);
  const text = read("report.yml");
  assert.match(text, /- uses: actions\/checkout@\S+ # v\S+\n        if: always\(\)/);
  assert.match(text, /- uses: actions\/setup-node@\S+ # v\S+\n        if: always\(\)/);
  const guard = text.slice(text.indexOf("Fail on a missing results artifact"), text.indexOf("- id: ibroker"));
  assert.match(guard, /if: always\(\) && steps\.artifact\.outcome == 'failure' && \(inputs\.conclusion == 'success' \|\| inputs\.conclusion == 'failure'\)/);
  assert.match(guard, /exit 1/);
});

test("deploy publishes the deployed version to the status branch for the input owner", () => {
  const text = read("deploy.yml");
  assert.match(text, /owner:\n[^]*default: \$\{\{ github\.repository_owner \}\}/);
  assert.doesNotMatch(text, /leniva-ab\/platform-manifest/);
  assert.doesNotMatch(text, /schedule:/);
  const job = text.slice(text.indexOf("\n  report-deploy:"));
  assert.match(job, /needs: deploy\n/);
  assert.match(job, /if: always\(\) && needs\.deploy\.outputs\.started == 'true' && \(needs\.deploy\.result == 'success' \|\| needs\.deploy\.result == 'failure'\)/);
  assert.match(job, /permissions:\n      id-token: write\n    steps:/);
  assert.match(job, /role: reporter/);
  assert.match(job, /repositories: platform-manifest/);
  assert.match(job, /persist-credentials: false/);
  assert.match(job, /merge-deploys\.mjs/);
  assert.match(job, /branch: "status"/);
  assert.match(job, /\?ref=status/);
  assert.match(job, /HTTP 409/);
  assert.match(job, /DEPLOY_OUTCOME: \$\{\{ needs\.deploy\.result \}\}/);
  assert.doesNotMatch(job, /github\.token/);
});

test("deploy job reports whether it started and which version it deploys", () => {
  const text = read("deploy.yml");
  assert.match(text, /outputs:\n      started: \$\{\{ steps\.started\.outputs\.started \}\}\n      version: \$\{\{ steps\.version\.outputs\.version \}\}/);
  const s = steps(text.split("\n  report-deploy:")[0]);
  assert.match(s.started, /echo "started=true" >> "\$GITHUB_OUTPUT"/);
  assert.match(s.version, /\.tag \/\/ empty/);
});

test("deploy only exports a version that matches the tag guard", () => {
  const s = steps(read("deploy.yml").split("\n  report-deploy:")[0]);
  assert.match(s.version, /\^\[A-Za-z0-9\._\+-\]\{1,128\}\$/);
  assert.equal((s.version.match(/echo "version=/g) ?? []).length, 1);
  assert.match(s.version, /then echo "version=\$tag" >> "\$GITHUB_OUTPUT"; fi/);
});

test("deploy validates the cloud input before it marks the deploy as started", () => {
  const s = steps(read("deploy.yml").split("\n  report-deploy:")[0]);
  const check = s.started.indexOf('case "$CLOUD"');
  const mark = s.started.indexOf('echo "started=true"');
  assert.ok(check > 0 && mark > check, "started=true only after the validation");
});

test("report records the caller workflow file path from workflow_ref", () => {
  const text = read("report.yml");
  assert.match(text, /RUN_WORKFLOW_REF: \$\{\{ github\.workflow_ref \}\}/);
  assert.match(text, /RUN_REPOSITORY: \$\{\{ github\.repository \}\}/);
});
