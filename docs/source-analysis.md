# Candidate source analysis

Reviewed on 1 December 2026. All five profiles should keep their current source configuration. OISD Big and ShadowWhisperer Malware are the strongest candidates for isolated trials, for different profiles. The analysis does not measure blocking quality, false positives, or net benefit in a resolver.

The [multi-source trial](multi-source-trial.md) follows up with compiled Pro, Ultimate, and Security comparisons, including exception conflicts and release guard checks.

## Run the comparison

```sh
npm run analyze:sources -- docs/source-analysis-inputs.json /tmp/unified-dns-overlap.json
```

The input is a JSON array with 2–30 uniquely identified sources. Each entry has an `id`, a `type` of `adblock` or `hosts`, and a `source` containing an HTTPS URL or a path relative to the input JSON file. This command only writes the requested report. It uses the same normalization and Hostlist Compiler validation as production, counts malformed lines separately for research, and fails if a download fails or a source has no valid rules.

The report counts valid input rows, distinct normalized rule strings, exact duplicates, each source's exclusive rules across the entire comparison, and both directions of pairwise overlap. Pairwise percentages divide shared exact rules by the distinct rules of the indicated source. The combined count is the size of the exact union, before production exclusions and compression. Compilation duration measures Hostlist Compiler validation. Peak RSS is the analysis process high-water mark, including dependencies and the in-memory union.

## Live comparison

The seven candidate snapshots below were compared with the five live HaGeZi feeds. The [input manifest](source-analysis-inputs.json) identifies the measured endpoints. OISD, AdGuard DNS, and Peter Lowe use the AdGuard registry copies because direct endpoints returned HTTP 403 through the workspace proxy. The Phishing Army feed also returned HTTP 403 through that proxy, and the URLhaus export requires an Auth-Key, so neither contributed measured rules.

The 12-source run found **1,408,771 distinct rules**, removing 841,744 repeated valid rule occurrences in the exact union. It took 20.11 seconds, including 8.63 seconds inside Hostlist Compiler. Peak RSS was 576,700 KiB.

Each profile column reports the candidate's **additional exact rule strings** compared with that profile's upstream feed. Formats retain their matching behavior. For example, a hosts mapping and an Adblock suffix rule have zero exact overlap even if both block the same hostname.

| Candidate | Valid rows | Light | Normal | Pro | Ultimate | Security |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| OISD Big | 212,013 | 187,104 | 141,285 | 133,351 | 130,609 | 98,534 |
| AdGuard DNS | 199,045 | 170,453 | 127,537 | 120,264 | 123,442 | 179,948 |
| 1Hosts Lite | 102,241 | 82,925 | 58,626 | 53,307 | 46,347 | 87,980 |
| StevenBlack unified | 80,615 | 80,615 | 80,615 | 80,615 | 80,615 | 80,615 |
| Dandelion Sprout Anti-Malware | 11,814 | 11,654 | 9,656 | 9,580 | 9,385 | 4,508 |
| ShadowWhisperer Malware | 29,554 | 29,554 | 29,554 | 29,554 | 29,554 | 29,554 |
| Peter Lowe | 3,555 | 1,390 | 586 | 572 | 546 | 3,454 |

To assess the format effect, a separate hostname check extracted plain `||hostname^` candidate rules, bare hostnames from ShadowWhisperer, and IPv4 zero-address mappings from StevenBlack. It lowercased those hostnames and tested for an exact or dot-boundary ancestor match in each compiled HaGeZi profile's plain suffix rules. These are counts of candidate hostnames outside that baseline subset. The check omits modifier and regex behavior, exceptions, and resolver tests.

| Candidate | Hostnames checked | Light | Normal | Pro | Ultimate | Security |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| OISD Big | 212,013 | 185,118 | 138,900 | 128,426 | 121,501 | 94,965 |
| AdGuard DNS | 198,247 | 167,837 | 124,202 | 115,257 | 116,945 | 178,675 |
| 1Hosts Lite | 102,241 | 78,387 | 53,868 | 42,944 | 33,613 | 86,465 |
| StevenBlack unified | 80,616 | 65,438 | 61,619 | 48,940 | 43,161 | 51,384 |
| Dandelion Sprout Anti-Malware | 11,465 | 11,308 | 9,303 | 9,225 | 9,025 | 4,145 |
| ShadowWhisperer Malware | 29,554 | 28,498 | 21,895 | 19,411 | 18,578 | 7,137 |
| Peter Lowe | 3,555 | 1,257 | 446 | 356 | 254 | 3,433 |

