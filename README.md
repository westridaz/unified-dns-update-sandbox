# Unified-DNS production blocklists

This branch contains the current verified AdGuard Home DNS blocklists. Each release commit updates the approved profiles, SHA-256 manifest, and build metadata together. The release commit message identifies the compiler source revision.

See [STATISTICS.md](STATISTICS.md) for rule counts, release changes, and source health, or download [statistics.json](statistics.json).

## Matching sources

[Source manifest](sources/manifest.json) · [Archived inputs and configuration](sources/) · [GPL-3.0](sources/GPL-3.0.txt)

Use the same production commit for the lists and these source files. The manifest records the compiler source commit and hashes of the exact archived inputs. Use the archive paths when upstream mirrors are unavailable. [Verification and retention guide](https://github.com/westridaz/Unified-DNS/blob/main/docs/source-preservation.md)

## Subscribe in AdGuard Home

Open **Filters → DNS blocklists → Add blocklist → Add a custom list**. Enter a name, paste the URL for the profile you want, and save. Start with one general-purpose profile. Security is the threat-focused profile.

| Profile | Subscription URL |
| --- | --- |
| Light | [unified-light.txt](https://raw.githubusercontent.com/westridaz/Unified-DNS/production/lists/unified-light.txt) |
| Normal | [unified-normal.txt](https://raw.githubusercontent.com/westridaz/Unified-DNS/production/lists/unified-normal.txt) |
| Pro | [unified-pro.txt](https://raw.githubusercontent.com/westridaz/Unified-DNS/production/lists/unified-pro.txt) |
| Ultimate | [unified-ultimate.txt](https://raw.githubusercontent.com/westridaz/Unified-DNS/production/lists/unified-ultimate.txt) |
| Security | [unified-security.txt](https://raw.githubusercontent.com/westridaz/Unified-DNS/production/lists/unified-security.txt) |
| Unified OISD Big | [unified-oisd-big.txt](https://raw.githubusercontent.com/westridaz/Unified-DNS/production/lists/unified-oisd-big.txt) |
| Unified OISD Small | [unified-oisd-small.txt](https://raw.githubusercontent.com/westridaz/Unified-DNS/production/lists/unified-oisd-small.txt) |
| Unified OISD NSFW | [unified-oisd-nsfw.txt](https://raw.githubusercontent.com/westridaz/Unified-DNS/production/lists/unified-oisd-nsfw.txt) |
| Unified OISD NSFW Small | [unified-oisd-nsfw-small.txt](https://raw.githubusercontent.com/westridaz/Unified-DNS/production/lists/unified-oisd-nsfw-small.txt) |
| Blocklist | [blocklist.txt](https://raw.githubusercontent.com/westridaz/Unified-DNS/production/lists/blocklist.txt) |
| Allowlist | [allowlist.txt](https://raw.githubusercontent.com/westridaz/Unified-DNS/production/lists/allowlist.txt) |

Verify a downloaded snapshot from its `lists/` directory with `sha256sum -c checksums.sha256`. Use a commit-pinned raw URL when retrieving several files from the same snapshot.

Unified-DNS code is licensed under [GPL-3.0](LICENSE). Third-party rules retain their source terms. Each generated file retains applicable notices. The [source manifest](sources/manifest.json) identifies the archived licenses and exact inputs for this snapshot. See [ATTRIBUTION.md](ATTRIBUTION.md) for provider credits. The compilation scripts, source registry, and custom rules are available in the [Unified-DNS source repository](https://github.com/westridaz/Unified-DNS/tree/main).
