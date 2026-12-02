import { createReadStream } from 'node:fs';
import { createHash } from 'node:crypto';
import { appendFile, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { loadConfiguration, repositoryRoot } from './configuration.js';
import { downloadSource } from './download-source.js';
import { analyzeExternalSource } from './external-source-analysis.js';
import { applyFeedProposal, assertNewFeed, createFeedProposal } from './feed-proposal.js';
import { metadataCollector, publicMetadataUrl, registrationReceipt, reviewedReceipt, simpleAddReview } from './feed-receipt.js';
import { applyLifecycleProposal, archivedAnalysis, compareNormalizedRules, publishedSources, selectStandalone, standaloneInventory } from './feed-lifecycle.js';
import { textLines } from './filter-format.js';
import { declaredSourceLicenses, hashBytes, sourceLicenses } from './source-licenses.js';
import { externalUrl, publicFeedFetch } from './standalone.js';

const repositoryUrl = 'https://github.com/' + (process.env.GITHUB_REPOSITORY ?? 'westridaz/unified-dns-update-sandbox');
const json = async (path) => JSON.parse(await readFile(new URL(path, repositoryRoot), 'utf8'));
const display = (s) => String(s ?? 'Unavailable').replace(/[<>&|`[\]!*_~@\\]|[\p{Cc}\p{Cf}]/gu,
  (character) => /[\p{Cc}\p{Cf}]/u.test(character) ? ' ' : `&#${character.codePointAt(0)};`);

const ruleLabels = {
  lines: 'Original lines', blank: 'Blank lines', comment: 'Comment lines', blocking: 'Valid normalized DNS blocks',
  exceptions: 'Valid normalized DNS exceptions', invalid: 'Invalid DNS rules', browser: 'Other unsupported browser rules',
  cosmetic: 'Cosmetic rules', scriptlet: 'JavaScript or scriptlet rules', path: 'URL-path rules',
  duplicates: 'Duplicate valid rules', uniqueLiteralDomains: 'Unique literal domains',
};
const shapeLabels = { exactHost: 'Exact-host', subdomain: 'Domain and subdomains', wildcard: 'Wildcard',
  regex: 'Regex', otherDns: 'Other accepted DNS patterns' };

async function publisherDocument(value) {
  if (!value) return undefined;
  const url = publicMetadataUrl(value);
  if (!url) return { status: 'failed' };
  const work = await mkdtemp(join(tmpdir(), 'unified-dns-publisher-'));
  try {
    const file = join(work, 'document.txt');
    await downloadSource(url, file, {
      fetch: publicFeedFetch, allowRedirects: false, maxBytes: 256 * 1024, log: () => {},
    });
    const publisher = metadataCollector();
    const declared = new Set();
    for await (const line of textLines(createReadStream(file))) {
      publisher.add(line);
      for (const id of declaredSourceLicenses(line)) declared.add(id);
    }
    return { status: 'downloaded', url, sha256: hashBytes(await readFile(file)),
      metadata: publisher.values, declaredLicenses: [...declared] };
  } catch {
    return { status: 'failed', url };
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}

function receiptSummary(receipt) {
  if (!receipt?.digest) return [];
  const values = {
    source_url: receipt.sourceUrl, subscription: receipt.subscription, reviewed_sha256: receipt.sha256,
    analysis_receipt: receipt.digest, ...(receipt.documentUrl && { publisher_document_url: receipt.documentUrl }),
  };
  return [
    '### Registration values for review', '',
    'Review the publisher claims, suggestions and notices before approving redistribution. Copy the receipt digest or use the checksum with manual fields.', '',
    '| Input | Value | Origin |', '| --- | --- | --- |',
    ...Object.entries(values).map(([field, value]) => `| ${field} | ${display(value)} | Analysis |`),
    ...Object.entries(receipt.candidates).map(([field, { value, provenance }]) =>
      `| ${field} | ${display(value)} | ${provenance} |`),
    '', `Fields requiring input or conflict resolution: ${display(receipt.unresolvedFields.join(', ') || 'None')}`, '',
    '[Registration procedure](https://github.com/westridaz/unified-dns-update-sandbox/blob/main/docs/standalone-subscriptions.md#propose-a-feed-from-github-actions)', '',
  ];
}

const acceptedCount = (rules) => rules ? rules.blocking + rules.exceptions : undefined;

function summary(report) {
  const rows = [
    ['Source', report.sourceUrl], ['Subscription', report.subscription], ['Download', report.downloadStatus],
    ['Download attempts', report.attempts], ['Download detail', report.reason], ['Bytes', report.bytes], ['SHA-256', report.sha256],
    ['Detected source format', report.format?.detected],
    ['Registration eligibility', report.registrationEligible ? 'Eligible for draft review' : 'Not eligible yet'],
    ['Rejection reasons', report.rejectionReasons?.join(', ') || 'None detected'],
    ['License policy status', report.licensing?.status],
    ['Reviewed license identifier', report.licensing?.reviewedIdentifier],
    ['Maintainer approval', report.licensing?.maintainerApproved ? 'Attested' : 'Not attested'],
    ['Compatibility', report.compatible ? 'Compatible at this checksum' : 'Incompatible or unverified'],
    ['Exact archive limits', report.preservationLimitsMet === undefined ? undefined : report.preservationLimitsMet ? 'Met' : 'Exceeded'],
    ['Security checks', `${report.security.status}. ${report.security.policy}`], ['Registered IDs', report.registeredSourceIds?.join(', ') || 'None found'],
    ['Declared license identifiers', report.licensing?.declaredLicenses?.join(', ') || 'None detected'],
    ['Upstream attribution notice', report.licensing?.attributionNotice ? 'Detected' : 'None detected'],
    ['Redistribution', report.licensing?.redistributionVerified ? 'Maintainer approval and verified license document recorded'
      : 'Unverified. Public access or a feed comment does not grant permission.'],
    ['Recommendation', report.recommendation],
    ['Maintainer action', report.maintainerAction],
  ];
  return [
    '## External source analysis', '', '| Check | Result |', '| --- | --- |',
    ...rows.map(([k, v]) => `| ${k} | ${display(v)} |`), '',
    ...(report.rules ? ['### Rules', '', '| Metric | Count |', '| --- | ---: |',
      ...Object.entries({ ...ruleLabels, ...shapeLabels }).map(([id, label]) =>
        `| ${label} | ${(report.rules[id] ?? report.shapes[id])} |`), ''] : []),
    ...(report.format ? ['### Input formats', '', '| Metric | Count |', '| --- | ---: |',
      `| Hosts lines | ${report.format.lines.hosts} |`,
      `| Plain domain entries | ${report.format.lines.domains} |`,
      `| Native AdGuard rules | ${report.format.lines.adguard} |`,
      `| Ignored standard hosts aliases | ${report.format.hosts.ignoredBoilerplate} |`,
      `| Unsupported IP mappings | ${report.format.hosts.unsupportedMappings} |`,
      `| Invalid or missing hosts aliases | ${report.format.hosts.invalidHostnames} |`, ''] : []),
    ...(report.comparison ? [
      '### Published versus proposed input', '',
      '| Metric | Published | Proposed |', '| --- | --- | --- |',
      ...[
        ['SHA-256', report.comparison.previous?.sha256, report.sha256],
        ['Accepted rules', acceptedCount(report.comparison.previous?.rules), acceptedCount(report.rules)],
        ['Format', report.comparison.previous?.format?.detected, report.format?.detected],
        ['Declared license', report.comparison.previous?.declaredLicenses?.join(', '), report.licensing?.declaredLicenses?.join(', ')],
        ['Attribution', report.comparison.previous?.attribution, report.comparison.proposed.reviewed?.attribution ?? report.receipt.candidates.attribution?.value],
        ['Notice fingerprint', report.comparison.previous?.noticesSha256, report.noticesSha256],
      ].map((values) => `| ${values.map(display).join(' | ')} |`),
      '', report.comparison.ruleChanges
        ? `Exact normalized rule changes: +${report.comparison.ruleChanges.added} / −${report.comparison.ruleChanges.removed}.`
        : 'No verified published rule comparison is available.', '',
      'The report artifact contains both sets of overlap counts and discovered notice metadata.', '',
    ] : []),
    ...receiptSummary(report.receipt),
    '### Production overlap', '',
    ...(report.overlap ? ['| Subscription | Exact rule strings | Literal hostname matches |', '| --- | ---: | ---: |',
      ...Object.entries(report.overlap).map(([id, value]) => `| ${id} | ${value.exactRules} | ${value.literalDomainNames} |`),
      '', 'Hostname matches ignore polarity and parent/subdomain coverage.'] : [report.overlapStatus ?? 'Unavailable.']), '',
  ].join('\n');
}

async function proposalFor(report, sources, target, simpleInput) {
  const values = reviewedReceipt(report, report.receipt, simpleInput ?? process.env, target?.id);
  if (target && !process.env.ANALYSIS_RECEIPT) throw new Error('Review the update comparison and provide its analysis receipt digest.');
  if (target && Object.entries(sources).some(([id, entry]) => id !== target.id && entry.source === report.sourceUrl)) {
    throw new Error('Replacement URL is already registered.');
  }
  const { license, licenseUrl, evidenceUrl } = values;
  const url = externalUrl(report.sourceUrl);
  try {
    // Simple review only accepts evidence within the verified feed bytes.
    if (!simpleInput) {
      const evidence = await publicFeedFetch(evidenceUrl, { signal: AbortSignal.timeout(15000) });
      await evidence.body?.cancel();
      if (!evidence.ok) throw new Error('Evidence response is not HTTP 200');
    }
  } catch {
    throw new Error('Provide a directly accessible public HTTPS grant URL. Redirects and private addresses are rejected.');
  }
  const work = await mkdtemp(join(tmpdir(), 'unified-dns-license-'));
  try {
    let licenseFile;
    if (licenseUrl !== sourceLicenses[license].url) {
      licenseFile = join(work, 'LICENSE');
      try {
        await downloadSource(licenseUrl, licenseFile, {
          fetch: publicFeedFetch, allowRedirects: false, maxBytes: 256 * 1024, log: () => {},
        });
      } catch {
        throw new Error('Could not retrieve the reviewed plain-text license document.');
      }
    }
    const id = target?.id ?? 'external-' + createHash('sha256').update(url.href).digest('hex').slice(0, 16);
    const proposed = await createFeedProposal({
      ...values, id, kind: report.subscription, name: values.title ?? values.name, description: values.description ?? 'External DNS filtering source.',
      url: url.href, licenseFile, sourceSha256: report.sha256,
    }, true);
    if (!target) assertNewFeed(proposed, sources, await json('config/source-preservation.json'));
    return { proposal: proposed, reviewed: values };
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}

async function lifecycleReport(operation, sources) {
  const selector = process.env.SOURCE_SELECTOR || process.env.SOURCE_URL;
  const lists = process.env.PRODUCTION_LISTS;
  const snapshot = await publishedSources(lists);
  const target = selector ? selectStandalone(sources, selector) : undefined;
  if (!target && operation === 'prepare-removal-pr') throw new Error('Select the standalone source to remove.');
  const inventory = standaloneInventory(sources, snapshot).filter(({ id }) => !target || id === target.id);
  if (operation === 'inspect' && process.env.CHECK_UPSTREAM === 'true') {
    if (!target) throw new Error('Select one registered source for an upstream comparison.');
    const current = await analyzeExternalSource({ url: target.entry.source, kind: target.entry.standaloneKind });
    inventory[0].upstreamStatus = current.downloadStatus;
    inventory[0].currentUpstreamSha256 = current.sha256 ?? null;
    if (inventory[0].reviewedSha256 && current.sha256) {
      inventory[0].upstreamMatchesReviewed = inventory[0].reviewedSha256 === current.sha256;
    }
  }
  const previous = operation === 'prepare-removal-pr' ? await archivedAnalysis(snapshot, target, lists) : undefined;
  const report = { operation, snapshotVerified: Boolean(snapshot), inventory, affectedSubscriptions: target ? [target.entry.standaloneKind] : [],
    previous, productionOverlap: previous?.overlap ?? null };
  const rendered = [
    '| ID | Name | Subscription | Registered URL | Published URL | License | Attribution | Reviewed SHA-256 | Published SHA-256 | Published rules | Registration | Publication | Upstream matches review |',
    '| --- | --- | --- | --- | --- | --- | --- | --- | --- | ---: | --- | --- | --- |',
    ...inventory.map((entry) => `| ${[entry.id, entry.name, entry.subscription, entry.url, entry.publishedUrl, entry.license, entry.attribution,
      entry.reviewedSha256, entry.publishedSha256, entry.publishedRuleCount, entry.registrationStatus,
      entry.publicationStatus, entry.upstreamMatchesReviewed].map(display).join(' | ')} |`),
    '', snapshot ? 'Production snapshot verified.' : 'Production snapshot unavailable or unverified.', '',
    ...(target && operation === 'prepare-removal-pr' ? [
      `Proposed removal affects **${display(target.entry.standaloneKind)}** only. Historical production snapshots are retained.`,
      `Verified archived rules: ${display(acceptedCount(previous?.rules))}.`,
      'Published source rule counts and exact overlap do not measure unique rules lost after compilation.', '',
      ...(previous?.overlap ? ['| Subscription | Exact rule overlap | Literal hostname overlap |', '| --- | ---: | ---: |',
        ...Object.entries(previous.overlap).map(([id, counts]) => `| ${id} | ${counts.exactRules} | ${counts.literalDomainNames} |`)] : ['Published overlap unavailable.']),
    ] : []),
  ].join('\n');
  await writeFile(process.env.ANALYSIS_REPORT, JSON.stringify(report, null, 2) + '\n');
  if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY, rendered + '\n');
  else console.log(rendered);
  if (operation === 'prepare-removal-pr') {
    await outputProposal({ operation: 'remove', target }, target.entry.standaloneKind);
  }
}

async function outputProposal(proposal, kind, sha256) {
  if (!process.env.GITHUB_OUTPUT) return;
  await appendFile(process.env.GITHUB_OUTPUT, `proposal=${JSON.stringify(proposal)}\nsubscription=${kind}\nsha256=${sha256 ?? ''}\n`);
}

function simpleReviewSummary(report) {
  const values = report.receipt.candidates;
  const rows = [
    ['Source', report.sourceUrl], ['Subscription', report.subscription],
    ['Title', values.feed_title?.value], ['Publisher', values.publisher_name?.value],
    ['Publisher homepage', values.publisher_homepage?.value],
    ['Format', report.format?.detected], ['Blocking rules', report.rules?.blocking],
    ['Exception rules', report.rules?.exceptions], ['Duplicates', report.rules?.duplicates],
    ['License', values.reviewed_license?.value], ['License terms', values.license_url?.value],
    ['Publisher evidence', values.evidence_url?.value], ['Publisher grant', report.publisherMetadata?.redistributionGrant?.join(' ')],
    ['Attribution', values.attribution?.value], ['Copyright notices', values.copyright_notice?.value],
    ['Other notices', values.additional_notice?.value], ['SHA-256', report.sha256],
    ['Decision', report.simpleReview],
  ];
  return [
    '## Add Source review', '', '| Item | Result |', '| --- | --- |',
    ...rows.map(([key, value]) => `| ${key} | ${display(value)} |`), '',
    ...(report.simpleReview === 'Ready for review' ? [
      'Approve only after verifying that the publisher has the right to grant these terms and that the license and attribution are complete.',
      'Approval authorizes exact-byte archiving, normalization and public redistribution of this exact feed in the compiled subscription. It lets the workflow create a draft for review. Merging and production publication remain separate.',
    ] : []), '',
    `[Advanced Management](${repositoryUrl}/actions/workflows/add-source.yml)`, '',
  ].join('\n');
}

async function analyze() {
  const { sources } = await loadConfiguration();
  const operation = process.env.SOURCE_OPERATION;
  if (['inspect', 'prepare-removal-pr'].includes(operation)) {
    await lifecycleReport(operation, sources);
    return;
  }
  const updating = operation === 'prepare-update-pr';
  const selector = process.env.SOURCE_SELECTOR;
  const target = selector ? selectStandalone(sources, selector) : undefined;
  if (updating && !target) throw new Error('Select the registered source to update.');
  if (target && !updating && operation !== 'analyze') throw new Error('Use analyze or prepare-update-pr for a registered source selector.');
  const lists = process.env.PRODUCTION_LISTS;
  let nextRules;
  const report = await analyzeExternalSource({
    url: process.env.SOURCE_URL || target?.entry.source, kind: target?.entry.standaloneKind ?? process.env.SUBSCRIPTION_KIND,
    productionDirectory: lists, sources, onRules: target ? (rules) => { nextRules = rules; } : undefined,
  });
  if (target) {
    const snapshot = await publishedSources(lists);
    let priorRules;
    const previous = await archivedAnalysis(snapshot, target, lists, (rules) => { priorRules = rules; });
    report.lifecycleTarget = { id: target.id, configurationSha256: hashBytes(JSON.stringify(target.entry)),
      publishedSha256: previous?.sha256 };
    report.comparison = {
      previous, currentRegistration: { id: target.id, url: target.entry.source,
        license: target.entry.license, attribution: target.entry.attribution, licenseReview: target.entry.licenseReview },
      proposed: { sha256: report.sha256, rules: report.rules, format: report.format,
        declaredLicenses: report.licensing?.declaredLicenses, noticesSha256: report.noticesSha256,
        publisherMetadata: report.publisherMetadata, overlap: report.overlap },
      ruleChanges: compareNormalizedRules(priorRules, nextRules),
    };
    if (!snapshot) report.overlap = null;
  }
  const document = await publisherDocument(process.env.PUBLISHER_DOCUMENT_URL);
  report.receipt = registrationReceipt(report, document);
  if (document?.status === 'failed') (report.rejectionReasons ??= []).push('Public publisher document download or text verification failed.');
  const simple = operation === 'simple-review' || operation === 'simple-prepare';
  const register = updating || operation === 'prepare-registration-pr' || operation === 'simple-prepare';
  let proposal;
  if (report.licensing) {
    report.licensing.maintainerApproved = !simple && register && process.env.APPROVE_REDISTRIBUTION === 'true';
    report.licensing.status = report.receipt.licenseStatus;
  }
  if (simple || register) {
    try {
      const simpleInput = simple ? simpleAddReview(report, report.receipt,
        register ? process.env.ANALYSIS_RECEIPT ?? '' : undefined) : undefined;
      if (simple) report.simpleReview = register ? 'Receipt revalidated' : 'Ready for review';
      if (register) {
        const result = await proposalFor(report, sources, target, simpleInput);
        if (simple) report.licensing.maintainerApproved = true;
        proposal = result.proposal;
        report.registrationEligible = true;
        report.licensing.status = 'approved';
        report.licensing.reviewedIdentifier = proposal.preservation.license;
        report.receipt.reviewed = result.reviewed;
        if (report.comparison) report.comparison.proposed.reviewed = result.reviewed;
        report.licensing.redistributionVerified = true;
        report.licensing.evidenceUrl = proposal.preservation.evidenceUrl;
        report.licensing.licenseUrl = proposal.preservation.licenseUrl;
        report.licensing.attribution = Object.values(proposal.registry)[0].attribution;
        report.recommendation = 'Registration proposal ready for human review at this checksum.';
        report.maintainerAction = 'Review the draft PR, exact feed hash, evidence and attribution. Wait for the required validate check.';
      }
    } catch (error) {
      if (simple) report.simpleReview = error.message;
      report.maintainerAction = error.message;
      (report.rejectionReasons ??= []).push(error.message);
      report.recommendation = 'Registration rejected. Resolve the review requirements and rerun.';
    }
  } else {
    report.maintainerAction = report.compatible && report.preservationLimitsMet && report.licensing?.status === 'requires-review' && !report.registeredSourceIds?.length
      ? 'Review the publisher grant. To propose registration, rerun with the evidence inputs and explicit approval.'
      : 'Review the analysis before considering any registration.';
  }
  for (const reason of new Set([report.reason, report.contentStatus, ...(report.rejectionReasons ?? [])].filter(Boolean))) {
    console.error(`External source diagnostic: ${display(reason).slice(0, 1000)}`);
  }
  await writeFile(process.env.ANALYSIS_REPORT, `${JSON.stringify(report, null, 2)}\n`);
  const rendered = simple ? simpleReviewSummary(report) : summary(report);
  if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY, rendered);
  else console.log(rendered);
  if (report.simpleReview === 'Ready for review' && process.env.GITHUB_OUTPUT) {
    await appendFile(process.env.GITHUB_OUTPUT, `receipt=${report.receipt.digest}\n`);
  }
  if (proposal) await outputProposal(updating ? { operation: 'update', target, replacement: proposal } : proposal,
    report.subscription, report.sha256);
  if ((register && !proposal) || (simple && !register && report.simpleReview !== 'Ready for review')) process.exitCode = 1;
}

async function apply() {
  const proposal = JSON.parse(process.env.FEED_PROPOSAL);
  const sha = process.env.FEED_SHA256;
  const lifecycle = ['remove', 'update'].includes(proposal.operation);
  const feed = proposal.replacement ?? proposal;
  if (proposal.operation !== 'remove' && (!/^[a-f0-9]{64}$/.test(sha) || feed.preservation.sourceSha256 !== sha)) {
    throw new Error('Missing or inconsistent analyzed source checksum');
  }
  if (lifecycle) await applyLifecycleProposal(proposal);
  else await applyFeedProposal(proposal);
  const title = lifecycle ? proposal.target.entry.standaloneKind : basename(proposal.sourceFile).replace('-sources.txt', '');
  const action = lifecycle ? proposal.operation : 'add';
  await writeFile(process.env.PROPOSAL_BODY, [
    `Propose to ${action} one external DNS feed in the standalone ${title}.`, '',
    ...(lifecycle ? [`Registered source ID: ${proposal.target.id}`, ''] : []),
    ...(sha ? [`Analyzed SHA-256: \`${sha}\``, ''] : ['Historical publication archives are retained.', '']),
    'Review the analysis artifact, exact URL, publisher evidence and attribution before approving.',
    `Workflow run: https://github.com/westridaz/unified-dns-update-sandbox/actions/runs/${process.env.GITHUB_RUN_ID}`,
  ].join('\n'));
}

try {
  if (process.argv[2] === 'analyze') await analyze();
  else if (process.argv[2] === 'apply') await apply();
  else throw new Error('Expected analyze or apply');
} catch (error) {
  // Lifecycle selection errors are constant strings. Other exceptions can include unchecked inputs.
  const safe = /^(?:Unknown source ID|Select (?:one registered|one registered standalone|the standalone|the registered)|Use analyze or prepare-update-pr|The reviewed update would make no changes)/.test(error.message);
  const message = safe ? display(error.message)
    : 'External source operation failed. Verify the input, checkout, or proposal and see the analysis report if available.';
  console.error(message);
  if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY, message + '\n');
  if (safe && process.argv[2] === 'analyze' && process.env.ANALYSIS_REPORT) {
    await writeFile(process.env.ANALYSIS_REPORT, JSON.stringify({ rejectionReasons: [error.message] }) + '\n');
  }
  process.exitCode = 1;
}