## Redistribution review

| Candidate | Current evidence and implication |
| --- | --- |
| OISD Big | The publisher explicitly licenses its lists under GPL-3.0. Preserve attribution, notices, and GPL terms if tested for redistribution. [OISD FAQ](https://oisd.nl/faq) |
| AdGuard DNS | The project carries GPL-3.0. Its input filters have their own credits and notices, which should be retained where applicable. HaGeZi already lists AdGuard DNS as an input. [AdGuard project and source filters](https://github.com/AdguardTeam/AdGuardSDNSFilter) · [License](https://github.com/AdguardTeam/AdGuardSDNSFilter/blob/master/LICENSE) |
| 1Hosts Lite | The feed declares MPL-2.0. Preserve MPL notices and source availability, review file-level obligations for the intended distribution, and verify constituent credits. HaGeZi already lists Lite. [License](https://github.com/badmojr/1Hosts/blob/master/LICENSE) · [Source credits](https://badmojr.github.io/1Hosts/-data/lists/assets.txt) |
| StevenBlack | The repository grants MIT redistribution with its copyright and license notice. The aggregated sources include their own terms and entries without a clear stated license. Require a component review before recommending public redistribution. [MIT license](https://github.com/StevenBlack/hosts/blob/master/license.txt) · [Source inventory](https://github.com/StevenBlack/hosts#sources-of-hosts-data-unified-in-this-variant) |
| Dandelion Sprout | Dandelicence 1.4 permits redistribution subject to conditions, including notices for near-unmodified copies and geographic access requirements. Compatibility with the proposed GPL release warrants separate review. HaGeZi lists the domains edition. [Dandelicence](https://github.com/DandelionSprout/adfilt/blob/master/LICENSE.md) |
| URLhaus | The hostfile requires an Auth-Key and community access is subject to fair-use terms. A public redistribution grant could not be verified. [URLhaus Community API](https://urlhaus.abuse.ch/api/) |
| Phishing Army | GPL-3.0 covers the generator. The feed terms grant no rights on behalf of independent providers, so public redistribution depends on each applicable upstream grant. [Feed terms](https://phishing.army/license/) · [Intelligence sources](https://phishing.army/sources/) |
| ShadowWhisperer | The repository uses the Unlicense, which explicitly permits redistribution. Keep attribution and verify scope before a production trial. HaGeZi already lists Malware as an input. [Unlicense](https://github.com/ShadowWhisperer/BlockLists/blob/master/LICENSE) · [List descriptions](https://github.com/ShadowWhisperer/BlockLists) |
| Peter Lowe | The official feed credits Peter Lowe. A redistribution grant could not be verified in the publisher's list or policy. The AdGuard mirror establishes availability for measurement. [Official list](https://pgl.yoyo.org/adservers/serverlist.php) · [Inclusion policy](https://pgl.yoyo.org/as/policy.php) |

## Recommendations by profile

- **Light** — Keep the conservative baseline. Every broad measured list adds tens of thousands of candidate hostnames or more. Peter Lowe is the smallest measured addition at 1,257 uncovered hostnames, but redistribution permission is unverified.
- **Normal** — Keep the balanced baseline. OISD Big's 138,900 uncovered hostnames make it useful as an alternative for separate testing. A full union would materially change the profile. AdGuard DNS and 1Hosts are already HaGeZi inputs.
- **Pro** — Review OISD Big in an opt-in comparison. Its 128,426 uncovered hostnames warrant sampling the exact additions and testing breakage. Review a small, purpose-specific subset before proposing any merge.
- **Ultimate** — OISD Big is the first broad candidate for an isolated trial, with 121,501 uncovered hostnames and a clear license for the published feed. Compare its exceptions and false-positive policy with HaGeZi before considering a combined profile.
- **Security** — Review ShadowWhisperer Malware in an isolated trial. Only 7,137 of 29,554 candidate hostnames were outside the TIF baseline, despite zero exact matches. Sample those additions for freshness and unintended blocking, particularly remote support tools. Dandelion's 4,145 uncovered plain hostnames warrant further comparison if its licensing conditions can be satisfied. URLhaus and Phishing Army require rights and data-access review first.

[HaGeZi upstream inventory](https://github.com/hagezi/dns-blocklists/blob/main/sources.md) · [AdGuard Home filtering syntax](https://github.com/AdguardTeam/AdGuardHome/wiki/Hosts-Blocklists)
