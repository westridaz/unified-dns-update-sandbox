# Reviewed standalone source licenses

Unified-DNS code and its own rules remain GPL-3.0. Standalone subscriptions may combine material under different source terms. The applicable terms and notices travel with the published list and its exact matching inputs. The project claims no blanket right to relicense third-party material.

| Identifier | Policy | Review requirements |
| --- | --- | --- |
| GPL-3.0 | Supported | Preserve copyright, warranty and license notices, identify modifications, retain matching source and supply the full GPL text. Existing approvals and historical archives remain readable. |
| CC-BY-3.0 | Supported for the Unported license | Retain creator and designated attribution parties, title, supplied copyright and license notices, and the source and license URI. Clearly identify changes to the work and give the credit appropriate prominence. |
| CC-BY-4.0 | Supported for the International license | Retain creator and designated attribution, copyright, license and disclaimer notices and the source URI as supplied. Indicate changes and retain any prior modification notices. Review database rights where relevant. |
| CC0-1.0 | Supported | Preserve the waiver and fallback terms, provenance and notices. Verify that the publisher can waive the relevant rights. Other rights, including patent and trademark rights, may remain. |
| MIT | Deferred | The source-specific copyright and permission notice must travel with copies or substantial portions. Defer until variable MIT texts and copyright notices can be reviewed and verified independently. |
| Apache-2.0 | Deferred | Requires the license, applicable notices, prominent change notices and any required NOTICE attribution. Defer until source-specific NOTICE files and their applicability can be reviewed and verified independently. |

[GPL-3.0](../LICENSE) · [CC BY 3.0 §4](https://creativecommons.org/licenses/by/3.0/legalcode) · [CC BY 4.0 §3](https://creativecommons.org/licenses/by/4.0/legalcode) · [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/legalcode) · [MIT](https://opensource.org/license/mit) · [Apache 2.0 §4](https://www.apache.org/licenses/LICENSE-2.0)

The maintainer must review the exact feed, publisher authority, constituent notices, and redistribution of the proposed mix after normalization, validation, exclusions, deduplication and aggregation. Retain all original notices and the exact input. Copy any required additional copyright and NOTICE text into the reviewed fields so it appears in the list and detailed attribution. Decline feeds if the combined distribution would impose conflicting terms or if its obligations cannot be met through the list header, attribution and matching archive. Unrecognized or conflicting declarations, NonCommercial, NoDerivatives and ShareAlike terms are outside the policy. A public URL, automated detection or repository badge alone cannot establish redistribution permission.

For official CC legal-code URLs the analyzer verifies the pinned publisher text in the checkout. This works even when the public URL serves HTML. A source-specific plain-text URL must return bytes identical to that reviewed document. Documents are data and are never executed. Put the original legal-code or mirror URL in the registry and the public evidence for applying those terms to the exact feed in `evidenceUrl`. The latter is checked for direct public HTTPS accessibility during workflow proposal creation. [Publisher document provenance](../licenses/README.md)

New workflow approvals are bound to the exact source SHA-256 for every supported license. The legacy GPL proposal CLI still accepts a receipt without a source pin for backward compatibility. A changed input or inconsistent license checksum stops compilation or publication. Use immutable source URLs to avoid interruptions. The manifest binds license documents and review metadata to the same atomic publication as the lists and attribution. Older snapshots remain untouched. Existing unreviewed archive schema 1 denotes the legacy GPL approval structure. No feed is automatically registered.

## AdAway example for review

The publisher's hosts file declares CC Attribution 3.0 and credits Kicelo, Dominik Schuermann and further contributors through the commit history. The parser found 6,540 exact-host blocks and two localhost mappings on the reviewed bytes. The architecture can carry the listed attribution, license URI and document, original comments and source, and a prominent description of changes. Confirm that these terms and all contributor obligations cover the intended combined distribution before approving. [Pinned source and declaration](https://raw.githubusercontent.com/AdAway/adaway.github.io/7b5368f03b35ec74e3984a8958494c6b88aa256b/hosts.txt) · [Contributor history](https://github.com/AdAway/adaway.github.io/commits/master/hosts.txt) · [Official legal code](https://creativecommons.org/licenses/by/3.0/legalcode)

This example approval receipt is documentation. It has not been applied. The CLI uses these values to construct the three proposed configuration changes and requires the maintainer's explicit `--confirm-redistribution` confirmation.

```json
{
  "id": "external-adaway",
  "kind": "blocklist",
  "name": "AdAway default blocklist",
  "description": "AdAway hosts for mobile ad providers and some analytics providers.",
  "url": "https://raw.githubusercontent.com/AdAway/adaway.github.io/7b5368f03b35ec74e3984a8958494c6b88aa256b/hosts.txt",
  "homepage": "https://github.com/AdAway/adaway.github.io/",
  "license": "CC-BY-3.0",
  "licenseUrl": "https://creativecommons.org/licenses/by/3.0/legalcode",
  "evidenceUrl": "https://raw.githubusercontent.com/AdAway/adaway.github.io/7b5368f03b35ec74e3984a8958494c6b88aa256b/hosts.txt",
  "sourceSha256": "8c925c37a5eaa5e1c582c76e12301797861addee5ad0fa0e6e46c9dd0136fe55",
  "attribution": "AdAway default blocklist by Kicelo, Dominik Schuermann and contributors",
  "copyright": "",
  "notice": "Further changes and contributors are recorded at https://github.com/AdAway/adaway.github.io/commits/master/hosts.txt"
}
```

For workflow analysis use the pinned URL as `source_url`, `blocklist` as `subscription`, and `analyze` as `operation`. For a later approved draft, choose `prepare-registration-pr` and copy the receipt values into `publisher_name`, `publisher_homepage`, `reviewed_license`, `license_url`, `evidence_url`, `attribution`, `copyright_notice` and `additional_notice`. Run analysis first and copy the receipt digest or reviewed checksum. Leave `redistribution_approved` false unless the maintainer has completed the review.
