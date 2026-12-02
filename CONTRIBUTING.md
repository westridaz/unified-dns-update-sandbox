# Contributing to Unified-DNS

Read [AGENTS.md](AGENTS.md) for repository conventions and the [production guide](docs/production.md) for release behavior.

## Build and validate locally

From the repository root with Node.js 24 and npm:

```sh
npm ci --cache .npm --ignore-scripts --no-audit --no-fund
npm run validate
npm test
npm run compile -- --profile normal
```

Omit `-- --profile normal` to compile all configured development lists into `lists/`. Compilation needs HTTPS access to the configured upstream feeds. If your network uses a proxy, configure `HTTPS_PROXY` and `NO_PROXY` and use `NODE_USE_ENV_PROXY=1` on Node.js versions that require startup opt-in. The test suite uses local fixtures. Generated lists stay out of pull requests. To exercise production validation locally, use `npm run build:production` and follow the [checksum verification procedure](docs/production.md).

The development compiler stages and validates the selected profiles before replacing files. Each replacement is atomic and ordinary publication errors trigger rollback. After an interrupted build, confirm that no compiler is active, then inspect `lists/.compile-*` for `previous-*.txt` backups before clearing `lists/.compile-lock` and retrying.

The compiler downloads each upstream URL once per build apart from retries. A failed required download, malformed input, or invalid custom rule stops the build. Logs report download attempts, validation counts, output bytes, and blocking and exception counts. Use the [archived-input replay](docs/compilation-performance.md) to compare compiler changes against a production snapshot.

## Rules and sources

- For blocking, add narrow AdGuard rules to [custom/blacklist.txt](custom/blacklist.txt). Bare domains become exact-match rules. Review subdomain behavior before adding a broader rule.
- For exceptions, use AdGuard exception syntax in [custom/whitelist.txt](custom/whitelist.txt) and explain the legitimate service and hostname involved.
- For compile-time removal, use a literal rule or wildcard pattern in [custom/exclusions.txt](custom/exclusions.txt). Keep patterns narrow because they affect all profiles.
- For new upstreams, open a [source suggestion](https://github.com/westridaz/Unified-DNS/issues/new?template=source-suggestion.yml). Include the feed’s format, license, attribution, redistribution terms, overlap with enabled sources, and the intended profile. See the [source review](docs/upstream-sources.md) and [analysis procedure](docs/source-analysis.md).

## Submit a pull request

See the [GitHub Actions workflow guide](docs/workflows.md) for what runs on a PR and how to start validation for an Actions-created draft.

Create a branch from current `main`. Describe the change, affected profiles, evidence, and validation results. Update the relevant documentation when configuration or behavior changes. For rule or source changes, review output differences and false-positive risk before submitting.
