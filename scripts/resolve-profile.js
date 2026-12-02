/**
 * Resolve the configured inputs for a profile without downloading or compiling rules.
 * The caller validates the registry and profile references before resolving them.
 */
export function resolveProfile(sources, { sharedSources, exclusionsSources, profiles }, id) {
  const { name, output } = profiles[id];
  const inputs = enabledSourceIds(sources, { sharedSources, profiles }, id)
    .map((sourceId) => {
      const { name, type, source } = sources[sourceId];
      return { name, type, source };
    });

  return { name, output, sources: inputs, exclusionsSources: [...(profiles[id].exclusionsSources ?? exclusionsSources)] };
}

export function enabledSourceIds(sources, { sharedSources, profiles }, id) {
  return [...profiles[id].sources, ...(profiles[id].sharedSources ?? sharedSources)].filter((sourceId) => sources[sourceId].enabled);
}

export function productionProfileIds({ profiles }) {
  return Object.keys(profiles).filter((id) => profiles[id].publish !== false);
}
