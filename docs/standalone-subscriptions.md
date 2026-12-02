# Standalone Blocklist and Allowlist

Both subscriptions are for AdGuard Home and run independently of provider feeds. Add Blocklist under **Filters → DNS blocklists** and Allowlist under **Filters → DNS allowlists**. Use **Add a custom list** in the respective section.

| Subscription | Production URL | Public inputs |
| --- | --- | --- |
| Blocklist | [blocklist.txt](https://raw.githubusercontent.com/westridaz/Unified-DNS/production/lists/blocklist.txt) | [Edit rules](https://github.com/westridaz/Unified-DNS/edit/main/custom/blocklist.txt) · [Edit source URLs](https://github.com/westridaz/Unified-DNS/edit/main/custom/blocklist-sources.txt) |
| Allowlist | [allowlist.txt](https://raw.githubusercontent.com/westridaz/Unified-DNS/production/lists/allowlist.txt) | [Edit rules](https://github.com/westridaz/Unified-DNS/edit/main/custom/allowlist.txt) · [Edit source URLs](https://github.com/westridaz/Unified-DNS/edit/main/custom/allowlist-sources.txt) |

The URLs become available after the first expanded production publication. **Input files, archived feeds, and published rules are public.** Keep internal hostnames, private URLs, tokens, and credentials out of them.

## Source attribution

The published headers link to [Blocklist attribution](https://raw.githubusercontent.com/westridaz/Unified-DNS/production/attribution/blocklist.txt) and [Allowlist attribution](https://raw.githubusercontent.com/westridaz/Unified-DNS/production/attribution/allowlist.txt). These files list sources, licenses, and upstream comments in their original language. Required notices and unclassified comments remain in the lists. The matching source archive retains exact upstream bytes.

Production verifies each attribution file against its SHA-256 digest in `lists/metadata.json`, which is itself covered by `lists/checksums.sha256`. It publishes attribution with the lists, historical statistics, and source archive in the same commit.

## Syntax

Use one domain or native AdGuard Home DNS rule per line. Blank lines and comments are accepted. A plain domain becomes an exact-host block such as `|example.com^` or an exact-host exception such as `@@|example.com^`. Use native `||example.com^` or `@@||example.com^` when subdomains should match too. Use exceptions only in Allowlist and blocking rules only in Blocklist. Supported native DNS patterns include regex and wildcard rules accepted by Hostlist Compiler. Scoped DNS modifiers `client`, `ctag`, `dnstype`, and `denyallow`, plus `important`, are supported. Rule-disabling and response-rewriting modifiers are rejected.

The compiler normalizes and deduplicates entries and applies [compile-time exclusions](../custom/exclusions.txt) to both lists. Local builds support `npm run compile -- --profile blocklist` and `npm run compile -- --profile allowlist`. Empty standalone lists produce valid zero-rule production files. AdGuard Home v1.0.0 rejects adding comment-only subscriptions, so add them after they contain a rule. An isolated instance accepted both populated feeds and verified exact-host blocking and both plain-domain and native-exception precedence.

## Manage local rules from GitHub Actions

Use [**Actions → Manage Custom Rules**](https://github.com/westridaz/Unified-DNS/actions/workflows/manage-rules.yml) from `main` to edit the local Blocklist or Allowlist. Use **Manage External Sources** for external feed URLs and their licensing review.

1. Choose **Subscription** (`blocklist` or `allowlist`) and **Operation** (`add` or `remove`).
2. Choose a **Matching method**. In the **rules** string input, use bare hostnames for domain modes. Native mode requires explicit AdGuard Home DNS syntax and the correct rule polarity.

   | Matching method | Blocklist example | Allowlist example |
   | --- | --- | --- |
   | `exact-host` | `\|example.com^` | `@@\|example.com^` |
   | `include-subdomains` | `\|\|example.com^` | `@@\|\|example.com^` |
   | `native-rules` | `\|\|example.com^$dnstype=A,important` | `@@\|\|example.com^$dnstype=A,important` |

3. Leave **Mode** at `analyze` to preview changes. Review the summary and download the `custom-rules-analysis` JSON artifact for the normalized rules, invalid entries, and duplicates. Production overlap uses exact rule strings and literal hostnames from a verified snapshot. It does not evaluate parent/subdomain coverage, modifier interactions, or effective DNS filtering. Removing a local rule can leave a hostname blocked by another rule or subscription.
4. Rerun with `prepare-rules-pr` to propose the changes. A valid batch with changes opens a draft touching only `custom/blocklist.txt` or `custom/allowlist.txt`. A single invalid entry rejects the whole batch. Removal matches normalized local rules at the requested scope and reports missing entries.
5. Review the diff, select **Approve workflows to run**, and wait for the required `validate` check. Normal branch protection applies. After a maintainer merges the PR, Production rebuilds, validates and atomically publishes the subscription snapshot when the production content changes.

The workflow accepts up to **16 KiB of UTF-8 input and 250 entries**. GitHub also caps the overall dispatch input payload at 65,535 characters. Separate hostnames with commas, whitespace or newlines. Use one native rule per line so commas in modifiers and regexes stay intact. If the web form makes multiline input inconvenient, dispatch with the GitHub CLI and pass the batch from a public text file.

```sh
gh workflow run manage-rules.yml --ref main \
  -f subscription=blocklist -f operation=add -f matching=native-rules \
  -f mode=analyze -F rules=@public-rules.txt
```

Blank lines and full-line comments are ignored. Internationalized hostnames are normalized to ASCII. **Treat all inputs, reports, and proposed rules as public.** [Repository setup and draft validation](#repository-setup-and-draft-validation)

## Propose a feed from GitHub Actions

1. Open [**Actions → Manage External Sources**](https://github.com/westridaz/Unified-DNS/actions/workflows/add-source.yml) on `main`. Enter the public HTTPS feed URL and subscription. Leave the default operation at **analyze**. The execution log reports sanitized diagnostics and the summary shows copy-ready fields. The `external-source-analysis` JSON artifact includes the full receipt, observed field values, conflicts, rule counts, overlap, and source checksum.
2. Review declared claims separately from suggested values. Confirm the publisher's authority, the exact license grant, required attribution and notices, and permission to redistribute and archive the compiled mix. Review unresolved fields and provide overrides. Metadata discovery never follows links in a feed. For extra discovery, enter an explicit public plain-text `publisher_document_url` and review that document. Its HTTPS retrieval is bounded and rejects redirects, HTML and private addresses.
3. Rerun with **prepare-registration-pr** after explicit redistribution approval. Reuse the same source, subscription and optional document URL, then paste the `analysis_receipt` digest. The workflow reanalyzes the source and recomputes the receipt. A change to the bytes, source identity, or publisher document requires a new review. Verified receipt values fill optional fields, and manual fields override suggestions. Enter noncanonical license links and distinct evidence links explicitly before the workflow retrieves them. Alternatively supply `reviewed_sha256` and enter all reviewed fields manually. Both modes bind the proposal and subsequent compilation to the exact input checksum.
4. Review the draft, exact source checksum, license evidence, all notices, and the three file edits. Select **Approve workflows to run** and wait for the required `validate` check before normal review. Production checks the pinned bytes and archives the exact input.

GitHub supports up to 25 top-level dispatch inputs and a total input payload of 65,535 characters. The Run workflow form uses static fields, booleans and single-select choices. It cannot fill fields from an earlier run. The digest is a copyable comparison value. The workflow does not download prior artifacts or require a run ID or additional token permission. Review the summary in the workflow run you dispatched. Treat receipts as public data and keep private URLs and credentials out of all fields. [GitHub workflow dispatch reference](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax#onworkflow_dispatchinputs)

For example, this dispatch only analyzes the publisher's AdAway feed.

```sh
gh workflow run add-source.yml --ref main \
  -f source_url=https://raw.githubusercontent.com/AdAway/adaway.github.io/master/hosts.txt \
  -f subscription=blocklist -f operation=analyze
```

For a later approved draft, copy the digest into `analysis_receipt` and use **prepare-registration-pr** with the same URL and subscription. Leave `reviewed_license` at **auto** only when you have reviewed the receipt's single supported declaration. An absent declaration requires a manually selected and evidenced license. GitHub never sets the redistribution approval from the receipt.

### Inspect, remove or update a registered feed

- **Inspect** with no selector to list registered standalone feeds. The report separates checkout registration details from verified published counts and source checksums. Upstream is unchecked by default. To compare current bytes, set `source_selector` to an exact registered ID or URL and enable `check_upstream`. Legacy feeds without a reviewed pin show the upstream match as unavailable.
- **Prepare removal PR** with an exact `source_selector`. The summary previews the affected subscription and reports archived rule counts and exact overlap where available. It uses the published archive, so an unavailable upstream does not block removal. The draft removes the selected URL, registry entry, and any unshared preservation reference. Provider feeds, local rules and historical production commits remain intact.
- **Analyze an update** by selecting the existing source and optionally supplying a replacement `source_url`. Omit the URL to review new bytes at the same address. Use a newer immutable URL for a commit-pinned feed. The comparison uses the verified archive for the previous publication and reports checksums, accepted and unique added or removed rules, format, declared license, attribution, notice fingerprints and overlap. Exact source-rule changes can differ from compiled subscription changes after exclusions and deduplication.
- **Prepare update PR** with the same selector, URL and receipt digest after reviewing the comparison and renewing redistribution approval. Reanalysis must match both the proposed input and the comparison identity. The draft retains the source ID and updates its checksum and reviewed license metadata. Missing historical comparisons are reported when the feed has never been published.

A mutable URL with an approved checksum will stop a production update if upstream changes the bytes. Production retains the previous successful snapshot until a reviewed update or removal is merged. A commit-pinned URL avoids routine content drift. Standalone subscriptions already permit zero rules and do not inherit provider release-to-release floors. The proposal does not change any reduction thresholds, required provider checks, or atomic publication behavior.

### Repository setup and draft validation

Keep the `external-source-registration` environment restricted to `main`. Under **Settings → Actions → General → Workflow permissions**, keep the repository default at **Read repository contents and packages permissions** and enable **Allow GitHub Actions to create and approve pull requests**. GitHub combines creation and approval in this setting. Other workflows with pull-request write access can also use those capabilities, so review changes that grant write permissions. Both proposal workflows use the automatic `GITHUB_TOKEN` to open drafts and have no approval or merge step. A separate PAT or GitHub App is unnecessary. Analysis and proposal validation use read-only tokens. Only the draft creation job receives contents and pull-request write access.

After the workflow opens a draft, a maintainer with repository write access must open it and select **Approve workflows to run** in the merge box. GitHub puts pull-request workflows triggered by `GITHUB_TOKEN` into an approval-required state. The bot's branch push does not trigger validation. Wait for the required `validate` check to pass and review the proposed configuration normally. If a bot update requires another workflow approval, repeat the same step. Keep branch protection enabled. [GitHub token trigger behavior](https://docs.github.com/en/actions/concepts/security/github_token#when-github_token-triggers-workflow-runs)

The registration workflow switched from the legacy `EXTERNAL_SOURCE_PR_TOKEN` secret to the built-in token in v1.2.0. The maintainer confirmed removal of the obsolete secret after the successful native-token draft test. Keep the environment and its `main` branch restriction in place independently of secret cleanup. A dedicated legacy PAT can be revoked once any other consumers have migrated. [Registration verification](https://github.com/westridaz/Unified-DNS/pull/37)

The analyzer detects native AdGuard Home DNS rules, plain hostname lists, traditional hosts files, and mixtures of these formats. Analysis and production use the same normalization for external feeds. A hosts mapping using `0.0.0.0`, `127.0.0.1`, `::`, or `::1` becomes an exact-host block such as `|example.com^` for each valid alias. Hosts mappings do not produce exceptions. Plain hostnames still use the selected subscription's polarity. Native rules retain their explicit scope and supported modifiers.

Hosts files can contain a UTF-8 BOM, CRLF, multiple whitespace-separated aliases, and inline `#` comments. Standard localhost and loopback aliases and conventional local network boilerplate are counted separately. Other address mappings, malformed or ambiguous entries, mixed polarity, and browser-only syntax make the feed incompatible. The report counts original lines by detected format, normalized rules and duplicates, ignored boilerplate, and invalid or unsupported mappings. Hostname overlap ignores polarity and inherited suffix coverage.

Format compatibility and registration eligibility are separate. A DNS-compatible feed still needs reviewed redistribution evidence for a supported license, explicit maintainer approval, valid attribution, and a verified production overlap baseline to produce a draft. The compiler retains upstream comments for attribution and preserves the exact downloaded bytes, including inline notices, in the source archive.

## External feeds

List one HTTPS URL per line in the corresponding source file. Each URL requires a matching enabled Adblock registry entry with `standaloneKind` and an exact URL in a preservation policy entry with `allowStandalone: true`, license information, and the reviewed license document's SHA-256. A policy reference can be a verified publisher commit template or `null` when the exact reviewed input is preserved directly. Review attribution and redistribution rights before adding a URL. See [source preservation](source-preservation.md).

The downloader accepts only credential-free HTTPS URLs with the default port, without queries or fragments. It rejects IP literals, private or special-use IPv4 answers, and redirects. It pins the connection to the checked public IPv4 address and keeps normal TLS hostname verification. IPv6-only feeds are unsupported. Downloads have the existing timeout and size limits. A failed transfer, invalid rule, or missing preservation approval stops the snapshot update. The production archive records the exact downloaded bytes, URL, checksum, attributed license, and all four input files.

## Migrating shared rules

Existing [blacklist](../custom/blacklist.txt) and [whitelist](../custom/whitelist.txt) files continue to feed the same provider profiles. Existing entries are not copied automatically. For a particular AdGuard Home installation, add only the standalone subscriptions you need, and prefer placing each rule in one active source. Moving a block rule out of a shared file affects every provider subscription that formerly carried it. Add and verify the corresponding standalone subscription on affected installations before removing the shared entry. Verify shared exceptions in the Query Log too. A dedicated DNS allowlist can override blocks from a broader set of enabled filters, so moving a provider exception can broaden where it applies. Retain the shared rule if that change is undesirable.

The read-only [Verify OISD canonical inputs](../.github/workflows/verify-oisd.yml) compares canonical downloads with a pinned publisher commit on GitHub-hosted runners. It only verifies the inputs. **Production** handles publication.

The [first GitHub-hosted verification run](https://github.com/westridaz/Unified-DNS/actions/runs/46757464611) retrieved all four canonical feeds and matched them byte-for-byte to publisher commit [`a3e262e999ee2ea0a1e49f656c7ce7d0f72f26df`](https://github.com/sjhgvr/oisd/tree/a3e262e999ee2ea0a1e49f656c7ce7d0f72f26df). The comparison applies to the inputs served during that run. The maintainer subsequently approved enabling these profiles subject to the same build-time source checks.

## Preparing an approved feed registration

After reviewing the publisher's redistribution terms and required notices, create a local JSON file with `id`, `kind` (`blocklist` or `allowlist`), `name`, `description`, `url`, `homepage`, `license` (a supported identifier), `licenseUrl`, `attribution`, and `evidenceUrl` (the public evidence supporting redistribution). Run `npm run propose:feed -- approval.json --confirm-redistribution`.

Supply `licenseFile` for GPL-3.0 or a source-specific plain-text mirror. Official CC legal-code URLs use the pinned publisher document. Include `sourceSha256` for every non-GPL source and provide `copyright` and `notice` when required. Use a commit-pinned feed URL when possible. The command checks URL syntax and verifies the reviewed license document. It prints candidate changes to the registry, preservation policy, and source URL file. Review the evidence and apply the changes together in a pull request. The confirmation records the operator's attestation. Production still verifies the inputs and preserves the exact downloaded bytes. When an immutable publisher reference is available, review it and replace the proposed `null` reference with the appropriate policy.
