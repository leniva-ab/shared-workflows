# shared-workflows

Central reusable workflows for `leniva-ab`. Each is `on: workflow_call`; the inputs are typed and
documented in the workflow file. Jobs that need a GitHub token get it from the identity broker
action, pinned by commit SHA. Until the broker is live these workflows cannot mint tokens
(each file's header says what it waits for).

| Workflow | Purpose |
|---|---|
| `release-tag.yml` | Validates the version, tags the caller's commit and creates the release (role `release`). |
| `pr-policy.yml` | Checks the PR title and commits (`scripts/pr-policy.mjs`) and posts the `pr-policy` check run (role `governance`). Dependabot and Renovate commits are exempt from sign-off, by bot user ID. |
| `report.yml` | Writes the caller's `contract-results.json` to the `status` branch of `platform-manifest` (role `reporter`). |
| `deploy.yml` | Verifies policy bundle and image attestations, authenticates to GCP or AWS with GitHub OIDC, then runs OpenTofu. |
| `org-config-apply.yml` | Applies `org-config`, then seeds repositories that have no commits through `repo-templates`. |
| `workflow-lint.yml` | Runs actionlint and the pin check on the caller's workflows. |

`deploy.yml` reads two files from its working directory:

- `bundles.json`: `{"<owner_id>": {"repo": "owner/policy-repo", "tag": "v...", "sha256": "<hex>"}}`
- `image.json`: `{"image": "ghcr.io/owner/name", "digest": "sha256:<hex>", "tag": "v..."}`

`tofu init` gets `-backend-config=backend.hcl` when that file exists in the working directory. OpenTofu
reads `terraform.tfvars` there automatically, so it needs no flag.

`scripts/check-pins.mjs` enforces the `uses:` rules: local paths, `leniva-ab/<repo>/...@main` or a
40-hex SHA, and GitHub-owned actions by 40-hex SHA with a `# vX.Y.Z` comment.

Development: `mise install`, then `mise x -- make lint test`.
