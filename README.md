<a name="unified-dns"></a>

<p align="center">
  <img src="assets/banner.svg" alt="Unified-DNS shield and wordmark. Unified protection. Simplified DNS.">
</p>

<p align="center"><strong>Unified protection. Simplified DNS.</strong></p>

<p align="center">
  <a href="https://github.com/westridaz/Unified-DNS/actions/workflows/production.yml"><img alt="Production" src="https://github.com/westridaz/Unified-DNS/actions/workflows/production.yml/badge.svg?branch=main"></a>
  <a href="https://github.com/westridaz/Unified-DNS/actions/workflows/validate.yml"><img alt="Validation" src="https://github.com/westridaz/Unified-DNS/actions/workflows/validate.yml/badge.svg?branch=main"></a>
</p>

<p align="center">
  <a href="https://github.com/westridaz/Unified-DNS/blob/production/STATISTICS.md"><img alt="Light" src="https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fraw.githubusercontent.com%2Fwestridaz%2FUnified-DNS%2Fproduction%2Fstatistics.json&amp;query=%24.profiles.light.outputRules&amp;label=Light&amp;suffix=%20rules"></a>
  <a href="https://github.com/westridaz/Unified-DNS/blob/production/STATISTICS.md"><img alt="Normal" src="https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fraw.githubusercontent.com%2Fwestridaz%2FUnified-DNS%2Fproduction%2Fstatistics.json&amp;query=%24.profiles.normal.outputRules&amp;label=Normal&amp;suffix=%20rules"></a>
  <a href="https://github.com/westridaz/Unified-DNS/blob/production/STATISTICS.md"><img alt="Pro" src="https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fraw.githubusercontent.com%2Fwestridaz%2FUnified-DNS%2Fproduction%2Fstatistics.json&amp;query=%24.profiles.pro.outputRules&amp;label=Pro&amp;suffix=%20rules"></a>
  <a href="https://github.com/westridaz/Unified-DNS/blob/production/STATISTICS.md"><img alt="Ultimate" src="https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fraw.githubusercontent.com%2Fwestridaz%2FUnified-DNS%2Fproduction%2Fstatistics.json&amp;query=%24.profiles.ultimate.outputRules&amp;label=Ultimate&amp;suffix=%20rules"></a>
  <a href="https://github.com/westridaz/Unified-DNS/blob/production/STATISTICS.md"><img alt="Security" src="https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fraw.githubusercontent.com%2Fwestridaz%2FUnified-DNS%2Fproduction%2Fstatistics.json&amp;query=%24.profiles.security.outputRules&amp;label=Security&amp;suffix=%20rules"></a>
</p>

<p align="center">
  <a href="docs/oisd-integration.md"><img alt="OISD Big" src="https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fraw.githubusercontent.com%2Fwestridaz%2FUnified-DNS%2Fproduction%2Fstatistics.json&amp;query=%24.profiles%5B%27oisd-big%27%5D.outputRules&amp;label=OISD%20Big&amp;suffix=%20rules"></a>
  <a href="docs/oisd-integration.md"><img alt="OISD Small" src="https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fraw.githubusercontent.com%2Fwestridaz%2FUnified-DNS%2Fproduction%2Fstatistics.json&amp;query=%24.profiles%5B%27oisd-small%27%5D.outputRules&amp;label=OISD%20Small&amp;suffix=%20rules"></a>
  <a href="docs/oisd-integration.md"><img alt="NSFW Big" src="https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fraw.githubusercontent.com%2Fwestridaz%2FUnified-DNS%2Fproduction%2Fstatistics.json&amp;query=%24.profiles%5B%27oisd-nsfw%27%5D.outputRules&amp;label=NSFW%20Big&amp;suffix=%20rules"></a>
  <a href="docs/oisd-integration.md"><img alt="NSFW Small" src="https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fraw.githubusercontent.com%2Fwestridaz%2FUnified-DNS%2Fproduction%2Fstatistics.json&amp;query=%24.profiles%5B%27oisd-nsfw-small%27%5D.outputRules&amp;label=NSFW%20Small&amp;suffix=%20rules"></a>
</p>

<p align="center">
  <a href="docs/standalone-subscriptions.md"><img alt="Blocklist" src="https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fraw.githubusercontent.com%2Fwestridaz%2FUnified-DNS%2Fproduction%2Fstatistics.json&amp;query=%24.profiles.blocklist.outputRules&amp;label=Blocklist&amp;suffix=%20rules"></a>
  <a href="docs/standalone-subscriptions.md"><img alt="Allowlist" src="https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fraw.githubusercontent.com%2Fwestridaz%2FUnified-DNS%2Fproduction%2Fstatistics.json&amp;query=%24.profiles.allowlist.outputRules&amp;label=Allowlist&amp;suffix=%20rules"></a>
