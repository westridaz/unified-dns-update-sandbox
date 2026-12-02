# Multi-source filtering trial

**Recommendation:** Keep the existing five production configurations. If a separate resolver trial is approved, prioritize a scoped ShadowWhisperer Malware evaluation for Security. Evaluate OISD Big only as an opt-in Ultimate alternative before considering a combined profile.

## Reproduce the trial

```sh
npm ci --cache .npm --ignore-scripts --no-audit --no-fund
npm run analyze:trials -- /tmp/unified-dns-source-trial.json
```

The [trial configuration](../experiments/multi-source.json) adds OISD Big to Pro and Ultimate and ShadowWhisperer Malware to Security in memory. It downloads each upstream once and uses the same bytes across baseline and experiment. Every profile compiles and validates with the production engine in an isolated child process. The command writes a JSON report, including SHA-256 digests of the downloaded inputs, and removes all temporary lists. No trial configuration is loaded by the production build.

The measurements below are from 1 December 2026 on Linux with Node.js 24.22.3. Time includes source preparation from downloaded snapshots, duplicate measurement, compilation, staging, and validation. It excludes network downloads and parent-process comparison. Network timings are recorded separately under `downloads` in the report. Peak RSS is the child process high-water mark. Timings are a single observation per variant, so they indicate resource cost at this snapshot.

## Availability and redistribution

| Source | Verification and attribution |
| --- | --- |
| OISD Big | The publisher documents the canonical AdGuard Home endpoint and GPL-3.0 redistribution. The workspace proxy denied the connection to the canonical endpoint with HTTP 403. The public AdGuard Registry copy returned HTTP 200 and contained 212,013 valid `\|\|domain^` rules with zero rejected rules. Credit OISD (sjhgvr) and the registry used for this trial. Preserve applicable notices and comply with the GPL-3.0 requirements for any future redistribution of a modified list. OISD notes that cached copies can lag. Verify canonical access and compare the payload before approving a production integration. [OISD setup](https://oisd.nl/setup/adguardhome) · [OISD license](https://oisd.nl/faq) · [Measured registry copy](https://raw.githubusercontent.com/AdguardTeam/HostlistsRegistry/main/assets/filter_27.txt) |
| ShadowWhisperer Malware | The maintainer's public feed returned HTTP 200 and contained 29,554 valid names with zero rejected rules. The repository's Unlicense permits redistribution. Keep the upstream notices and credit ShadowWhisperer. Unified-DNS normalizes its bare domains to exact-match `\|domain^` rules, preserving hostname-only scope. [Feed](https://raw.githubusercontent.com/ShadowWhisperer/BlockLists/master/Lists/Malware) · [Unlicense](https://github.com/ShadowWhisperer/BlockLists/blob/master/LICENSE) · [AdGuard Home DNS syntax](https://github.com/AdguardTeam/AdGuardHome/wiki/Hosts-Blocklists) |

## Baseline and experimental builds

| Profile | Baseline blocking rules | Trial blocking rules | Net change | Output bytes, baseline → trial | Seconds, baseline → trial | Peak RSS KiB, baseline → trial |
| --- | ---: | ---: | ---: | --- | --- | --- |
| Light | 80,882 | — | — | 2,015,425 | 1.94 | 263,756 |
| Normal | 180,155 | — | — | 4,229,880 | 3.14 | 345,932 |
| Pro + OISD | 225,121 | 351,572 | +126,451 (+56.2%) | 5,238,882 → 8,107,391 | 4.49 → 7.81 | 436,140 → 476,088 |
| Ultimate + OISD | 275,346 | 390,312 | +114,966 (+41.8%) | 6,433,205 → 8,961,821 | 4.92 → 10.89 | 489,332 → 513,808 |
| Security + ShadowWhisperer | 850,174 | 879,728 | +29,554 (+3.5%) | 17,822,067 → 18,427,662 | 12.83 → 13.74 | 852,364 → 928,312 |

### Rule contribution and coverage

| Profile | Candidate exact matches with baseline | Candidate-only exact strings before merge | Baseline strings retained | Blocking strings added | Baseline blocking strings removed | Added strings already covered | Added strings that expand block scope |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Pro | 78,662 | 133,351 | 223,146 | 128,426 | 1,975 | 0 | 128,426 |
| Ultimate | 81,404 | 130,609 | 268,811 | 121,501 | 6,535 | 0 | 121,501 |
| Security | 0 | 29,554 | 850,174 | 29,554 | 0 | 22,417 | 7,137 |

Every added string in this run was an exact candidate rule. All removed Pro and Ultimate baseline strings remained covered by a trial suffix rule. ShadowWhisperer's zero exact overlap reflects the difference between exact-host rules and TIF suffix rules. Its 7,137 uncovered hostnames represent a smaller gain than the 29,554 added strings suggest.

The coverage check compares literal DNS hostnames and dot-boundary ancestor suffixes. A suffix rule can add descendant scope even if the hostname itself was already blocked by an exact rule. That measure describes rules and scopes without estimating how many real queries would be blocked. Regexes, DNS modifiers, and other forms fall outside the check. No such added rules appeared in these snapshots.

### Exceptions, local rules, and release guards

Every baseline and trial output had zero exception rules. Neither candidate supplied an exception, so there was no measured upstream override. The report checks both newly added exceptions that intersect baseline blocking scopes and baseline exceptions that intersect newly added blockers. A synthetic test covers both directions, including exact child exceptions under suffix blocks. Future variants containing modifiers or regex exceptions need separate resolver-level evaluation.

The production custom lists contained only comments during the live run. A separate compilation test confirms that a local blacklist rule survives, a local whitelist exception survives a matching exclusion, and an excluded candidate rule is omitted. That test also confirms the trial leaves production and development output paths untouched.

All three combinations clear the existing profile reduction floors against their baselines. The configured upstream size warning treats a new source as having no historical baseline, so it cannot flag the initial increase. There is no profile growth cap. The automated test confirms that a known feed exceeding 150% of its previous count generates a warning, and the existing reduction tests confirm that a large drop blocks publication. If the OISD combinations were published, rebuilding the HaGeZi-only profiles against those new release counts would fail the 20% reduction check for both Pro and Ultimate. Security's equivalent rollback would pass. A rollback to a verified previous release commit restores its original baseline.

## Profile recommendations and false-positive risks

- **Light and Normal** — Keep HaGeZi Light and Normal. Their conservative and balanced scopes are the reason to keep them distinct from the larger profiles.
- **Pro** — Keep HaGeZi Pro. An OISD union increases blocking rules by 56.2% and adds over 128,000 scopes, materially changing this profile's behavior and resource footprint.
- **Ultimate** — Keep HaGeZi Ultimate in production. An isolated OISD trial could compare each feed alone and the union, with resolver checks for login, referral links, shopping, and video playback. Both maintainers remove false positives independently, so the union can reintroduce a domain either maintainer deliberately excluded. [OISD false-positive guidance](https://oisd.nl/faq)
- **Security** — Keep HaGeZi TIF. If approved, review the 7,137 uncovered ShadowWhisperer hostnames for current threat evidence before enabling a scoped pilot. The maintainer includes generic remote-support domains as an anti-scam measure, which can affect legitimate IT support. Most of the candidate's rules already match TIF coverage. [ShadowWhisperer scope](https://github.com/ShadowWhisperer/BlockLists)

This trial uses compiler validation and static rule analysis. It did not measure live resolver behavior, real traffic, or a false-positive rate.
