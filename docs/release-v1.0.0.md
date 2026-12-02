# Unified-DNS v1.0.0 release notes

Unified-DNS v1.0.0 is the first stable source release. This is a source-only GitHub release. It supports five AdGuard Home filtering profiles backed by HaGeZi feeds and shared custom rules. Use the existing [subscription URLs](https://github.com/westridaz/Unified-DNS/blob/v1.0.0/README.md#subscription-urls) for ongoing updates.

- **Choose a profile.** Light, Normal, Pro, and Ultimate cover different general-purpose filtering needs. Security uses a dedicated threat feed.
- **Retrieve matching sources.** Production commits now include exact upstream inputs, an input manifest, build configuration, and licensing notices. The first preservation-enabled publication is [`263d3a6`](https://github.com/westridaz/Unified-DNS/tree/263d3a63897a9e5b5303c0d7e22b04bf6a9be7c8). See the [source preservation guide](https://github.com/westridaz/Unified-DNS/blob/v1.0.0/docs/source-preservation.md).
- **Verify production.** Each published snapshot has a SHA-256 manifest, build metadata, and a statistics report. Publication applies blocking-rule safeguards and retains the previous release on failure.
- **Use the site and documentation.** The GitHub Pages site presents subscription links, published statistics, source attribution, and AdGuard Home setup. The project includes contribution, support, and security guides.
- **Review source trials.** OISD Big and ShadowWhisperer Malware remain experimental. The production registry continues to use the five enabled HaGeZi feeds.

## Known limitations

- Production snapshots published before preservation lack original input hashes. Reconstructed output does not establish exact historical input identity.
- Aggressive profiles can block legitimate services. See the [troubleshooting guide](https://github.com/westridaz/Unified-DNS/blob/v1.0.0/README.md#troubleshooting).
- Published statistics describe the last successful publication. An unchanged build retains its previous timestamp, and the site may show statistics as unavailable if the reports cannot be fetched or disagree.
- The original npm advisories were cleared in the release candidate. See the [dependency security review](https://github.com/westridaz/Unified-DNS/blob/v1.0.0/docs/v1.0.0-security-review.md) and [readiness report](https://github.com/westridaz/Unified-DNS/blob/v1.0.0/docs/v1.0.0-readiness.md) for verification scope.
- The release review verified AdGuard Home v1.0.0 in an isolated Linux instance. Other client versions and platforms were outside that test.
