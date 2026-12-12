import { describe, it, expect } from 'vitest';
import {
  checkSystemApi,
  REQUIRED_API,
  SYSTEM_ID,
} from '../src/system-api-check.js';

/**
 * @param {string | undefined} version
 * @param {string} [id]
 * @returns {{ system: { id: string, api?: { version?: string } } }}
 */
const gameWith = (version, id = SYSTEM_ID) => ({
  system: { id, api: version === undefined ? undefined : { version } },
});

describe('checkSystemApi', () => {
  it('needs API 1.1.0', () => {
    expect(REQUIRED_API).toBe('1.1.0');
  });

  it.each(['1.0.0', '1.0.3', '1.20.1'])('accepts API %s', (version) => {
    expect(checkSystemApi(gameWith(version), '1.0.0')).toEqual({ ok: true });
  });

  it.each(['2.0.0', '2.20.0', '0.9.0', '0.20.0'])('rejects API %s and reports it', (version) => {
    expect(checkSystemApi(gameWith(version), '1.0.0')).toEqual({
      ok: false,
      found: version,
    });
  });

  it.each([
    ['no API', gameWith(undefined)],
    ['an API without version', { system: { id: SYSTEM_ID, api: {} } }],
    ['a version that is no semver', gameWith('1.13')],
    ['a version with a prefix', gameWith('v1.0.0')],
        ['a suffix without separator', gameWith('1.0.0beta')],
  ])('rejects %s', (_label, game) => {
    expect(checkSystemApi(game, '1.0.0')).toEqual({
      ok: false,
      found: game.system.api?.version ?? '',
    });
  });

  it.each([
    ['1.14.2', true],
    ['1.14.3', true],
    ['1.15.0', true],
    ['1.14.1', false],
    ['1.13.5', false],
  ])('checks the patch level against API 1.14.2: %s -> %s', (version, ok) => {
    expect(checkSystemApi(gameWith(version), '1.14.2').ok).toBe(ok);
  });

  it.each(['1.1.0-rc.1', '1.0.1-beta', '1.0.0+build.5', '1.1.0-rc.1+build.2'])('accepts %s, newer than 1.0.0', (version) => {
    expect(checkSystemApi(gameWith(version), '1.0.0')).toEqual({ ok: true });
  });

  it.each(['1.0.0-beta', '1.0.0-rc.1+build.2'])('rejects %s, a prerelease of the required version', (version) => {
    expect(checkSystemApi(gameWith(version), '1.0.0')).toEqual({ ok: false, found: version });
  });

  it('rejects a prerelease older than the required version', () => {
    expect(checkSystemApi(gameWith('1.14.1-rc.1'), '1.14.2').ok).toBe(false);
  });

  it('reads every part of the version with more than one digit', () => {
    expect(checkSystemApi(gameWith('1.0.10'), '1.0.0')).toEqual({ ok: true });
    expect(checkSystemApi(gameWith('10.2.0'), '10.1.0')).toEqual({ ok: true });
  });

  it('rejects another system without looking at its API', () => {
    expect(checkSystemApi(gameWith('1.13.0', 'dnd5e'))).toEqual({
      ok: false,
      found: '',
    });
    expect(checkSystemApi({})).toEqual({ ok: false, found: '' });
  });
});
