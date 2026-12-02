# Unified-DNS website

The static website is built for the GitHub Pages project path `/Unified-DNS/`. Its source is in [website/](../website/). The build copies the existing brand assets, license, profile configuration, and source registry into the Pages artifact. It needs Node.js 24 and has no site dependencies.

## Configure GitHub Pages

1. In the repository, open **Settings → Pages** and choose **GitHub Actions** under **Build and deployment → Source**.
2. Keep the **github-pages** environment restricted to deployments from `main` if configuring environment protection rules.
3. After the workflow is on `main`, open **Actions → Website → Run workflow**, select `main`, and run it. Relevant pushes to `main` also deploy automatically.
4. Verify that the deployment job succeeded, then open the environment URL shown in the job. The expected address is [https://westridaz.github.io/Unified-DNS/](https://westridaz.github.io/Unified-DNS/). Check both the page and its published statistics.

**Website** deploys the dashboard to GitHub Pages. **Production** publishes the blocklists and their metadata. Website deployments occur on website, brand, or packaged configuration changes. The browser requests the public `statistics.json` and `lists/metadata.json` directly from the `production` branch, so subsequent blocklist releases appear without a website rebuild. The site checks the reports describe the same snapshot and retains subscription links when release data is unavailable.

## Custom Rules & Sources

[Custom Rules & Sources](https://westridaz.github.io/Unified-DNS/#management) opens a read-only view of the standalone subscriptions. Manage Custom Rules and Manage External Sources open GitHub Actions. Required review and pull-request validation still happen on GitHub.

The Pages build emits a versioned `config/management.json` from the configuration deployed from `main`. It includes unique normalized local rules, input hashes, and active standalone feed registrations. Changes to the relevant rule files, source URL files and approval configuration trigger a Website deployment. The section labels the deployed revision because a deployment can lag `main`.

Production counters and feed details use the published checksum manifest, metadata, and source archive manifest. The browser verifies the metadata hash and the archive manifest hash. Source format is an optional measured field in the existing production metadata. Older snapshots show it as unavailable. The first publication with measured format can update metadata even when rule bodies match. All lists, metadata, attribution and archives continue to publish together.

The section waits until it is near the viewport before fetching data. To verify exact rule presence, it fetches only the selected final standalone list when local rules exist and the verified size is at most 1 MiB. It verifies the list digest and retains only exact matching local rules. A match can come from an external feed, so this check does not establish a rule's origin or whether a DNS request would be blocked. Larger lists, failed checksums, and missing metadata display unavailable values. The browser does not request upstream feed URLs.

## Test the project path locally

From the repository root, stage the site one directory below a temporary server root.

```sh
preview_root=$(mktemp -d)
node website/build.mjs "$preview_root/Unified-DNS"
python3 -m http.server 8080 --bind 127.0.0.1 --directory "$preview_root"
```

Open `http://127.0.0.1:8080/Unified-DNS/`. Test theme changes, copying a subscription URL, and downloading a list. Block either production JSON request in browser developer tools to exercise the unavailable state. Configuration, styles, and images should still resolve below `/Unified-DNS/`.
