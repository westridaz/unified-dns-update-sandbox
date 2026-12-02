# Simplified Add Source sandbox

Open **Actions → Add Source → Run workflow** on `main`. Paste a public HTTPS
feed URL and select **blocklist** or **allowlist**. Review the run summary
before approving or rejecting the deployment to `external-source-review`.
Approval covers the exact source bytes, attribution, normalization, archiving
and redistribution shown in the summary, and permits creation of a draft PR.
Use **Approve workflows to run** on the draft when GitHub prompts for it.
Wait for the required **validate** check. Close sandbox test drafts without
merging.

The prototype recognizes the approved fixture's explicit inline CC0-1.0 grant
and canonical license URL. A license label alone is insufficient. Use
[Advanced Management](https://github.com/westridaz/unified-dns-update-sandbox/actions/workflows/add-source.yml)
to analyze a feed with different or incomplete evidence, supply reviewed
publisher metadata and explicitly approve redistribution. The existing license
policy applies there.

## Sandbox setup

In **Settings → Environments**, create `external-source-review`. Add a
required maintainer reviewer and set **Selected branches and tags** to the
single branch rule `main`. Disable administrator bypass when available. If one
maintainer dispatches and approves the run, leave **Prevent self-review**
unchecked. Leave `external-source-registration` unchanged. The workflow
requires a GitHub approval record even if the review environment is
misconfigured. It uses the repository's existing native GitHub Actions PR
setting and requires no secrets.

## Verification fixtures

Use the approved pinned
[v2 fixture](https://raw.githubusercontent.com/westridaz/unified-dns-update-sandbox/deaa06b53f47c8553110e04ab88a64d21ded80f2/fixture-inputs/v2.txt)
with **blocklist** for approval and rejection runs, and **allowlist** for the
wrong-polarity run. The matching
[v1 fixture](https://raw.githubusercontent.com/westridaz/unified-dns-update-sandbox/deaa06b53f47c8553110e04ab88a64d21ded80f2/fixture-inputs/v1.txt)
is already registered in the sandbox and exercises duplicate rejection. The
automated tests cover missing evidence, changed bytes, tampered receipts and
stale configuration without modifying a public feed. Start a fresh run after
any change or rejection. GitHub reruns cannot reuse a prior approval.
