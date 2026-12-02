import { createWriteStream } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import { setTimeout as delay } from 'node:timers/promises';

const MAX_BYTES = 128 * 1024 * 1024;
const REDIRECTS = new Set([301, 302, 303, 307, 308]);

class DownloadError extends Error {
  constructor(message, retryable = false) {
    super(message);
    this.retryable = retryable;
  }
}

async function request(url, fetch, signal, allowRedirects) {
  for (let redirects = 0; redirects < 5; redirects += 1) {
    const response = await fetch(url, { signal, redirect: 'manual' });
    if (!REDIRECTS.has(response.status)) return response;
    const location = response.headers.get('location');
    await response.body?.cancel();
    if (!allowRedirects) throw new DownloadError('External feed redirects are not allowed');
    if (!location) throw new DownloadError('Redirect has no Location header');
    url = new URL(location, url);
    if (url.protocol !== 'https:' || url.username || url.password) {
      throw new DownloadError('Redirect must use HTTPS without credentials');
    }
  }
  throw new DownloadError('Too many redirects');
}

export async function downloadSource(url, destination, {
  fetch = globalThis.fetch, timeoutMs = 45_000, attempts = 3, retryDelayMs = 500,
  log = console.log, allowRedirects = true, maxBytes = MAX_BYTES,
} = {}) {
  const started = performance.now();
  const failures = [];
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    const signal = AbortSignal.timeout(timeoutMs);
    try {
      const response = await request(url, fetch, signal, allowRedirects);
      const contentType = response.headers.get('content-type') ?? '';
      if (response.status !== 200 || !response.body || response.headers.has('content-range') || /html|json|xml/i.test(contentType)) {
        await response.body?.cancel();
        if (response.status !== 200) {
          const status = response.status;
          throw new DownloadError(`HTTP ${status}`, status === 408 || status === 429 || status >= 500);
        }
        throw new DownloadError(`Expected a full text list, received ${contentType || 'no body'}`);
      }

      let bytes = 0;
      await pipeline(response.body, async function* (chunks) {
        for await (const chunk of chunks) {
          bytes += chunk.length;
          if (bytes > maxBytes) throw new DownloadError(maxBytes === MAX_BYTES ? 'Response exceeds 128 MiB' : 'Response exceeds document size limit');
          yield chunk;
        }
      }, createWriteStream(destination), { signal });
      if (bytes === 0) throw new DownloadError('Empty response');
      return { bytes, attempts: attempt, downloadDurationMs: Math.round(performance.now() - started), failures };
    } catch (error) {
      const reason = signal.aborted ? `timed out after ${timeoutMs} ms`
        : [error.message, error.cause?.code].filter(Boolean).join(' ');
      failures.push({ attempt, reason });
      if (attempt === attempts || error.retryable === false) {
        const failure = new Error(`${reason} (attempt ${attempt}/${attempts})`, { cause: error });
        failure.download = { attempts: attempt, downloadDurationMs: Math.round(performance.now() - started), failures };
        throw failure;
      }
      log(`Retrying ${url} after attempt ${attempt}/${attempts}: ${reason}`);
      await delay(retryDelayMs * attempt);
    }
  }
}
