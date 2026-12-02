import { appendFile, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import compile from '@adguard/hostlist-compiler';
import { classifyFeedLine, productionRuleOverlap } from './external-source-analysis.js';
import { isComment, normalizeStandaloneRule } from './filter-format.js';

const maxBytes = 16 * 1024;
const maxEntries = 250;
const hostnameInput = /^[\p{L}\p{M}\p{N}.-]+$/u;

function normalizeInput(value, subscription, matching) {
  if (matching === 'native-rules') {
    // Enforce polarity on the original text to avoid interpreting a bare domain
    // or a blocking rule as an exception in native mode.
    if (hostnameInput.test(value)) {
      throw new Error('Use explicit AdGuard Home DNS syntax in native mode');
    }
    const candidate = classifyFeedLine(value, subscription);
    if (candidate.type !== 'candidate') throw new Error(`Invalid or incompatible DNS rule (${candidate.type})`);
    return normalizeStandaloneRule(value, subscription)[0];
  }
  if (!hostnameInput.test(value)) throw new Error('Expected a bare DNS hostname');
  const rule = normalizeStandaloneRule(value, subscription)[0];
  return matching === 'include-subdomains' ? rule.replace('|', '||') : rule;
}

export async function planCustomRules({ input, local, subscription, operation, matching, productionDirectory }) {
  if (!['blocklist', 'allowlist'].includes(subscription) || !['add', 'remove'].includes(operation)
      || !['exact-host', 'include-subdomains', 'native-rules'].includes(matching)) {
    throw new Error('Unknown subscription, operation or matching method');
  }
  const lines = local.match(/[^\n]*\n|[^\n]+$/g) ?? [];
  const localRules = lines.map((line) => {
    const value = line.trim();
    return value && !isComment(value) ? normalizeStandaloneRule(value, subscription)[0] : null;
  });
  const currentCount = localRules.filter(Boolean).length;
  const report = {
    schemaVersion: 1, subscription, operation, matching, inputCount: 0, valid: [], invalid: [],
    duplicates: [], existing: [], added: [], removed: [], missing: [], currentCount,
    proposedCount: currentCount, overlap: null, changed: false,
  };
  if (Buffer.byteLength(input, 'utf8') > maxBytes || /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]|\r(?!\n)/.test(input)) {
    report.batchError = 'Input exceeds 16 KiB or contains unsupported control characters.';
    return { report, proposed: local };
  }

  const entries = input.split(/\r?\n/).flatMap((raw, index) => {
    const line = raw.trim();
    if (!line || (isComment(line) && classifyFeedLine(line, subscription).type === 'comment')) return [];
    return (matching === 'native-rules' ? [line] : line.split(/[\s,]+/u).filter(Boolean))
      .map((value) => ({ value, line: index + 1 }));
  });
  report.inputCount = entries.length;
  if (!entries.length || entries.length > maxEntries) {
    report.batchError = entries.length ? 'Input exceeds 250 entries.' : 'Provide at least one entry.';
    return { report, proposed: local };
  }

  const parsed = [];
  for (const entry of entries) {
    try {
      parsed.push({ ...entry, rule: normalizeInput(entry.value, subscription, matching) });
    } catch (error) {
      report.invalid.push({ ...entry, reason: error.message });
    }
  }

  const candidates = new Set(parsed.map(({ rule }) => rule));
  const accepted = new Set();
  if (candidates.size) {
    const temp = await mkdtemp(join(tmpdir(), 'unified-custom-rules-'));
    try {
      const file = join(temp, 'candidates.txt');
      await writeFile(file, [...candidates].join('\n') + '\n');
      const rules = await compile({
        name: 'Custom DNS rule validation',
        sources: [{ source: file, type: 'adblock', transformations: ['Validate'] }],
      });
      for (const rule of rules) accepted.add(rule);
    } finally {
      await rm(temp, { recursive: true, force: true });
    }
  }

  const requested = new Set();
  for (const { rule, ...entry } of parsed) {
    if (!accepted.has(rule)) report.invalid.push({ ...entry, reason: 'Rejected by Hostlist Compiler' });
    else if (requested.has(rule)) report.duplicates.push({ ...entry, rule });
    else requested.add(rule);
  }
  report.valid = [...requested];
  const present = new Set(localRules.filter(Boolean));
  report.existing = report.valid.filter((rule) => present.has(rule));
  if (operation === 'remove') report.missing = report.valid.filter((rule) => !present.has(rule));

  if (productionDirectory) {
    try {
      report.overlap = await productionRuleOverlap(productionDirectory, requested);
    } catch {
      report.overlapStatus = 'Production snapshot verification failed.';
    }
  }
  if (report.invalid.length) return { report, proposed: local };

  const newline = local.includes('\r\n') ? '\r\n' : '\n';
  let proposed = local;
  if (operation === 'add') {
    report.added = report.valid.filter((rule) => !present.has(rule));
    if (report.added.length) {
      const separator = local && !local.endsWith('\n') ? newline : '';
      proposed += separator + report.added.join(newline) + newline;
    }
  } else {
    report.removed = report.existing;
    const kept = lines.filter((_, index) => !requested.has(localRules[index]));
    proposed = kept.join('');
  }
  report.proposedCount = operation === 'add' ? currentCount + report.added.length
    : localRules.filter((rule) => rule && !requested.has(rule)).length;
  report.changed = local !== proposed;
  return { report, proposed };
}

