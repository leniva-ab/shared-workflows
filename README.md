# shared-workflows

Central reusable workflows for `leniva-ab`. Each is `on: workflow_call`; the inputs are typed and
documented in the workflow file. Jobs that need a GitHub token get it from the identity broker
action, pinned by commit SHA. Until the broker is live these workflows cannot mint tokens
(each file's header says what it waits for).

| Workflow | Purpose |
|---|---|
| `release-tag.yml` | Validates the version, tags the caller's commit and creates the release (role `release`). |
| `pr-policy.yml` | Checks the PR title and commits (`scripts/pr-policy.mjs`) and posts the `pr-policy` check run (role `governance`). Dependabot and Renovate commits are exempt from sign-off, by bot user ID. |
| `report.yml` | Writes the caller's `contract-results.json` and `runs.json` (last run per workflow, keyed by workflow name with the caller workflow file `path`; inputs `owner`, `workflow-name`, `conclusion`) to the `status` branch of `platform-manifest` (role `reporter`). The caller grants `id-token: write` and `actions: read`, calls report with `if: always()` and passes `conclusion: ${{ needs.<job>.result }}`, so cancelled and skipped runs are recorded. A `success` or `failure` run without the results artifact fails the job. |
| `deploy.yml` | Verifies policy bundle and image attestations, authenticates to GCP or AWS with GitHub OIDC, then runs OpenTofu. |
| `org-config-apply.yml` | Applies `org-config`, then seeds repositories that have no commits through `repo-templates`. |
| `workflow-lint.yml` | Runs actionlint and the pin check on the caller's workflows. |

`deploy.yml` reads two files from its working directory:

- `bundles.json`: `{"<owner_id>": {"repo": "owner/policy-repo", "tag": "policy-<sha>", "sha256": "<hex>"}}`
- `image.json`: `{"image": "ghcr.io/owner/name", "digest": "sha256:<hex>", "tag": "v..."}`

The `reader` token is scoped to the policy repositories named in `bundles.json`, so the `leniva-ab-reader`
App must be installed on them. After each bundle passes its sha256 and attestation checks, `deploy.yml`
copies it to `policy-bundles/<owner_id>.tar.gz` in the working directory. The OpenTofu root passes that file
to the broker module (`bundles`) and fails `plan` when it is missing or does not match the pin; see the
identity-broker-deploy README.

`tofu init` gets `-backend-config=backend.hcl` when that file exists in the working directory. OpenTofu
reads `terraform.tfvars` there automatically, so it needs no flag.

`org-config-apply.yml` probes each `repositories.yaml` entry with `templates` for commits after `tofu apply`,
with a `reader` token scoped to those entries. A repository the token does not cover answers 404, which fails
the run, so the `leniva-ab-reader` App must be installed on all repositories, new ones included.

Before seeding, the `add-repositories` job adds each repository to be seeded to the org-admin App installation
with an `installer` token. It reads the repository variables `IBROKER_ENTERPRISE` and
`IBROKER_ORG_ADMIN_SLUG`. Without the enterprise it only warns and names the repository to add; the seed job
then fails until an owner admin adds it to the org-admin App installation. Rerun the seed job after that.
Only repositories with `templates` are added: other repositories and other roles' installations are not.

`scripts/check-pins.mjs` enforces the `uses:` rules: local paths, reusable workflows as
`leniva-ab/<repo>/.github/workflows/...@main`, any other `leniva-ab/<repo>/...` by a 40-hex SHA, and
GitHub-owned actions by 40-hex SHA with a `# vX.Y.Z` comment.

Development: `mise install`, then `mise x -- make lint test`.
