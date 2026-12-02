# GitHub Actions workflows

| Workflow | Purpose |
| --- | --- |
| [Manage External Sources](../.github/workflows/add-source.yml) | Analyze public HTTPS feeds, inspect registered standalone feeds, and prepare draft registration, removal, or update proposals. Registrations and updates require explicit redistribution review. |
| [Manage Custom Rules](../.github/workflows/manage-rules.yml) | Manually analyze batch additions or removals of local domains or native AdGuard Home DNS rules. A valid batch with changes can produce a draft PR for the selected standalone file. |
| [Dependabot Updates](../.github/dependabot.yml) | Check npm and GitHub Actions dependencies for updates weekly and open dependency PRs. GitHub manages the workflow from the Dependabot configuration. |
| [Production](../.github/workflows/production.yml) | Compile and verify all eleven subscriptions, then publish the production snapshot atomically when its content changes. Runs on the six-hour schedule, relevant changes to `main`, and manual dispatch. |
| [Validation](../.github/workflows/validate.yml) | Run configuration validation and automated tests on pushes and pull requests. The job reports the required `validate` check. |
| [Verify OISD canonical inputs](../.github/workflows/verify-oisd.yml) | Compare all four canonical OISD feeds byte-for-byte with files at a pinned publisher commit. Runs on manual dispatch and on PRs that change its workflow file. |
| [Website](../.github/workflows/pages.yml) | Build and deploy the dashboard to GitHub Pages after relevant changes to `main` or a manual dispatch from `main`. |

Both proposal workflows default to analysis and use read-only jobs for analysis and proposal validation. Only their dedicated draft jobs get contents and pull-request write access via the built-in `GITHUB_TOKEN`. Those jobs share the `external-source-registration` environment restricted to `main`. Keep repository workflow permissions read-only by default and enable **Allow GitHub Actions to create and approve pull requests** for draft creation. A maintainer with repository write access selects **Approve workflows to run** on each generated draft and waits for the required `validate` check. Draft review and merge follow the normal branch protection rules. [Standalone subscription procedures](standalone-subscriptions.md#manage-local-rules-from-github-actions) · [GitHub token behavior](https://docs.github.com/en/actions/concepts/security/github_token#when-github_token-triggers-workflow-runs)

## Historical verification

The three temporary workflow definitions below are absent from `main`. GitHub Actions can still list their historical runs in its sidebar.

| Historical entry | Verification evidence |
| --- | --- |
| Check Politie feed registration | [Registration verification](https://github.com/westridaz/Unified-DNS/actions/runs/46765936688) |
| Verify live external source analysis | [Live source analysis](https://github.com/westridaz/Unified-DNS/actions/runs/46821074944) |
| Verify live v1.1.1 dashboard | [Live dashboard verification](https://github.com/westridaz/Unified-DNS/actions/runs/46816036224) |

GitHub documents disabling workflows to stop future triggers. It offers no documented control to hide a historical sidebar entry independently of its runs. Keep these records and their artifacts as verification evidence. [GitHub workflow controls](https://docs.github.com/en/rest/actions/workflows)