function summarize(report) {
  return [
    '## Custom DNS rules', '',
    `Requested operation: ${report.operation}`,
    `Target: ${report.subscription} (${report.matching})`, '',
    '| Metric | Count |', '| --- | ---: |',
    ...Object.entries({
      'Input entries': report.inputCount, 'Valid distinct rules': report.valid.length,
      'Invalid entries': report.invalid.length, 'Duplicate entries': report.duplicates.length,
      'Existing rules': report.existing.length, 'New rules': report.added.length,
      'Matched rules to remove': report.removed.length, 'Missing rules': report.missing.length,
      'Current local rules': report.currentCount, 'Proposed local rules': report.proposedCount,
    }).map(([label, count]) => `| ${label} | ${count} |`),
    '', '### Production overlap', '',
    ...(report.overlap ? ['| Subscription | Exact rule strings | Literal hostname matches |', '| --- | ---: | ---: |',
      ...Object.entries(report.overlap).map(([id, value]) => `| ${id} | ${value.exactRules} | ${value.literalDomainNames} |`)]
      : [report.overlapStatus ?? 'Unavailable.']),
    '', 'Hostname matches ignore polarity and parent/subdomain coverage. These are local changes. Removing a local rule may leave a hostname blocked by another rule or subscription.',
    '', '### Expected changes and recommendation', '', report.recommendation, '',
    ...(report.operation === 'remove' && report.matching === 'exact-host' && report.missing.length
      ? ['Exact-host entries missing from the local file:', '', ...report.missing.map((rule) => `- \`${rule}\``), ''] : []),
    ...(report.invalid.length ? ['Invalid entry details are in the JSON report.'] : []),
  ].join('\n') + '\n';
}

async function main(env) {
  const { SUBSCRIPTION_KIND, RULE_OPERATION, RULE_MATCHING, RULE_INPUT, RULE_MODE } = env;
  if (!['blocklist', 'allowlist'].includes(SUBSCRIPTION_KIND) || !['analyze', 'prepare-rules-pr'].includes(RULE_MODE)) {
    throw new Error('Unknown subscription or execution mode');
  }
  const file = `custom/${SUBSCRIPTION_KIND}.txt`;
  const local = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(await readFile(file));
  const { report, proposed } = await planCustomRules({
    input: RULE_INPUT, local, subscription: SUBSCRIPTION_KIND, operation: RULE_OPERATION,
    matching: RULE_MATCHING, productionDirectory: env.PRODUCTION_LISTS,
  });
  report.mode = RULE_MODE;
  const invalid = Boolean(report.batchError || report.invalid.length);
  report.recommendation = report.batchError ?? (invalid ? 'Correct the invalid entries and retry. The entire batch was rejected.'
    : !report.changed ? 'No local changes are needed.'
      : RULE_MODE === 'analyze' ? 'Review the proposed local changes and rerun in prepare-rules-pr mode if acceptable.'
        : 'Review the draft diff and approve its workflow runs. The required validate check must pass.');
  await writeFile(env.RULE_REPORT, JSON.stringify(report, null, 2) + '\n');
  await appendFile(env.GITHUB_STEP_SUMMARY, summarize(report));
  if (RULE_MODE !== 'prepare-rules-pr') return;
  if (invalid) throw new Error('Invalid batch. See the analysis report.');
  if (!report.changed) return;
  await writeFile(file, proposed);
  await writeFile(env.PROPOSAL_BODY, [
    `Proposed local ${report.subscription} edit. Add ${report.added.length} rule(s) and remove ${report.removed.length} matching rule(s).`,
    '', 'Review the file diff for the exact rules. Local changes do not guarantee changes to effective DNS filtering.',
    '', 'Select **Approve workflows to run** and wait for the required `validate` check before review.',
  ].join('\n') + '\n');
  await appendFile(env.GITHUB_OUTPUT, 'changed=true\n');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main(process.env);
}
