export const statisticsSchemaVersion = 1;

export function sourceSize(location, count, previous, ratio) {
  if (!location.startsWith('https://')) return { sizeStatus: 'local', previousValidRules: null };
  if (previous?.source !== location || !Number.isSafeInteger(previous.validRules) || previous.validRules < 1) {
    return { sizeStatus: 'no baseline', previousValidRules: null };
  }
  const previousValidRules = previous.validRules;
  const fraction = count / previousValidRules;
  const sizeStatus = fraction < ratio.minimum ? 'small' : fraction > ratio.maximum ? 'large' : 'normal';
  return { sizeStatus, previousValidRules };
}

export function productionStatistics(metadata, previous, publication = {}) {
  const profiles = Object.fromEntries(Object.entries(metadata.profiles).map(([id, profile]) => {
    const prior = previous?.profiles[id];
    return [id, {
      ...profile,
      changes: prior ? {
        blockingRules: profile.blockingRules - prior.blockingRules,
        exceptionRules: profile.exceptionRules - prior.exceptionRules,
        outputRules: profile.outputRules - prior.outputRules,
        outputBytes: profile.outputBytes - prior.outputBytes,
      } : null,
    }];
  }));
  return {
    schemaVersion: statisticsSchemaVersion, updatedAt: metadata.updatedAt, compilationDurationMs: metadata.compilationDurationMs,
    ...(metadata.peakMemoryBytes !== undefined && { peakMemoryBytes: metadata.peakMemoryBytes }),
    ...(metadata.globalStatistics && { globalStatistics: metadata.globalStatistics }),
    ...publication, profiles, sources: metadata.sources,
  };
}

export function statisticsMarkdown(stats) {
  return [
    '### Production statistics',
    '',
    ...(stats.publishedAt ? [`Last successful publication (timestamp recorded before push): ${stats.publishedAt}`, ''] : []),
    `Build duration: ${stats.compilationDurationMs} ms`,
    ...(stats.globalStatistics ? ['', `${stats.globalStatistics.uniqueBlockedDomainEntries} unique blocked domain entries across ${stats.globalStatistics.subscriptionCount} subscriptions.`,
      `${stats.globalStatistics.blockingRules} blocking rules, ${stats.globalStatistics.exceptionRules} exceptions, ${stats.globalStatistics.duplicateDomainEntries} cross-subscription duplicate domain entries.`] : []),
    '',
    '| Profile | Blocking | Exceptions | Rejected inputs | Exact duplicate inputs | Bytes | Rule change |',
    '| --- | ---: | ---: | ---: | ---: | ---: | ---: |',
    ...Object.entries(stats.profiles).map(([id, p]) => (
      `| ${id} | ${p.blockingRules} | ${p.exceptionRules} | ${p.rejectedRules} | ${p.duplicateInputRules ?? '—'} | ${p.outputBytes} | ${p.changes?.outputRules ?? '—'} |`
    )),
    '',
    '| Source | Availability | Attempts | Download ms | Valid inputs | Rejected inputs | Size check |',
    '| --- | --- | ---: | ---: | ---: | ---: | --- |',
    ...Object.entries(stats.sources).map(([id, s]) => (
      `| ${id} | ${s.downloadStatus} | ${s.attempts} | ${s.downloadDurationMs ?? '—'} | ${s.validRules} | ${s.rejectedRules} | ${s.sizeStatus ?? '—'} |`
    )),
    '',
  ].join('\n');
}

function cell(value) {
  return String(value ?? '—').replace(/[\r\n]/g, ' ').replace(/[&<>|]/g, (char) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '|': '&#124;' }[char]
  ));
}

export function healthMarkdown(events, error) {
  return [
    '### Source health',
    '',
    ...(error ? [`Build failed: ${cell(error)}`, ''] : []),
    '| Source | Status | Attempts | Download ms | Rules (previous) | Detail |',
    '| --- | --- | ---: | ---: | --- | --- |',
    ...events.map((event) => {
      const detail = [event.sizeStatus, event.error,
        ...(event.failures ?? []).map(({ attempt, reason }) => `Attempt ${attempt}: ${reason}`)].filter(Boolean);
      return `| ${[event.id, event.status, event.attempts, event.downloadDurationMs,
        event.validRules === undefined ? null : `${event.validRules} (${event.previousValidRules ?? '—'})`,
        detail.join(' / ') || null].map(cell).join(' | ')} |`;
    }),
    '',
  ].join('\n');
}
