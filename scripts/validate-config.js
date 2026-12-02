import { loadConfiguration } from './configuration.js';
import { loadProductionPolicy } from './production.js';
import { resolveProfile } from './resolve-profile.js';

try {
  const { sources, profileConfig } = await loadConfiguration();
  await loadProductionPolicy(Object.keys(profileConfig.profiles), undefined, profileConfig.profiles);
  for (const id of Object.keys(profileConfig.profiles)) {
    const { name, sources: enabled } = resolveProfile(sources, profileConfig, id);
    console.log(`${name}: ${enabled.length} enabled source(s)`);
  }
  console.log(`Validated ${Object.keys(sources).length} sources and ${Object.keys(profileConfig.profiles).length} profiles.`);
} catch (error) {
  console.error(`Validation failed: ${error.message}`);
  process.exitCode = 1;
}
