# OISD profile integration

Unified-DNS supports four independent AdGuard Home profiles. Big and Small use the shared blacklist, whitelist, and exclusions. NSFW and NSFW Small use only their respective OISD feeds. None combines OISD with HaGeZi. [OISD setup](https://oisd.nl/setup/adguardhome) · [OISD FAQ](https://oisd.nl/faq)

| Profile ID | Canonical feed | Local output | First-build floor |
| --- | --- | --- | ---: |
| `oisd-big` | [Big](https://big.oisd.nl/) | `lists/unified-oisd-big.txt` | 100,000 |
| `oisd-small` | [Small](https://small.oisd.nl/) | `lists/unified-oisd-small.txt` | 25,000 |
| `oisd-nsfw` | [NSFW](https://nsfw.oisd.nl/) | `lists/unified-oisd-nsfw.txt` | 100,000 |
| `oisd-nsfw-small` | [NSFW Small](https://nsfw-small.oisd.nl/) | `lists/unified-oisd-nsfw-small.txt` | 3,000 |

Use `npm run compile -- --profile oisd-big` to compile one profile. Use `npm run compile` to compile all configured development profiles. Use `PRODUCTION_PRESERVE_SOURCES=1 npm run build:production` to validate and stage the full production snapshot locally. This command leaves publication to the separate publisher.

## License and matching-source evidence

The four Adblock files in the publisher’s [pinned repository snapshot](https://github.com/sjhgvr/oisd/tree/cdd603b879cbc19476984e3f7187ae6875286f85) identify Stephan van Ruth and link to the OISD GPL-3.0 license. The pinned [license text](https://github.com/sjhgvr/oisd/blob/cdd603b879cbc19476984e3f7187ae6875286f85/LICENSE) is byte-identical to the GPL-3.0 text already archived by Unified-DNS. Preserve applicable licenses, attribution, and notices, mark modifications and their date, and provide matching input bytes and build sources with the publication.

The Cloud proxy denied direct downloads from all four canonical domains. A separate web fetch displayed the Small feed, reported an oversized response for Big and NSFW, and could not retrieve NSFW Small. The GitHub copies below were fully downloadable, but their byte identity with the contemporaneous canonical downloads was not verified. The Small web view also reported a different version from the downloaded GitHub copy. The local review used the pinned repository files and never published them.

| Input | SHA-256 of GitHub review input |
| --- | --- |
| `abp_big.txt` | `740dc0b9bc8e4c0172ef144385effc72cce167088f080b519815bb727b2ff2f8` |
| `abp_small.txt` | `0ae8f41553dc569b4d396521aecbbbb57c9cea0d381d5f0b158678e30bcf7d4f` |
| `abp_nsfw.txt` | `2aa873fadcd85a684bb8560448dc1ac50c0a39abf243359da4a911e33a339b8d` |
| `abp_nsfw_small.txt` | `820860277de9acf166dae844c0b64133266c95e3bcdcdd6b28ade61070efde3f` |

The maintainer approved production enablement after the [GitHub-hosted verification run](https://github.com/westridaz/Unified-DNS/actions/runs/46757464611) matched all four canonical feeds byte-for-byte against [publisher commit `a3e262e999ee2ea0a1e49f656c7ce7d0f72f26df`](https://github.com/sjhgvr/oisd/tree/a3e262e999ee2ea0a1e49f656c7ce7d0f72f26df). The production archive policy still requires exact matching at build time. It preserves the input bytes, notices, attribution, and GPL-3.0 license alongside the lists. A failed transfer, mismatch, or failed first-build floor leaves the preceding release in place. [Source preservation](source-preservation.md)

## Historical candidate build

The production-format build used the published HaGeZi archive and the four pinned OISD copies. It took **50.05 seconds wall time** and peaked at **1,113,944 KiB RSS** (about 1.06 GiB). The archived inputs and all ten manifest checksums verified. All five HaGeZi list files matched their published equivalents apart from the generated build timestamp.

| OISD profile | Blocking rules | Exceptions | Rejected inputs | Output bytes |
| --- | ---: | ---: | ---: | ---: |
| Big | 212,179 | 0 | 0 | 4,780,531 |
| Small | 63,503 | 0 | 0 | 1,441,813 |
| NSFW | 438,987 | 0 | 4 | 8,975,814 |
| NSFW Small | 16,466 | 0 | 4 | 286,983 |

An isolated AdGuard Home v1.0.0 instance imported all nine generated lists with rule counts matching the build metadata. Chromium verified the nine cards, provider selection, the adult-content section, and live five-profile statistics at 1440, 390, and 320 px. Local Git-remote tests exercised five-to-nine migration, first-publication floors, blocked candidate publication, and recovery after a rejected push.

These are measured local outputs. Production statistics and badges continue to report only published profiles.
