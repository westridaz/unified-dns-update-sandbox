# Upstream licensing and source preservation

The five production feeds are the Adblock editions of HaGeZi Multi Light, Multi Normal, Multi Pro, Multi Ultimate and Threat Intelligence Feeds. HaGeZi permits redistribution and modification of the published lists under GPL-3.0, with a copy of the license accompanying redistribution. Its terms distinguish those published lists from any constituent feeds obtained directly. Unified-DNS uses the five published feeds. The two complementary trials remain outside production. [HaGeZi redistribution terms](https://github.com/hagezi/dns-blocklists#disclaimer) · [Upstream GPL-3.0 license](https://github.com/hagezi/dns-blocklists/blob/bd2a748625649921f71dbf762576924e6650e8ee/LICENSE) · [Source registry](../config/sources.json)

GPL-3.0 sections 4 and 5 address conveying source and modified source. Preserve applicable copyright, license and warranty notices, provide the GPL text, and prominently identify modifications and their dates. The audited production snapshot includes the GPL text on the same branch and marks the compilation and date in each list. The generated headers retain upstream attribution, license links and upstream notices. When redistributing the rules separately, include the license and notices with the distribution. [GPL-3.0](../LICENSE) · [Audited production snapshot](https://github.com/westridaz/Unified-DNS/tree/2e200e965591fc55a79faf43dc6fe42af2b3d447)

GPL-3.0 section 1 defines source as the preferred form for modification. Text format alone leaves that classification open when a file is generated. Unified-DNS maintains its preferences in the compiler inputs, profile settings, and custom rules. If the generated form is conveyed as non-source under section 6, Corresponding Source must be provided through a permitted method. For an online distribution under section 6(d), provide clear directions next to the generated files for obtaining equivalent access to the matching source at no additional charge. Third-party hosting still leaves the distributor responsible for continued availability. For Unified-DNS, a conservative source set includes the exact five input files, applicable notices and licenses, the compiler source revision, configuration, custom rules and exclusions, and locked build dependencies and instructions. Assessment of any separately distributed asset remains a maintainer decision. [GPL-3.0 sections 1 and 4–6](https://www.gnu.org/licenses/gpl-3.0.html#section1)

## Historical reconstruction of the pre-preservation snapshot

The pre-preservation production commit `2e200e965591fc55a79faf43dc6fe42af2b3d447` records compiler revision `f97539a3655de11fa642a2601c423494b7872e6a`. Phase 8B reconstructed its filtering output using the release candidate compiler and the following immutable HaGeZi inputs. All five generated files matched the published files after removing only the generated `Last updated` line. The hashes describe the upstream bytes used in the Phase 8B reconstruction. Production did not record its original raw input digests, so this reconstruction verifies the generated result and leaves original input identity unproven.

| Profile | Immutable upstream input | SHA-256 of reconstructed input |
| --- | --- | --- |
| Light | [light.txt](https://raw.githubusercontent.com/hagezi/dns-blocklists/bd2a748625649921f71dbf762576924e6650e8ee/adblock/light.txt) | `3fc544bffa394de4b5a32b17e5351413e24bb878f4e7e1b7dd52823e9733d71b` |
| Normal | [multi.txt](https://raw.githubusercontent.com/hagezi/dns-blocklists/bd2a748625649921f71dbf762576924e6650e8ee/adblock/multi.txt) | `7800a9866c7a2e91d3dff350298093d865cf9fb45c88b2479984606aabc6a2fe` |
| Pro | [pro.txt](https://raw.githubusercontent.com/hagezi/dns-blocklists/bd2a748625649921f71dbf762576924e6650e8ee/adblock/pro.txt) | `831284ab46319d85aa89b7917a19439ee2ec6724c8af1b2ed68a48880ba4aa57` |
| Ultimate | [ultimate.txt](https://raw.githubusercontent.com/hagezi/dns-blocklists/bd2a748625649921f71dbf762576924e6650e8ee/adblock/ultimate.txt) | `791f41c7b66ef1bf0087dc61e18ba8e836efb787774ae18952a9121525f2db22` |
| Security | [tif.txt](https://raw.githubusercontent.com/hagezi/dns-blocklists/bd2a748625649921f71dbf762576924e6650e8ee/adblock/tif.txt) | `c6f41a72c46eca862a06965cd4a3b3c052c917835019960a81b05e6b734cbbe3` |

## Verified preservation-enabled production snapshot

Production commit [`263d3a63897a9e5b5303c0d7e22b04bf6a9be7c8`](https://github.com/westridaz/Unified-DNS/tree/263d3a63897a9e5b5303c0d7e22b04bf6a9be7c8) is the first preservation-enabled publication. Verification confirmed public access to the matching archive and notices. All five input hashes, five immutable copies, nine archived configuration hashes, and the manifest checksum passed. Rebuilding from the public archived inputs reproduced all five lists apart from the generated build timestamp. [Source manifest](https://github.com/westridaz/Unified-DNS/blob/263d3a63897a9e5b5303c0d7e22b04bf6a9be7c8/sources/manifest.json)

## Automated preservation for new publications

The public production workflow sets `PRODUCTION_PRESERVE_SOURCES=1`. It copies the build configuration, local rule files and exclusions into the staged archive and compiles from those copies. The original download bytes enter the archive before the temporary downloads are cleaned up. The publisher requires a checked archive before updating the branch.

Each newly published commit exposes [sources/manifest.json](https://github.com/westridaz/Unified-DNS/blob/production/sources/manifest.json) and its matching archive in the root `sources/` directory. The manifest contains the Unified-DNS commit, installed compiler and Node versions, original upstream URLs, SHA-256 and length of each exact input, attribution, license details, and hashes of the archived configuration and local inputs. The release’s checksummed `lists/metadata.json` binds it to the manifest. The same guarded Git push publishes the lists, reports, and source archive.

The builder probes the configured upstream Git branch once per repository and checks candidate commit-pinned inputs against the bytes actually downloaded. A failed or mismatched probe leaves the immutable reference empty. GitHub upstream retention is outside the maintainer’s control, so every approved input also has a Git-backed copy at `sources/inputs/<sha256>.txt`. The archive includes the GPL-3.0 text and the unmodified upstream bytes with their notices. Reviewed standalone inputs also carry the archived license document path and SHA-256, evidence URL, attribution, copyright, NOTICE text and modification disclosure in manifest schema 2. Schema 1 archives remain readable. The [preservation policy](../config/source-preservation.json) limits archival to the reviewed feed scope and license. A missing approval, checksum failure, or file too large for GitHub blocks publication. An unavailable required live feed still fails compilation and preserves the previous successful release. The OISD policy additionally requires a byte-matching immutable reference for each input. The [OISD integration review](oisd-integration.md) records the verification evidence and production safeguards.

Git stores identical content once and can delta-compress related inputs. An unchanged build retains its verified prior lists and source archive. A first preservation-enabled build publishes a new snapshot even if its rule bodies match a legacy release. The published `lists/` layout and all eleven subscription URLs continue unchanged.

## Retrieve and retain matching sources

1. Open the production commit that contains the downloaded lists. Use that same commit when fetching `lists/metadata.json`, `sources/manifest.json`, and the archive paths. GitHub also offers a downloadable archive of that commit.
2. Check the manifest against `sourceManifestSha256` in the checksummed metadata. Verify each input and configuration file against its manifest SHA-256. A verified upstream URL is an optional mirror. Use the Git archive path if upstream access is unavailable.
3. Use the recorded Unified-DNS source commit, the archived configuration and custom files, Node version, and lockfile to rebuild. Supply the verified archived bytes in place of each mutable upstream response. The repository build writes a fresh timestamp. Compare rule bodies for reproducibility.
4. Keep production commits and corresponding source publicly reachable for the duration required by the applicable license. Retain the `production` branch history and the compiler commits on `main`. Do not squash, delete, or rewrite the published history or remove matching source access while distributing these lists. If moving or retiring hosting, preserve the reachable commits in a durable public mirror and update the directions alongside the lists. GitHub Actions artifacts are not used for retention.

Historical production releases used mutable upstream URLs and retained upstream notices, generated checksums, and the Unified-DNS compiler commit. Those records do not establish original input identity. The tested reconstruction above remains separate from the new automatically recorded manifests.

Prepare v1.0.0 as a source-only GitHub release. Attach generated blocklists only after verifying public access to the matching archive and notices.

## Workflow-assisted standalone source proposals

[Manage External Sources](standalone-subscriptions.md#propose-a-feed-from-github-actions) defaults to a read-only analysis. A registration proposal requires an explicit maintainer attestation, a public evidence URL, publisher attribution, and a verified license document. The workflow records the analyzed SHA-256 for review and uses the existing exact-URL approval format. Production retains its own compatibility checks and archives the exact published input bytes.

See the [reviewed source license policy](source-licenses.md) for accepted terms, mixed-license handling, and an AdAway example.
