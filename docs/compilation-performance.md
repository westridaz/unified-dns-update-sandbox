# Compilation performance and filtering regression checks

The comparison replays the [eleven-subscription production snapshot](https://github.com/westridaz/Unified-DNS/tree/22b9b68622a824bbcc1f47342fe52f180b08a420) against the post-PR #18 baseline `a30e8a39bc339acf5bfc0cf17f151f5db8fb470d`. The replay verifies the snapshot and source archive and uses the same archived upstream bytes, immutable evidence, configuration and custom inputs for both builds. It excludes upstream network latency. Both builds use Node.js 24.22.3 and Hostlist Compiler 3.0.0, with the original snapshot timestamp frozen in the list headers.

## Reproduce the comparison

1. Extract the production commit with `git archive` into a temporary directory.
2. Use two disposable checkouts of the baseline and candidate revisions. In both, copy the archived `sources/configuration/config/` and `sources/configuration/custom/` files into the corresponding checkout directories. Install the locked dependencies with `npm ci`.
3. From the candidate checkout, run `node scripts/replay-benchmark.js SNAPSHOT_DIR CHECKOUT_DIR` once for each checkout, sequentially in fresh processes. The script runs the production build and writes to the selected checkout's local `production/` directory. Its final JSON line contains duration, Linux peak RSS, counts, list sizes, and SHA-256 digests.
4. Compare the `profiles` objects. Build metadata includes measured values and may have a different checksum. Compare the list files or their digests to check filtering output.

## What changed

Source preparation and final validation consume batches of decoded lines. Staged text writers emit bounded chunks, and production compacts the compiler output array in place before sorting. The build already cached downloaded bytes by URL and prepared files by URL, format, and standalone kind. These caches remain scoped to a single build. When a provider and a standalone profile reference the same URL, both use the standalone public-only transport. Cross-build caching would introduce freshness and source preservation concerns.

The build still uses the existing Hostlist Compiler transformations and measures exact input duplicates. Additional semantic deduplication was excluded because apparently similar rules can differ in exact-host scope, subdomain scope, modifier behavior, and exception precedence. Regression checks use reserved example domains to exercise these distinctions and keep OISD adult-content rules independent of shared general-purpose rules.

## Results

| Metric | Baseline | Optimized |
| --- | ---: | ---: |
| Build duration | 46.598 s | 40.010 s |
| Peak process RSS | 1,192.1 MiB | 1,295.7 MiB |

This sequential replay was 14.1% faster and used 8.7% more peak RSS. In-place compaction removes a temporary rule-reference array. The measured process peak still increased, so this run demonstrates a throughput gain with a memory trade-off. The benchmark reports a single pair on the same machine. Network timing and V8 garbage collection can affect results in other runs.

Every public subscription returned the same bytes as the archived snapshot. All eleven replayed lists matched the baseline and published SHA-256 digests.

| Profile | Blocking | Exceptions | SHA-256 in both builds |
| --- | ---: | ---: | --- |
| light | 80,882 | 0 | `e35b4e5b78ddc6e5d1b7f1e022a2052a95fda2b2537f2cac5a62c31a048552f1` |
| normal | 180,155 | 0 | `1a729fd9a21cdc27e84180f7de550a851e0355f8b1ba1641e34e2c911e1bf898` |
| pro | 225,121 | 0 | `4af191477d67e8fc1d6a7aae03fb04f43011a8efdfaa724ba5d9a536b405abbd` |
| ultimate | 275,346 | 0 | `30583ccf326be9843803ee92b1ab334f23d74217b80d3e6c22bafa8e1f955a41` |
| security | 850,174 | 0 | `1314cdf87605d16f3794a6d249fc5e61571864c5574bba7742c7a94061a51c30` |
| oisd-big | 212,137 | 0 | `16e1a9fdd4b1d0fa5b84c524a4e9d65e867fe904be2074b92d57c0cabda9679d` |
| oisd-small | 63,466 | 0 | `ba004336acb2e87e2f7e5c7283d0176eb11e6d6131eb9c0b511a974a179c2a22` |
| oisd-nsfw | 439,057 | 0 | `d3a3fd67bb2585415aa0a633c035d95fc3707b58485236a8f4c1ee136840d0d3` |
| oisd-nsfw-small | 16,467 | 0 | `2f5b1e4aba936c79e55e6d127dc082a8066a3fdd33ee81484d59e0b56829bf29` |
| blocklist | 0 | 0 | `d6776a7ea824e5551497ea849b9cc9540af749985425da3c9d18cd3e66d032f0` |
| allowlist | 0 | 0 | `9304894d96237cbc0e34e1a33bccff465dad45098faf4b529f7b593c4391d8b2` |

The isolated AdGuard Home v1.0.0 check installed locally generated lists and queried a loopback resolver. It verified exact host matching, subdomain matching, ordinary exception precedence, a blocking `$important` rule against an ordinary exception, standalone Allowlist precedence, and independence of the OISD adult-content subscription.

## Live history

The [main-branch production workflow after PR #18](https://github.com/westridaz/Unified-DNS/actions/runs/46764703607) passed and reported unchanged output. The live history URL returned HTTP 404 during verification. The existing production commit predates history publication, and the next changed publication can establish the first live history file. Unchanged builds continue to leave the production snapshot in place.
