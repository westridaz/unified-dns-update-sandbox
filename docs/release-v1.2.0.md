# Unified-DNS v1.2.0

Unified-DNS v1.2.0 adds two GitHub Actions workflows for managing the standalone Blocklist and Allowlist for AdGuard Home.

- **Add External Source** checks a public HTTPS feed for DNS compatibility and reports rule counts, overlap, and license evidence. After reviewing the publisher's terms and explicitly approving redistribution and exact-byte archiving, a maintainer can request a draft registration PR. [PR #32](https://github.com/westridaz/Unified-DNS/pull/32)
- **Manage Custom Rules** previews additions and removals of local domains and native AdGuard Home DNS rules. It supports exact-host and subdomain matching, detects duplicates, rejects invalid batches, and reports what would change before opening a draft. [PR #34](https://github.com/westridaz/Unified-DNS/pull/34)
- Both workflows default to analysis. Draft creation uses `GITHUB_TOKEN`. On the draft, a maintainer selects **Approve workflows to run** and waits for the required `validate` check before normal review. [PR #33](https://github.com/westridaz/Unified-DNS/pull/33)
- The Pages workflow is now named **Website**. The workflow guide explains all seven permanent workflows. [PR #35](https://github.com/westridaz/Unified-DNS/pull/35)

All eleven AdGuard Home subscription URLs remain available. Existing filtering, source attribution, exact input archives, and publication history are preserved. Generated lists continue to publish atomically on the `production` branch. This is a source-only release.

[Workflow guide](workflows.md) · [Standalone subscriptions](standalone-subscriptions.md) · [Subscription URLs](../README.md#subscription-urls)
