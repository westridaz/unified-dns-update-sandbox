# Security policy

Security reports should apply to the current `main` branch or the current published `production` release.

## Report a vulnerability

For a suspected vulnerability in the compiler, publication workflow, or repository integrity, check the [Security tab](https://github.com/westridaz/Unified-DNS/security) for a private reporting option. If it is unavailable, [open an issue](https://github.com/westridaz/Unified-DNS/issues/new) asking the maintainer to arrange a private channel. Keep the issue limited to the request for contact and share vulnerability details only in private.

Include the affected commit or release, the impact, and the smallest reproducible example you can share safely. Redact credentials, IP addresses, and private DNS data. Report AdGuard Home vulnerabilities through the [AdGuard Home security policy](https://github.com/AdguardTeam/AdGuardHome/security/policy).

Use the [issue forms](https://github.com/westridaz/Unified-DNS/issues/new/choose) for ordinary false positives, missed blocking, source suggestions, and bugs.

## External source proposals

Dispatch [Manage External Sources](https://github.com/westridaz/Unified-DNS/actions/workflows/add-source.yml) from `main` with public inputs only. The analyzer uses the same pinned public IPv4 and TLS downloader as standalone production feeds and rejects redirects. Feed contents are parsed as data, and the report omits raw rules. Keep repository workflow defaults read-only and restrict the registration environment to `main`. Only the draft creation job grants the automatic `GITHUB_TOKEN` contents and pull-request write access. GitHub’s repository setting for Actions-created PRs also permits workflows with the relevant write access to approve PRs. Review workflow permission changes carefully. Registration never approves a PR, and a maintainer must authorize its workflow runs before the required `validate` check can pass. See the [workflow setup](docs/standalone-subscriptions.md#propose-a-feed-from-github-actions).


## Custom rule proposals

Dispatch [Manage Custom Rules](https://github.com/westridaz/Unified-DNS/actions/workflows/manage-rules.yml) from `main`. Keep credentials, private hostnames and production DNS logs out of the workflow inputs. Submitted rules can be visible in analysis artifacts and draft PRs. The read-only job treats the bounded input as data and rejects the whole batch if any entry is invalid. The write-enabled job shares the main-restricted registration environment and accepts edits only to the selected standalone file. A maintainer still has to approve the workflow runs and review the draft under the existing branch protection rules.
