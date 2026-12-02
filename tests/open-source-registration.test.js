import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const exec = promisify(execFile);
const script = fileURLToPath(new URL('../scripts/open-source-registration.sh', import.meta.url));

for (const mode of ['feed', 'rules', 'prepare-removal-pr', 'prepare-update-pr']) {
  test(`opens a ${mode} draft only from the allowed files`, (t) => exerciseDraft(t, mode));
}

async function exerciseDraft(t, mode) {
  const dir = await mkdtemp(join(tmpdir(), 'unified-registration-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const checkout = join(dir, 'checkout');
  const remote = join(dir, 'remote');
  const proposal = join(dir, 'proposal');
  const bin = join(dir, 'bin');
  await Promise.all([checkout, proposal, bin].map((path) => mkdir(path)));
  const git = (...args) => exec('git', args, { cwd: checkout });
  await git('init', '-b', 'main');
  await git('init', '--bare', remote);
  await git('remote', 'add', 'origin', remote);
  await mkdir(join(checkout, 'config'));
  await mkdir(join(checkout, 'custom'));
  const allowed = mode === 'rules' ? ['custom/allowlist.txt']
    : mode === 'prepare-removal-pr' ? ['config/sources.json', 'custom/allowlist-sources.txt']
      : mode === 'prepare-update-pr' ? ['config/source-preservation.json', 'config/sources.json']
        : ['config/source-preservation.json', 'config/sources.json', 'custom/allowlist-sources.txt'];
  const unrelated = 'README.md';
  for (const file of [...allowed, unrelated]) {
    await writeFile(join(checkout, file), 'original\n');
  }
  await git('add', '.');
  await git('-c', 'user.name=Test', '-c', 'user.email=test@example.com', 'commit', '-m', 'Initial fixture');
  await git('branch', 'production');
  await git('push', 'origin', 'main', 'production');
  const originalRefs = (await git('ls-remote', '--heads', 'origin')).stdout;
  const calls = join(dir, 'gh-calls');
  const summary = join(dir, 'summary');
  await writeFile(join(bin, 'gh'), `#!/bin/bash
set -eu
test "$GH_TOKEN" = fixture-token
printf '%s\\n' "$*" >> "$GH_CALLS"
if [[ $1 == pr ]]; then
  printf '%s\\n' 'https://github.com/example/project/pull/42'
fi
`, { mode: 0o755 });
  await writeFile(join(proposal, 'pr.md'), 'Fixture proposal\n');
  const openDraft = () => exec('bash', [script, proposal, mode], {
    cwd: checkout,
    env: {
      ...process.env,
      PATH: `${bin}:${process.env.PATH}`,
      GH_TOKEN: 'fixture-token',
      GH_CALLS: calls,
      SUBSCRIPTION_KIND: 'allowlist',
      GITHUB_RUN_ID: '123',
      GITHUB_RUN_ATTEMPT: '2',
      GITHUB_STEP_SUMMARY: summary,
    },
  });
  const writePatch = async (files) => {
    for (const file of files) {
      await writeFile(join(checkout, file), 'original\nproposed\n');
    }
    await writeFile(join(proposal, 'proposal.patch'), (await git('diff', '--full-index')).stdout);
    await git('restore', '--', ...files);
  };
  await writePatch([...allowed, unrelated]);
  await assert.rejects(openDraft, mode === 'rules' ? /only edit the selected custom rules file/
    : /only the three registration files/);
  assert.equal((await git('ls-remote', '--heads', 'origin')).stdout, originalRefs);
  await assert.rejects(readFile(calls), { code: 'ENOENT' });

  await git('restore', '--staged', '--worktree', '.');
  await writePatch(allowed);
  await openDraft();
  const refs = (await git('ls-remote', '--heads', 'origin')).stdout.trim().split('\n');
  const branch = `${mode === 'rules' ? 'custom-rules' : 'source-registration'}/123-2`;
  assert.ok(refs.some((ref) => ref.endsWith(`\trefs/heads/${branch}`)));
  assert.equal(refs.filter((ref) => !ref.endsWith(`\trefs/heads/${branch}`)).join('\n') + '\n', originalRefs);
  const changed = (await git('diff-tree', '--no-commit-id', '--name-only', '-r', 'HEAD')).stdout.trim();
  assert.deepEqual(changed.split('\n'), allowed);
  const ghCalls = await readFile(calls, 'utf8');
  assert.ok(ghCalls.startsWith(`auth setup-git --hostname github.com\npr create --draft --base main --head ${branch} `));
  assert.match(await readFile(summary, 'utf8'), /Approve workflows to run.*required validate check/);
}
