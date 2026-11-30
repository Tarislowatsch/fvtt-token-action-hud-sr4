/**
 * @fileoverview Checks that the Shadowrun 4e system offers a compatible API.
 */

export const SYSTEM_ID = 'shadowrun4e';
export const REQUIRED_API = '1.0.0';

/**
 * @param {string} version
 * @returns {{ numbers: number[], prerelease: boolean } | null}
 */
function parseVersion(version) {
  const match = /^(\d+)\.(\d+)\.(\d+)(-[^+]+)?(\+.+)?$/.exec(String(version));
  if (!match) return null;
  return { numbers: match.slice(1, 4).map(Number), prerelease: match[4] !== undefined };
}

/**
 * Same major as required, and at least the required minor/patch.
 * Like SemVer, a prerelease of the required version (1.17.0-rc.1) is older than
 * it and too old; build metadata (1.17.0+build.5) does not change the order.
 * @param {{ system?: { id?: string, api?: { version?: string } } }} game
 * @param {string} [required]
 * @returns {{ ok: true } | { ok: false, found: string }}
 */
export function checkSystemApi(game, required = REQUIRED_API) {
  if (game.system?.id !== SYSTEM_ID) return { ok: false, found: '' };
  const found = game.system.api?.version ?? '';
  const actual = parseVersion(found);
  const [major, minor, patch] = parseVersion(required).numbers;
  if (!actual || actual.numbers[0] !== major) return { ok: false, found };
  const [, actualMinor, actualPatch] = actual.numbers;
  const newer = actualMinor > minor || (actualMinor === minor && actualPatch > patch);
  const same = actualMinor === minor && actualPatch === patch;
  return newer || (same && !actual.prerelease) ? { ok: true } : { ok: false, found };
}
