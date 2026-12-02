# v1.0.0 release checklist

- [x] Review the [readiness report](v1.0.0-readiness.md), run `npm ci`, `npm run validate`, `npm test`, and `actionlint`, and confirm zero findings in `npm audit --json`.
- [x] Verify public access to the first preservation-enabled production commit and its manifest, exact input files, configuration, and notices. Retain the matching source as described in the [source retention plan](source-preservation.md). [Verified production commit](https://github.com/westridaz/Unified-DNS/tree/263d3a63897a9e5b5303c0d7e22b04bf6a9be7c8)
- [x] Confirm a successful Pages deployment and record all ten maintainer-confirmed [live smoke checks](v1.0.0-readiness.md#website).
- [x] Confirm PR #13 merged and the resulting `main` revision passed validation. [Validation run](https://github.com/westridaz/Unified-DNS/actions/runs/46746311331)
- [x] Confirm both package manifests specify `1.0.0` and finalize the [changelog](../CHANGELOG.md) and [release notes](release-v1.0.0.md).
- [x] Verify the production workflow and compare all five public subscriptions, the checksums, and the published reports against the verified production commit. [Production run](https://github.com/westridaz/Unified-DNS/actions/runs/46746311497)
- [ ] Obtain explicit maintainer approval, then tag the verified source commit on `main` as `v1.0.0` and publish a source-only GitHub Release using the finalized notes. Keep subscriptions on the `production` branch.
- [ ] Verify the tag, source archives, and release-note links after publication.

## v1.1.0 source-only release checklist

- [x] Verify version `1.1.0` in both package manifests and prepare the [changelog](../CHANGELOG.md) and [release notes](release-v1.1.0.md).
- [x] Verify all eleven public subscriptions, Politie DNS, both attribution files, metadata, history and exact matching sources. Reproduce the snapshot from archived inputs and test a no-op publication against a local remote.
- [x] Run `npm ci`, `npm audit --json`, `npm run validate`, `npm test`, and `actionlint`. Record AdGuard Home import and DNS behavior checks.
- [x] Review production workflow triggers, permissions, source safety, repository growth, and recommended branch protection in the [readiness report](v1.1.0-readiness.md).
- [x] Exercise the website in Chromium at desktop and mobile sizes and run axe in both themes.
- [x] Verify PR #25 merged and Pages deployed from the merged revision. Record the maintainer's ten successful live Pages smoke tests.
- [x] Record active main branch protection and successful scheduled and manual production runs. See the [final approval evidence](v1.1.0-readiness.md#final-approval-evidence) for the source of each result.
- [x] Complete release preparation and record the GO recommendation. Review the [final source-only release text](release-v1.1.0.md).
### Publication steps

- [ ] After the approval PR merges and publication is explicitly authorized, tag the verified `main` commit as `v1.1.0` and publish the source-only GitHub Release. Keep generated blocklists on the production branch.
- [ ] Verify the tag, GitHub source archives, and release-note links after publication.

## v1.1.1 source-only release checklist

- [x] Confirm merged PRs #27, #28, and #29, version consistency, the [changelog](../CHANGELOG.md), and the [final release text](release-v1.1.1.md).
- [x] Verify all eleven public subscriptions, global totals, attribution, checksums, exact source archives, and publication history. Replay the archived inputs and rehearse an unchanged publication.
- [x] Verify dashboard health and charts, the latest stable version, and desktop and mobile layouts in both themes with Chromium and axe. Verify the live Pages deployment and the rendered README.
- [x] Verify branch protection compatibility and document the OISD timeout and recovery. Run dependency installation, configuration validation, automated tests, the audit, and workflow linting. Record the [GO recommendation and verification evidence](v1.1.1-readiness.md).
- [ ] After approval and merge, tag the verified `main` revision as `v1.1.1` and publish the source-only GitHub Release when authorized.
- [ ] Verify the tag, source archives, and release-note links after publication.

## v1.2.0 source-only release checklist

- [x] Confirm merged PRs #32 through #35 and closed, unmerged test drafts #36 and #37.
- [x] Verify version `1.2.0` in both manifests, the [changelog](../CHANGELOG.md), and the [proposed release notes](release-v1.2.0.md).
- [x] Validate all eleven profiles, run the full test suite, audit dependencies, and lint the workflows.
- [x] Verify public subscription checksums, attribution, source archives, and publication history. Replay archived inputs and rehearse unchanged publication locally.
- [x] Verify the latest Website deployment and run Chromium and axe against the dashboard with current production data.
- [x] Verify the restored `main`-restricted registration environment and record the public Pages access limitation. [Readiness report](v1.2.0-readiness.md)
- [ ] After review, merge, and explicit publication approval, tag the verified `main` commit as `v1.2.0` and publish the source-only GitHub Release.
- [ ] Verify the tag, source archives, and release-note links after publication.
