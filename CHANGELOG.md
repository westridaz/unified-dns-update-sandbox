# Changelog

## 1.2.0

- Add **Add External Source** to analyze public DNS feeds and propose standalone source registration after licensing and redistribution review.
- Use GitHub Actions' built-in `GITHUB_TOKEN` for draft proposals. Maintainers approve workflow runs manually and wait for the required `validate` check.
- Add **Manage Custom Rules** for batch editing local Blocklist and Allowlist domains or native AdGuard Home DNS rules. Both management workflows default to analysis.
- Rename the GitHub Pages workflow to **Website** and document the seven permanent workflows.

See the [source-only release notes](docs/release-v1.2.0.md) and [readiness report](docs/v1.2.0-readiness.md).

## 1.1.1

- Show production health, the latest stable source release, the last publication time, and the build schedule. Successful unchanged builds can remain operational.
- Publish checksummed global blocked domain entries, blocking and exception rule totals, subscription counts, and cross-subscription duplicate entries. Chart global counts alongside existing history metrics.
- Reorganize the README around four centered badge rows, global statistics, and consolidated subscription tables. Simplify the Production and Validation workflow display names.
- Document the OISD Big timeout and successful recovery. The failed compilation preserved the prior production snapshot.

See the [source-only release notes](docs/release-v1.1.1.md) and [readiness report](docs/v1.1.1-readiness.md).

## 1.1.0

- Enable four independent OISD subscriptions alongside the five existing HaGeZi profiles. Keep OISD adult-content filtering separate from shared general-purpose rules.
- Add independent AdGuard Home Blocklist and Allowlist subscriptions and retain existing provider custom rules. Include the approved Politie DNS feed in Blocklist.
- Publish compact standalone headers with source counts and links to checksummed attribution files that retain original-language notices.
- Publish checksummed history and add website provider filters, UTC charts, and publication tables for rule counts, list sizes, and build performance.
- Show every publication in the 24-hour and 7-day chart views. Add daily aggregation, labeled axes, profile comparison, and keyboard, pointer, and touch inspection. Keep zero, missing, and unchanged values distinct.
- Batch compilation I/O, add filtering regression coverage, and provide a standalone feed configuration proposal command that requires explicit redistribution confirmation.
- Keep the accessible names of copy and download controls aligned with their visible status text.

See the [source-only release notes](docs/release-v1.1.0.md) and [readiness report](docs/v1.1.0-readiness.md).

## 1.0.0

- Established five stable AdGuard Home subscriptions with verified snapshots, SHA-256 checksums, and production statistics.
- Added deterministic profile compilation, shared custom rules, and source overlap and multi-source trial tools.
- Added the GitHub Pages site, project branding, and contributor and support documentation.
- Fixed legacy production upgrades when statistics reports were missing and retained unchanged releases on repeat builds.
- Added checksummed matching source archives to production commits.
- Cleared the initial dependency audit findings with scoped overrides while retaining Hostlist Compiler 3.0.0.
- Preserved the native definition-list semantics of the website's live status and disabled persisted checkout credentials in validation CI.

This is the first stable source release. See the [release notes](docs/release-v1.0.0.md) and [readiness report](docs/v1.0.0-readiness.md).
