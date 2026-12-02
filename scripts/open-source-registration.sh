#!/usr/bin/env bash
set -euo pipefail

case "$SUBSCRIPTION_KIND" in
  blocklist|allowlist) ;;
  *) echo 'Unrecognized standalone subscription.' >&2; exit 1 ;;
esac

proposal_dir=$1
git apply --index -- "$proposal_dir/proposal.patch"
case "${2:-feed}" in
  feed|prepare-registration-pr|prepare-removal-pr|prepare-update-pr)
    expected=$(printf '%s\n' config/source-preservation.json config/sources.json "custom/$SUBSCRIPTION_KIND-sources.txt")
    changed=$(git diff --cached --name-only)
    if [[ ${2:-feed} == prepare-update-pr || ${2:-feed} == prepare-removal-pr ]]; then
      if [[ -z $changed ]] || [[ -n $(comm -23 <(printf '%s\n' "$changed") <(printf '%s\n' "$expected")) ]]; then
        echo 'The patch must touch only the three registration files.' >&2
        exit 1
      fi
    elif [[ $changed != "$expected" ]]; then
      echo 'The patch must touch only the three registration files.' >&2
      exit 1
    fi
    if [[ ${2:-feed} == prepare-removal-pr ]] &&
       { ! grep -Fxq 'config/sources.json' <<< "$changed" ||
         ! grep -Fxq "custom/$SUBSCRIPTION_KIND-sources.txt" <<< "$changed"; }; then
      echo 'A removal must edit the registry and the selected subscription.' >&2
      exit 1
    fi
    if [[ -n $(git diff --cached --summary) ]]; then
      echo 'A feed proposal must edit existing regular files.' >&2
      exit 1
    fi
    prefix=source-registration
    case "${2:-feed}" in
      prepare-removal-pr) title='chore: remove an external standalone source' ;;
      prepare-update-pr) title='chore: update an external standalone source' ;;
      *) title='chore: register an external standalone source' ;;
    esac
    ;;
  rules)
    expected=$(printf 'M\tcustom/%s.txt' "$SUBSCRIPTION_KIND")
    if [[ $(git diff --cached --name-status) != "$expected" ]] || [[ -n $(git diff --cached --summary) ]]; then
      echo 'The patch must only edit the selected custom rules file.' >&2
      exit 1
    fi
    prefix=custom-rules
    title='chore: update standalone custom rules'
    ;;
  *) echo 'Unrecognized proposal type.' >&2; exit 1 ;;
esac
git diff --cached --check

branch="$prefix/${GITHUB_RUN_ID}-${GITHUB_RUN_ATTEMPT}"
git switch -c "$branch"
git -c 'user.name=github-actions[bot]' -c 'user.email=41898282+github-actions[bot]@users.noreply.github.com' commit -m "$title"
gh auth setup-git --hostname github.com
git push origin "HEAD:refs/heads/$branch"
pr=$(gh pr create --draft --base main --head "$branch" --title "$title" --body-file "$proposal_dir/pr.md")
printf 'Draft PR: %s\n\n' "$pr" >> "$GITHUB_STEP_SUMMARY"
printf '%s\n' 'Open the draft and select Approve workflows to run in the merge box. Wait for the required validate check before reviewing the proposal.' >> "$GITHUB_STEP_SUMMARY"
