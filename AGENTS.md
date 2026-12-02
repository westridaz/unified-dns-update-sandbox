# Unified-DNS development guide

Unified-DNS is a Node.js 24 project for preparing AdGuard Home DNS blocklists. Use the existing checkout for Codex tasks. Create a Git worktree only when explicitly requested.

## Architecture

- `config/sources.json` is the canonical source registry. Each entry has a stable ID and a compiler input with a name, type, and HTTPS URL or repository-relative path.
- `config/profiles.json` associates profile IDs with sources, provider, purpose, and publication status. Profile-specific custom inputs override shared defaults. Map `exclusionsSources` to the compiler's `exclusions_sources` option when implementing profile compilation.
- `custom/` contains human-maintained rules. Blacklist entries block domains, whitelist entries are AdGuard exceptions, and exclusions remove matching rules at compile time.
- `scripts/` contains Node.js tooling. Keep configuration loading, compiler integration, and output writing independently testable as the project grows. Use the official AdGuard Hostlist Compiler as the rule-processing engine.
- `lists/` is the destination for generated output. Keep generated files out of commits unless release requirements explicitly change.
- `tests/` uses Node's built-in test runner and local fixtures for repeatability. GitHub Actions runs the same checks as local development.

## Development conventions

- Use JavaScript ES modules, standard Node.js APIs, and English documentation and comments. Keep additional dependencies to a minimum.
- Preserve the GPL-3.0 license. Check attribution and licensing before introducing an upstream source.
- Run `npm ci --cache .npm --ignore-scripts --no-audit --no-fund` from the repository root. Update `package.json` and `package-lock.json` together when changing dependencies.
- Run `npm run validate` and `npm test` before handing off changes. Update the validator when the configuration format changes and extend tests when adding compiler behavior.
- Keep routine CI tests independent of upstream uptime. Exercise live source downloads separately when testing source changes or a publication workflow.
