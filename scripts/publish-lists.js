import { link, lstat, mkdir, rename, rm } from 'node:fs/promises';
import { join } from 'node:path';

export async function publishLists(outputs, directory) {
  const backups = [];
  for (const [index, { destination }] of outputs.entries()) {
    const current = await lstat(destination).catch((error) => {
      if (error.code !== 'ENOENT') throw error;
      return null;
    });
    if (current && !current.isFile()) throw new Error(`Output is not a regular file: ${destination}`);
    const backup = current ? join(directory, `previous-${index}.txt`) : null;
    if (backup) await link(destination, backup);
    backups.push(backup);
  }

  let replaced = 0;
  try {
    for (const { staged, destination } of outputs) {
      await rename(staged, destination);
      replaced += 1;
    }
  } catch (error) {
    const failures = [];
    for (let index = replaced - 1; index >= 0; index -= 1) {
      const { destination } = outputs[index];
      try {
        if (backups[index]) await rename(backups[index], destination);
        else await rm(destination);
      } catch (rollbackError) {
        failures.push(`${destination}: ${rollbackError.message}`);
      }
    }
    if (failures.length) {
      const failure = new Error(`Publication failed: ${error.message}. Rollback failed: ${failures.join('; ')}. Recovery files: ${directory}`);
      failure.preserveWorkDirectory = true;
      throw failure;
    }
    throw error;
  }
}

export async function acquireBuildLock(lists) {
  const lock = join(lists, '.compile-lock');
  try {
    await mkdir(lock);
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
    throw new Error(`Another build holds ${lock}`, { cause: error });
  }
  return () => rm(lock, { recursive: true });
}