</p>

<p align="center">
  <a href="https://westridaz.github.io/Unified-DNS/">Live Dashboard</a> ·
  <a href="#adguard-home-installation">Installation</a> ·
  <a href="#documentation">Documentation</a>
</p>

<a name="live-status"></a>

## Live statistics

[![Unique blocked domain entries](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fraw.githubusercontent.com%2Fwestridaz%2FUnified-DNS%2Fproduction%2Fstatistics.json&query=%24.globalStatistics.uniqueBlockedDomainEntries&label=Unique%20blocked%20domains)](https://westridaz.github.io/Unified-DNS/#statistics)
[![Combined blocking rule count](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fraw.githubusercontent.com%2Fwestridaz%2FUnified-DNS%2Fproduction%2Fstatistics.json&query=%24.globalStatistics.blockingRules&label=Blocking%20rules)](https://westridaz.github.io/Unified-DNS/#statistics)
[![Available subscriptions](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fraw.githubusercontent.com%2Fwestridaz%2FUnified-DNS%2Fproduction%2Fstatistics.json&query=%24.globalStatistics.subscriptionCount&label=Subscriptions)](https://westridaz.github.io/Unified-DNS/#statistics)

**Scheduled builds:** [Every 6 hours](#automatic-updates). Counts describe published list content. See the [counting method](docs/production.md#global-statistics).

The [production report](https://github.com/westridaz/Unified-DNS/blob/production/STATISTICS.md) shows global domain and rule totals, per-profile counts, changes since the previous publication, and build and source health metrics. For automation, use [statistics.json](https://raw.githubusercontent.com/westridaz/Unified-DNS/production/statistics.json), [build metadata](https://raw.githubusercontent.com/westridaz/Unified-DNS/production/lists/metadata.json), and the [checksum manifest](https://raw.githubusercontent.com/westridaz/Unified-DNS/production/lists/checksums.sha256). Pin downloads to the same [production commit](https://github.com/westridaz/Unified-DNS/commits/production/) when verifying multiple files together.

AdGuard Home may display a different count depending on how it processes rules and combines enabled lists. Scheduled runs can succeed without publishing a new release, so the timestamp in the report is the last publication time.

The [publication history dashboard](https://westridaz.github.io/Unified-DNS/#history) offers per-publication and daily UTC views, profile comparisons, and historical global totals. See [history storage and verification](docs/history.md).

## Subscription URLs

Copy the production URL for your chosen AdGuard Home subscription.

## Available filtering profiles

### HaGeZi

| Profile | Intended use | Upstream feed | Subscription |
| --- | --- | --- | --- |
| Light | Conservative ad and tracker filtering for devices or services sensitive to blocking. | [HaGeZi Multi Light](https://raw.githubusercontent.com/hagezi/dns-blocklists/main/adblock/light.txt) | [unified-light.txt](https://raw.githubusercontent.com/westridaz/Unified-DNS/production/lists/unified-light.txt) |
| Normal | Balanced ad, tracker, and threat filtering for everyday use. | [HaGeZi Multi Normal](https://raw.githubusercontent.com/hagezi/dns-blocklists/main/adblock/multi.txt) | [unified-normal.txt](https://raw.githubusercontent.com/westridaz/Unified-DNS/production/lists/unified-normal.txt) |
| Pro | Stricter privacy and telemetry filtering. | [HaGeZi Multi Pro](https://raw.githubusercontent.com/hagezi/dns-blocklists/main/adblock/pro.txt) | [unified-pro.txt](https://raw.githubusercontent.com/westridaz/Unified-DNS/production/lists/unified-pro.txt) |
| Ultimate | Broadest general-purpose profile, with greater potential for breakage. | [HaGeZi Multi Ultimate](https://raw.githubusercontent.com/hagezi/dns-blocklists/main/adblock/ultimate.txt) | [unified-ultimate.txt](https://raw.githubusercontent.com/westridaz/Unified-DNS/production/lists/unified-ultimate.txt) |
| Security | Threat-focused filtering for malware, phishing, and other malicious domains. | [HaGeZi Threat Intelligence Feeds](https://raw.githubusercontent.com/hagezi/dns-blocklists/main/adblock/tif.txt) | [unified-security.txt](https://raw.githubusercontent.com/westridaz/Unified-DNS/production/lists/unified-security.txt) |

Start with **Normal** for everyday use or **Light** if you prefer a conservative setup. Enable one general-purpose profile initially because the lists overlap. Choose **Security** if your main goal is threat-focused filtering. Its scope differs from the general-purpose profiles, so its larger rule count does not make it the next tier.

<a name="oisd-subscriptions"></a>

### OISD

| Profile | Purpose | Official upstream | Subscription |
| --- | --- | --- | --- |
| Unified OISD Big | Broad general-purpose filtering | [Big](https://big.oisd.nl/) | [unified-oisd-big.txt](https://raw.githubusercontent.com/westridaz/Unified-DNS/production/lists/unified-oisd-big.txt) |
| Unified OISD Small | Smaller, ad-focused general-purpose filtering | [Small](https://small.oisd.nl/) | [unified-oisd-small.txt](https://raw.githubusercontent.com/westridaz/Unified-DNS/production/lists/unified-oisd-small.txt) |
| Unified OISD NSFW | Adult-content filtering | [NSFW](https://nsfw.oisd.nl/) | [unified-oisd-nsfw.txt](https://raw.githubusercontent.com/westridaz/Unified-DNS/production/lists/unified-oisd-nsfw.txt) |
| Unified OISD NSFW Small | Adult-content filtering scoped to domains in the Tranco top million | [NSFW Small](https://nsfw-small.oisd.nl/) | [unified-oisd-nsfw-small.txt](https://raw.githubusercontent.com/westridaz/Unified-DNS/production/lists/unified-oisd-nsfw-small.txt) |

Choose one general-purpose profile. The OISD adult-content profiles serve a separate purpose and use only their respective upstream lists. For direct upstream use, follow [OISD’s AdGuard Home setup](https://oisd.nl/setup/adguardhome). See the [integration and verification report](docs/oisd-integration.md).

### Blocklist

[Subscription](https://raw.githubusercontent.com/westridaz/Unified-DNS/production/lists/blocklist.txt) · [Edit rules](https://github.com/westridaz/Unified-DNS/edit/main/custom/blocklist.txt) · [Edit source URLs](https://github.com/westridaz/Unified-DNS/edit/main/custom/blocklist-sources.txt) · [Attribution](https://raw.githubusercontent.com/westridaz/Unified-DNS/production/attribution/blocklist.txt)

### Allowlist

[Subscription](https://raw.githubusercontent.com/westridaz/Unified-DNS/production/lists/allowlist.txt) · [Edit rules](https://github.com/westridaz/Unified-DNS/edit/main/custom/allowlist.txt) · [Edit source URLs](https://github.com/westridaz/Unified-DNS/edit/main/custom/allowlist-sources.txt) · [Attribution](https://raw.githubusercontent.com/westridaz/Unified-DNS/production/attribution/allowlist.txt)

Use [Manage Custom Rules](https://github.com/westridaz/Unified-DNS/actions/workflows/manage-rules.yml) to analyze or propose batches of local domains and AdGuard Home DNS rules. Use [Manage External Sources](https://github.com/westridaz/Unified-DNS/actions/workflows/add-source.yml) to analyze or inspect external feeds and propose registration, removal, or updates. Both default to analysis. For a draft PR, select **Approve workflows to run** and wait for the required `validate` check. [Standalone subscription guide](docs/standalone-subscriptions.md#manage-local-rules-from-github-actions)

Input files and generated rules are public. Keep credentials, private hostnames, and internal service details out of them.

## AdGuard Home installation

1. Open the AdGuard Home web interface and go to **Filters → DNS blocklists**.
2. Select **Add blocklist → Add a custom list**.
3. Enter a recognizable name such as **Unified-DNS Normal**, paste the corresponding subscription URL, and save.
4. Confirm the list is enabled and displays a rule count after downloading. Use **Check for updates** to fetch it again if needed.
5. Check the **Query Log** to confirm that the devices you want to filter are using AdGuard Home and that their queries match the expected rules.

Add **Blocklist** under **Filters → DNS blocklists**. Add **Allowlist** under **Filters → DNS allowlists**. AdGuard Home v1.0.0 rejects adding an empty subscription, so wait until it contains a rule. The [standalone guide](docs/standalone-subscriptions.md) covers syntax, approved external feeds, and migration from shared rules.

<a name="documentation"></a>

## Features

Unified-DNS compiles independent DNS filtering profiles for [AdGuard Home](https://github.com/AdguardTeam/AdGuardHome) with the official [AdGuard Hostlist Compiler](https://github.com/AdguardTeam/HostlistCompiler). The production configuration includes five HaGeZi profiles, four OISD profiles, and two standalone subscriptions.

- Independent AdGuard Home filtering profiles with stable production URLs.
- Shared custom blocking rules, exceptions, and compile-time exclusions.
- Published rule counts, source health, build metadata, and SHA-256 checksums.
- Validated releases with blocking-rule safeguards and an atomic branch update.

## Upstream sources

The five HaGeZi profiles and four OISD profiles each use one independent provider feed in Adblock format. The [source registry](config/sources.json) records the feed URLs, enable flags, attribution, and licenses. The [profile configuration](config/profiles.json) defines the feed mappings and shared rules.

See the [upstream review](docs/upstream-sources.md), [candidate analysis](docs/source-analysis.md), and [multi-source trial](docs/multi-source-trial.md) for evaluated feeds and the evidence behind those evaluations.

## Customization

| File | Effect |
| --- | --- |
| [Blacklist](custom/blacklist.txt) | Adds blocking rules such as `\|\|ads.example.com^` to HaGeZi and the general-purpose OISD profiles. |
| [Whitelist](custom/whitelist.txt) | Adds AdGuard exceptions such as `@@\|\|allowed.example.com^` to HaGeZi and the general-purpose OISD profiles. |
| [Exclusions](custom/exclusions.txt) | Removes matching normalized rules during compilation using the Hostlist Compiler’s wildcard syntax. Custom whitelist exceptions survive matching exclusions. |

For a change specific to your own network, use **Filters → Custom filtering rules** in AdGuard Home. For repository changes, follow the [contribution guide](CONTRIBUTING.md#rules-and-sources). In a local checkout, setting a registry entry’s `enabled` flag to `false` omits it from all profiles that reference it. The OISD adult-content profiles omit all shared rules and exclusions.

## Automatic updates

The [Production workflow](https://github.com/westridaz/Unified-DNS/actions/workflows/production.yml) is scheduled daily at **00:17, 06:17, 12:17, and 18:17 UTC**. Relevant changes to `main` and manual dispatches also trigger it. GitHub may delay scheduled runs. AdGuard Home fetches releases on its own filter update schedule. [GitHub Actions workflow guide](docs/workflows.md)

The workflow serializes runs, verifies the previous release, and stages the complete approved profile set before updating the branch. Required source failures, invalid snapshots, and blocking-rule counts below the configured limits stop publication and preserve the previous release. One guarded Git push publishes the full snapshot. If the rules, notices, and release docs are unchanged and both statistics reports are current, the release and its checksums stay as they are. See the [production guide](docs/production.md) for policy, verification, and rollback.

## Troubleshooting

| Symptom | What to check |
| --- | --- |
| A site or app stops working | Find the blocked hostname and matching rule in the Query Log. Try a local exception for that hostname or a lighter profile, then [report a false positive](https://github.com/westridaz/Unified-DNS/issues/new?template=false-positive.yml). |
| A domain you expected to be blocked still resolves | Confirm the client uses AdGuard Home, the list is enabled, and its last update succeeded. Check the Query Log for allow rules or cached responses, then [report missed blocking](https://github.com/westridaz/Unified-DNS/issues/new?template=missed-blocking.yml) if needed. |
| A subscription fails to download | Check that the exact subscription URL opens from a network that can reach GitHub, then check connectivity from the AdGuard Home host. Use **Check for updates** after resolving the error. |
| The publication timestamp looks old | Compare the production report with the latest workflow run. A successful unchanged run retains the existing release, and a failed run preserves the last verified one. |

For other questions and safe reporting guidance, see [Support](SUPPORT.md) and the [security policy](SECURITY.md).

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for local builds, tests, rule changes, and source proposals. The [issue forms](https://github.com/westridaz/Unified-DNS/issues/new/choose) cover false positives, missed blocking, source suggestions, and bugs.

## Releases

Unified-DNS versions the source project using [Semantic Versioning](https://semver.org/). GitHub Releases identify source versions. Blocklist subscriptions continue to follow the `production` branch and update on its own schedule. See the [changelog](CHANGELOG.md) and [release checklist](docs/release-checklist.md).

## Credits and licensing

Unified-DNS and its custom rules are licensed under the [GNU General Public License v3.0](LICENSE). HaGeZi maintains the upstream [DNS Blocklists](https://github.com/hagezi/dns-blocklists) under [GPL-3.0](https://raw.githubusercontent.com/hagezi/dns-blocklists/main/LICENSE). AdGuard maintains the [GPL-3.0 Hostlist Compiler](https://github.com/AdguardTeam/HostlistCompiler/blob/v3.0.0/LICENSE).

Generated lists retain upstream attribution and license notices. See the [redistribution and corresponding-source requirements](docs/upstream-sources.md#attribution-and-redistribution) before redistributing them.

Brand assets include the [banner](assets/banner.svg), [light logo](assets/logo-light.svg), [dark logo](assets/logo-dark.svg), and [favicon](assets/favicon.svg).
