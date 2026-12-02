import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { planCustomRules } from '../scripts/manage-custom-rules.js';

const exec = promisify(execFile);
const script = fileURLToPath(new URL('../scripts/manage-custom-rules.js', import.meta.url));
const plan = (input, overrides = {}) => planCustomRules({
  input, local: '! Keep this comment\n', subscription: 'blocklist',
  operation: 'add', matching: 'exact-host', ...overrides,
});

test('adds exact hosts from mixed separators and handles IDNs, duplicates and existing rules', async () => {
  const local = '! Header\r\nOLD.example\r\n# Keep this too';
  const { report, proposed } = await plan('OLD.EXAMPLE, a.example\tb.example\nBücher.example\na.example.\n\n! ignored', { local });
  assert.equal(report.inputCount, 5);
  assert.deepEqual(report.existing, ['|old.example^']);
  assert.deepEqual(report.added, ['|a.example^', '|b.example^', '|xn--bcher-kva.example^']);
  assert.equal(report.duplicates.length, 1);
  assert.equal(report.currentCount, 1);
  assert.equal(report.proposedCount, 4);
  assert.equal(proposed, local + '\r\n|a.example^\r\n|b.example^\r\n|xn--bcher-kva.example^\r\n');
});

test('constructs the selected scope and polarity and preserves native modifiers and regex', async () => {
  for (const [subscription, prefix] of [['blocklist', ''], ['allowlist', '@@']]) {
    const exact = await plan('Example.com', { subscription });
    const suffix = await plan('Example.com', { subscription, matching: 'include-subdomains' });
    assert.deepEqual(exact.report.added, [`${prefix}|example.com^`]);
    assert.deepEqual(suffix.report.added, [`${prefix}||example.com^`]);
    const native = [`${prefix}||example.com^$dnstype=A,important`, `${prefix}/^host\\.example\\.com$/`];
    const { report } = await plan(native.join('\n'), { subscription, matching: 'native-rules' });
    assert.deepEqual(report.added, native);
  }
});

test('removes precisely matched normalized entries and retains other scope, modifiers and comments', async () => {
  const local = '! Header\r\n  EXAMPLE.com\r\n||example.com^\r\n|example.com^$important\n|example.com^\n\n# End';
  const { report, proposed } = await plan('example.com unavailable.example', { local, operation: 'remove' });
  assert.deepEqual(report.removed, ['|example.com^']);
  assert.deepEqual(report.missing, ['|unavailable.example^']);
  assert.equal(report.currentCount, 4);
  assert.equal(report.proposedCount, 2);
  assert.equal(proposed, '! Header\r\n||example.com^\r\n|example.com^$important\n\n# End');
});

test('rejects invalid batches without partial edits', async () => {
  const domain = await plan('valid.example https://example.com/ $(touch should-not-exist)');
  assert.equal(domain.report.invalid.length, 3);
  assert.deepEqual(domain.report.added, []);
  const native = await plan('@@||good.example^\n||wrong.example^\n##.hide\n||x.example/path\n@@/[a/', {
    subscription: 'allowlist', matching: 'native-rules',
  });
  assert.equal(native.report.invalid.length, 4);
  assert.equal(native.proposed, '! Keep this comment\n');
  for (const input of ['x'.repeat(16 * 1024 + 1), 'a.example '.repeat(251), '\0x.example', '! only a comment']) {
    assert.ok((await plan(input)).report.batchError);
  }
});

test('analyze, no-op and invalid prepare runs leave the working file untouched', async (t) => {
  const cwd = await mkdtemp(join(tmpdir(), 'unified-manage-rules-test-'));
  t.after(() => rm(cwd, { force: true, recursive: true }));
  await mkdir(join(cwd, 'custom'));
  const file = join(cwd, 'custom/blocklist.txt');
  const local = '! Header\n|existing.example^\n';
  await writeFile(file, local);
  const env = {
    ...process.env, SUBSCRIPTION_KIND: 'blocklist', RULE_OPERATION: 'add', RULE_MATCHING: 'exact-host',
    RULE_REPORT: join(cwd, 'report.json'), GITHUB_STEP_SUMMARY: join(cwd, 'summary'),
    GITHUB_OUTPUT: join(cwd, 'output'), PROPOSAL_BODY: join(cwd, 'pr.md'),
    PRODUCTION_LISTS: join(cwd, 'missing-snapshot'),
  };
  const run = (RULE_MODE, RULE_INPUT) => exec(process.execPath, [script], { cwd, env: { ...env, RULE_MODE, RULE_INPUT } });

  await run('analyze', 'new.example');
  let report = JSON.parse(await readFile(env.RULE_REPORT, 'utf8'));
  assert.equal(report.mode, 'analyze');
  assert.equal(report.changed, true);
  assert.match(report.overlapStatus, /verification failed/);
  assert.equal(await readFile(file, 'utf8'), local);
  assert.match(await readFile(env.GITHUB_STEP_SUMMARY, 'utf8'), /Removing a local rule may leave a hostname blocked/);

  await run('prepare-rules-pr', 'existing.example');
  report = JSON.parse(await readFile(env.RULE_REPORT, 'utf8'));
  assert.equal(report.changed, false);
  await assert.rejects(readFile(env.GITHUB_OUTPUT), { code: 'ENOENT' });

  await assert.rejects(run('prepare-rules-pr', 'new.example\n$(touch injected)'), /Invalid batch/);
  assert.equal(await readFile(file, 'utf8'), local);
  await assert.rejects(readFile(join(cwd, 'injected')), { code: 'ENOENT' });
  await assert.rejects(readFile(env.GITHUB_OUTPUT), { code: 'ENOENT' });

  await run('prepare-rules-pr', 'new.example');
  assert.equal(await readFile(file, 'utf8'), local + '|new.example^\n');
  assert.equal(await readFile(env.GITHUB_OUTPUT, 'utf8'), 'changed=true\n');
});
