# Production blocklists

From the repository root with Node.js 24, run `npm ci` and `npm run build:production`. The command builds every profile approved for publication in the central profile configuration. The development CLI writes to `lists/`. The production CLI writes to `production/lists/`.

The production output contains one `unified-<profile>.txt` file per selected profile, `metadata.json`, and `checksums.sha256`. Each list includes project and upstream attribution, retained upstream notices, its build timestamp, and the actual rule count. Rule bodies use ascending JavaScript string order and have no duplicates. Identical inputs and configuration produce identical rule bodies. Build timestamps, durations, and checksums can change between runs.

Verify the files from the repository root.

```sh
(cd production/lists && sha256sum -c checksums.sha256)
```

The versioned JSON metadata records output sizes, SHA-256 digests, rule counts split into blocking rules and exceptions, source IDs, upstream attribution and download status, and compilation durations in milliseconds. Blocking counts include every non-exception rule, including address mappings and rules with DNS modifiers. Rejected counts measure normalized rule candidates removed by Hostlist Compiler's input validation. They exclude comments, duplicates removed later, compression, and local exclusions. Invalid input lines and required download failures abort the build and are reported by the command. Per-profile duration includes preparing inputs first used by that profile. Total duration includes staged list validation, measured before writing the manifest and switching the snapshot.

## Global statistics

Production counts the published rule bodies during checksum validation. Combined blocking and exception rule counts sum the respective emitted rules across all subscriptions. A repeated rule in several subscriptions contributes to each subscription's count.

Unique blocked domain entries count distinct literal hostnames from plain exact-host (`|example.org^`) and subdomain (`||example.org^`) blocking rules (including the `$important` modifier), and hosts mappings to `0.0.0.0`, `127.0.0.1`, `::`, or `::1`. The count folds ASCII case and removes a trailing dot. It treats an exact and a subdomain rule with the same hostname as one entry and keeps explicit parent and child hostnames distinct. It does not expand suffix coverage or enumerate wildcard and regex matches. Exceptions, rules with other modifiers, and other address mappings contribute no domain entries. Combined rule totals still count those valid emitted rules in their respective categories.

Cross-subscription duplicates count the extra memberships of a hostname after deduplicating within each subscription. For example, a hostname that appears in three subscriptions contributes one unique entry and two duplicates. Counts describe list content and cannot measure blocked DNS requests or predict resolver decisions.

Global figures are stored in checksummed build metadata and publication history. Older records can provide combined counts from their per-profile totals. Unique-domain measurements are unavailable until a release records them.

The dashboard checks GitHub's latest stable release and latest completed production workflow. A recent successful run can support an Operational status even if unchanged filtering content kept the previous publication time. The dashboard flags confirmed run failures, publications with no recent health evidence after two six-hour intervals, and unavailable data separately.

## Rule-count protection

[Production policy](../config/production.json) sets a minimum number of blocking rules for each profile, including the first build. Subsequent builds also enforce the allowed fractional reduction from the current successful build. The default allows a drop of up to 20%, subject to the absolute floor. Exceptions cannot satisfy either guard. Review the upstream feeds and exclusions before adjusting the policy for an intentional reduction.

Run builds against the same production directory or restore the previous snapshot on a fresh runner to apply the relative check. Fresh directories apply the configured absolute floors.

## GitHub Actions publication

The **Production** workflow runs at 00:17, 06:17, 12:17, and 18:17 UTC every day. Changes to compilation inputs, scripts, or release documentation on `main` also trigger it. To run it manually, open **Actions → Production → Run workflow**, select `main`, and click **Run workflow**. GitHub may delay scheduled jobs. The workflow compiles the latest `main` when its job starts and serializes production runs.

The publication job uses the built-in `GITHUB_TOKEN` with `contents: write` to update the dedicated `production` branch. Checkout does not persist credentials, and the push step configures authentication for the built-in token. Pull request validation runs separately with read access. Configure repository rules to permit the Actions bot to create and update `production`. Production triggers are limited to `main`.

A fresh runner verifies the previous release before using its counts as the reduction baseline. On the first release, the absolute floors apply. After validation, the publisher checks the configured list set and their manifest, compares list content and notices while ignoring the generated timestamp and HaGeZi’s timestamp-based release markers, and compares the release documentation. If those are unchanged and both statistics reports are present with the current JSON schema and the previous release has a verified source archive, the existing files, checksums, and metadata remain current. Otherwise, the publisher exports the approved lists, metadata, and manifest under `lists/` and includes both statistics reports, the release README, the GPL-3.0 license, and upstream attribution in one commit. The job summary reports the latest attempted build's verified statistics, including when publication is skipped because content is unchanged.

## Adding approved profiles

Development builds include all configured profiles. For a local full-snapshot review, run `PRODUCTION_INCLUDE_REVIEW=1 npm run build:production`. Candidate output is local. The publisher requires exactly the approved profile set, and rejects dropping any profile already present in the previous release. Historical snapshots remain valid against their own manifests. A new provider profile uses its configured absolute floor and has no release-to-release delta on first publication. Existing provider profiles keep both checks. Standalone Blocklist and Allowlist allow zero rules and deliberate edits that remove any number of rules. See the [standalone guide](standalone-subscriptions.md).

## Matching source archive

The production workflow sets `PRODUCTION_PRESERVE_SOURCES=1` to stage the exact downloaded inputs and the build configuration with the snapshot. Use that variable when rehearsing publication locally. The publisher verifies the archive and commits it next to the lists. The public `lists/` directory retains its existing file names and metadata format. See [source preservation](source-preservation.md) for retrieval, checksums and retention.

## Statistics and source health

[Publication history](history.md) is staged and verified in the same commit as the lists, statistics, and source archive. The first changed publication backfills verifiable records from the existing branch.

