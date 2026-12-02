# Unified-DNS v1.1.1

Unified-DNS v1.1.1 improves the production dashboard, historical statistics, and subscription documentation for AdGuard Home. The eleven subscription URLs and filtering behavior are unchanged.

- The dashboard shows production health, the latest stable source release, the last successful publication, the subscription count, and the six-hour build schedule. An unchanged successful run can keep the previous publication time. Confirmed failures, stale publications, and unavailable data have distinct statuses.
- Checksummed metadata now records unique blocked domain entries, combined blocking and exception rule counts, and cross-subscription duplicate entries. The historical charts show global rule totals and measured unique-domain counts. Older observations retain gaps where unique-domain data was unavailable. [Counting method](https://github.com/westridaz/Unified-DNS/blob/main/docs/production.md#global-statistics)
- The README now uses four centered badge rows and consolidates profile details with subscription links. The **Production** and **Validation** workflow display names are shorter, with the same workflow behavior and required check.
- The production guide records the OISD Big timeout and successful manual recovery. The failed run preserved the prior snapshot. [Recovery record](https://github.com/westridaz/Unified-DNS/blob/main/docs/production.md#oisd-big-timeout-on-2-december-2026)

This is a source-only release. Generated lists, attribution, matching source archives, checksums, and history remain on the [production branch](https://github.com/westridaz/Unified-DNS/tree/production). Use the existing [AdGuard Home subscription URLs](https://github.com/westridaz/Unified-DNS#subscription-urls).

Global counts describe published list content. They do not measure blocked requests or expand wildcard and regex coverage. Workflow health and stable version depend on public GitHub data being available. AdGuard Home v1.0.0 rejects a comment-only subscription at import, so add Allowlist after it contains an exception. See the [verification results and measured overhead](https://github.com/westridaz/Unified-DNS/blob/main/docs/v1.1.1-readiness.md).
