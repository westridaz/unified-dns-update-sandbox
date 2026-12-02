#!/usr/bin/env bash
set -euo pipefail

case "$1" in
  approved)
    # An environment may be misconfigured or auto-created with no reviewers.
    # Require GitHub's record of an explicit approval from this run.
    if [[ $GITHUB_RUN_ATTEMPT != 1 ]] || ! gh api "repos/$GITHUB_REPOSITORY/actions/runs/$GITHUB_RUN_ID/approvals" |
      jq -e 'any(.[]; .state == "approved" and (.user.login | type == "string") and
        any(.environments[]?; .name == "external-source-review"))' >/dev/null; then
      echo 'Missing explicit approval for external-source-review. Check the sandbox environment and start a new run.' >&2
      exit 1
    fi
    ;;
  current-main)
    latest=$(gh api "repos/$GITHUB_REPOSITORY/git/ref/heads/main" --jq .object.sha)
    if [[ $latest != "$GITHUB_SHA" ]]; then
      echo 'Main changed since analysis. Start a new Add Source run and review the current configuration.' >&2
      exit 1
    fi
    ;;
  *) exit 2 ;;
esac
