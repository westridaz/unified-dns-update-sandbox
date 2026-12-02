# Publication history

The [website dashboard](https://westridaz.github.io/Unified-DNS/#history) shows the last observed publication per UTC day for 7-, 30-, 90-, and 365-day ranges. Choose a provider and profile for rule counts, rule changes and list sizes. Build duration, peak memory and source archive size describe the full publication. The table shows individual publications and provides the chart values in text. Days with no publication have no observation.

## Storage and verification

The public production branch stores a normalized [publication log](https://raw.githubusercontent.com/westridaz/Unified-DNS/production/history/publications.json) and `history/checksums.sha256`. The current `statistics.json` binds the log by SHA-256. Daily values, provider groups, and charts derive from this log. Each record contains the publication UTC timestamp, compiler revision, build duration, optional peak build memory, uncompressed source archive size, profile rule counts and file sizes, absolute and percentage changes, and per-source counters, bytes, provider, and download timings.

Each profile reports blocking rules and exceptions separately. The absolute change uses the total from the preceding publication. Percent change is unavailable when the preceding count is zero or absent. A published empty subscription can have zero rules. A subscription absent from a historical publication has no observation. Peak memory is the Linux compiler process’s peak resident memory through archive verification. Historical reports without a reliable measurement leave this field empty. Archive size sums the source files as stored in the tree before Git compression.

History retains the publication day and 364 preceding UTC days, capped at 4,096 records. The publisher validates schema and checksums, rejects out-of-order or conflicting timestamps, and commits the log in the same guarded push as the lists and matching source archive. Older releases without history remain valid. Missing or corrupt data for a release that declares history blocks publication. A failed push preserves the previous release. Unchanged builds keep the previous publication and log. See [Production workflow history](https://github.com/westridaz/Unified-DNS/actions/workflows/production.yml) for individual workflow executions.

## Backfill and growth

At the first changed publication, the publisher fetches retained first-parent history and checks the existing statistics against their commit’s checksummed metadata, list sizes, and recorded compiler revision. It uses only verifiable existing records. Releases without suitable statistics leave gaps. Older five- and seven-profile records remain valid alongside eleven-profile publications.

A sample eleven-profile entry is about 3.5 kB uncompressed. Four changed publications per day would retain about 5.1 MB at 365 days. The record cap would retain about 14.2 MB at the same entry size. Actual entry sizes vary by profile and source count. These estimates describe the current log file. Older versions remain in Git history, where packing and delta compression affect storage. Pruning the live log preserves that history and its matching source archives.
