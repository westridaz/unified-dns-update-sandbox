import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { rm, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import compile from '@adguard/hostlist-compiler';
import { externalFeedLineError, parseExternalFeedLine } from './external-feed-format.js';
import { declaredSourceLicenses } from './source-licenses.js';
import { isComment, normalizeRule, normalizeStandaloneRule, textLineBatches, textLines } from './filter-format.js';

async function localInput(path, root) {
  const raw = new URL(path, root);
  const info = await stat(raw);
  if (!info.isFile()) throw new Error('Local source must be a regular file');
  return { raw, bytes: info.size, attempts: 0 };
}

export async function prepareSource(entry, root, directory, index, download, { allowMalformed = false, onDownload } = {}) {
  const remote = entry.source.startsWith('https://');
  const normalized = join(directory, `normalized-${index}.txt`);
  const filename = join(directory, `source-${index}.txt`);
  const { raw, ...transfer } = remote ? await download(entry.source, entry.standaloneKind) : await localInput(entry.source, root);
  onDownload?.(transfer);
  const notices = [];
  let noticeBytes = 0;
  let lineNumber = 0;
  let inputRules = 0;
  let malformedLines = 0;
  const formats = new Set();

  const pinnedSource = remote && entry.licenseReview?.sourceSha256;
  const digest = pinnedSource ? createHash('sha256') : undefined;
  const stream = createReadStream(raw);
  if (digest) stream.on('data', (chunk) => digest.update(chunk));
  await pipeline(stream, async function* (chunks) {
    let batch = '';
    for await (const lines of textLineBatches(chunks)) {
      for (const line of lines) {
        lineNumber += 1;
        if (!line) continue;
        try {
          const parsed = remote && entry.standaloneKind ? parseExternalFeedLine(line, entry.standaloneKind) : undefined;
          const error = parsed && externalFeedLineError(parsed, entry.standaloneKind);
          if (error) throw new Error(error);
          if (parsed?.format) formats.add(parsed.format);
          const notice = parsed ? parsed.notice : isComment(line) ? line : undefined;
          if (remote && notice) {
            if (entry.licenseReview && declaredSourceLicenses(notice).some((id) => id !== entry.license)) {
              throw new Error('Upstream license declaration conflicts with the reviewed license');
            }
            noticeBytes += Buffer.byteLength(notice) + 1;
            if (noticeBytes > 1024 * 1024) throw new Error('Upstream notices exceed 1 MiB');
            notices.push(notice);
          }
          if (isComment(line)) continue;
          for (const rule of (parsed?.rules ?? (entry.standaloneKind
            ? normalizeStandaloneRule(line, entry.standaloneKind) : normalizeRule(line, entry.type)))) {
            inputRules += 1;
            batch += `${rule}\n`;
            if (batch.length >= 65536) {
              yield batch;
              batch = '';
            }
          }
        } catch (error) {
          if (!allowMalformed || noticeBytes > 1024 * 1024) throw new Error(`line ${lineNumber}: ${error.message}`, { cause: error });
          malformedLines += 1;
        }
      }
    }
    if (batch) yield batch;
  }, createWriteStream(normalized));
  if (digest && digest.digest('hex') !== pinnedSource) throw new Error('Approved source bytes changed; redistribution must be reviewed again');
  if (remote && !inputRules) throw new Error('Upstream list contains no filtering rules');

  const compilerStarted = performance.now();
  const validated = inputRules ? await compile({
    name: entry.name,
    sources: [{ source: normalized, type: entry.type, transformations: ['Validate'] }],
  }) : [];

  const compilerDurationMs = inputRules ? performance.now() - compilerStarted : 0;
  let validRules = 0;
  let hasModifiers = false;
  await pipeline(async function* () {
    let batch = '';
    for (const line of validated) {
      if (!line || isComment(line)) continue;
      validRules += 1;
      hasModifiers ||= line.includes('$');
      batch += `${line}\n`;
      if (batch.length >= 65536) {
        yield batch;
        batch = '';
      }
    }
    if (batch) yield batch;
  }, createWriteStream(filename));

  if ((remote && validRules === 0) || ((!remote || entry.standaloneKind) && !allowMalformed && validRules !== inputRules)) {
    throw new Error(`Hostlist Compiler accepted ${validRules} of ${inputRules} rules`);
  }
  await rm(normalized);
  const sourceFormat = formats.size > 1 ? 'mixed' : [...formats][0];
  return { filename, notices, inputRules, validRules, malformedLines, hasModifiers, compilerDurationMs, sourceFormat, ...transfer };
}

export async function prepareExclusions(paths, root, directory) {
  const files = [];
  for (const path of new Set(paths)) {
    const filename = join(directory, `exclusions-${files.length}.txt`);
    await pipeline(createReadStream(new URL(path, root)), async function* (chunks) {
      for await (const line of textLines(chunks)) {
        if (line && !isComment(line)) yield `${line}\n`;
      }
    }, createWriteStream(filename));
    files.push(filename);
  }
  return files;
}