Each published release includes [STATISTICS.md](https://github.com/westridaz/Unified-DNS/blob/production/STATISTICS.md) and [statistics.json](https://raw.githubusercontent.com/westridaz/Unified-DNS/production/statistics.json) at the branch root. They include changes from the preceding release and the publication timestamp recorded immediately before the successful push. Rule-count badges read total rules, including exceptions, from that JSON. Missing reports or a statistics schema change trigger publication even if the filtering rules are unchanged. Monitoring-only runs with current reports keep the existing release timestamp, files, and checksums.

An exact duplicate input is a repeated, identical normalized rule among a profile's valid inputs. The build counts excess occurrences before exclusions, deduplication, and compression. The count excludes differences in rule syntax or modifiers and cannot identify which compiler transformation removed a given occurrence. Downloads record total elapsed time including retries and backoff. Local sources have no download duration.

The job summary shows each attempted source, any failed attempts, and the terminal error if compilation stops. Sources reached before the failure appear in the summary, so a failed run may show fewer than the configured number of upstreams. Size checks compare valid rule counts with the same source ID and URL in the preceding release. The default warning thresholds are below 50% or above 150% of the previous count, configurable via `sourceRuleRatio` in [config/production.json](../config/production.json). A size warning alone allows publication. An unavailable or invalid required source and a profile below its blocking-rule floor still fail the run and preserve the prior release.

See the [source analysis guide](source-analysis.md) for offline fixtures, live comparison, and candidate recommendations.

## AdGuard Home subscription URLs

These URLs serve the latest published snapshot on the `production` branch. In AdGuard Home, open **Filters → DNS blocklists → Add blocklist → Add a custom list**, enter a name, and paste the URL for your chosen profile. Start with one general-purpose profile. Security is the threat-focused profile.

| Profile | URL |
| --- | --- |
| Light | [unified-light.txt](https://raw.githubusercontent.com/westridaz/Unified-DNS/production/lists/unified-light.txt) |
| Normal | [unified-normal.txt](https://raw.githubusercontent.com/westridaz/Unified-DNS/production/lists/unified-normal.txt) |
| Pro | [unified-pro.txt](https://raw.githubusercontent.com/westridaz/Unified-DNS/production/lists/unified-pro.txt) |
| Ultimate | [unified-ultimate.txt](https://raw.githubusercontent.com/westridaz/Unified-DNS/production/lists/unified-ultimate.txt) |
| Security | [unified-security.txt](https://raw.githubusercontent.com/westridaz/Unified-DNS/production/lists/unified-security.txt) |

For consistent downloads across several requests, pin raw URLs to the same release commit SHA. See the [upstream licensing and corresponding-source requirements](upstream-sources.md#attribution-and-redistribution).

## Recovery and rollback

### OISD Big timeout on 2 December 2026

The push-triggered run after PR #28 failed during compilation at 05:29 CET. The maintainer reported that OISD Big returned `ETIMEDOUT` after three download attempts. GitHub recorded compilation as failed and both snapshot verification and publication as skipped. [Failed run](https://github.com/westridaz/Unified-DNS/actions/runs/46810148849)

The manually dispatched run on the same source revision verified the previous release, completed compilation and verification, and published at 05:38 CET. Its metadata records a successful first-attempt OISD Big download. The new production commit directly follows the previous snapshot, and its statistics point to that same parent. The failed run added no production commit or history entry. Both snapshots passed checksum, attribution, source archive, and history verification for all eleven subscriptions. [Successful run](https://github.com/westridaz/Unified-DNS/actions/runs/46811196445) · [Previous snapshot](https://github.com/westridaz/Unified-DNS/tree/486f82cbab2aff90c8372e45cd4dd8ecccc6d948) · [Recovered snapshot](https://github.com/westridaz/Unified-DNS/tree/a090ddd70f06faa08add4bff04148cdb6ea6a24d)


Production requires a filesystem with symlink support and atomic rename. Each build stages files in a private generation directory. A single rename switches the `production/lists` pointer after validation. If compilation fails, the current pointer stays where it is. A successful build keeps the immediately previous generation for rollback. To read a consistent set across multiple file opens, resolve the pointer once and use that generation while it is retained.

After an interrupted run, confirm that no production build is active. Run `readlink production/lists` to identify the current generation, then check its manifest. Remove the stale `production/.compile-lock` directory and abandoned `production/.compile-*` work directories after confirming they belong to the interrupted build. An interrupted run may also leave an unreferenced `production/.snapshot-*` directory. Keep the current generation and any verified rollback generation. The next successful build prunes older snapshots.

To roll back locally on Linux, pause production builds and identify a previous `.snapshot-*` directory. Confirm all entries in its checksum manifest pass verification, then swap the pointer atomically. Replace the sample directory name with the verified one.

```sh
previous_snapshot=.snapshot-EXAMPLE
(cd "production/$previous_snapshot" && sha256sum -c checksums.sha256) &&
  ln -s "$previous_snapshot" production/.rollback-lists &&
  mv -Tf production/.rollback-lists production/lists
```

The restored local snapshot becomes the baseline for the next local build.

If automated publication fails, open the failed step in the Actions run. Fix the source, configuration, checksum, or repository permission error, then dispatch a new run from `main`. A fetch or checksum failure on an existing baseline stops publication. Restore the complete verified snapshot from a known-good release commit if the release branch was manually damaged. A rejected push leaves the remote release intact. A new run fetches the latest baseline before attempting another push.

For GitHub rollback, pause the production workflow, restore the complete list directory, release documents, statistics reports, and its matching source archive from a verified older release in a single new commit on `production`, and verify the checksums. Re-enable the workflow once the cause is resolved. Subsequent builds use the restored release as their baseline.
