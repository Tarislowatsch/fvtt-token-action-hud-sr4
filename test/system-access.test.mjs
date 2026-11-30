import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.join(path.dirname(fileURLToPath(import.meta.url)), '../src');

/**
 * The system's document data and its unversioned `game.sr4` object may change
 * without notice; the HUD only talks to the versioned `game.system.api`.
 */
const FORBIDDEN = [
  { name: 'game.sr4', pattern: /\bgame\??\.sr4\b/ },
  { name: 'document system data', pattern: /(?<!\bgame)\??\.system\b/ },
  { name: 'document system data', pattern: /\[\s*['"`]system['"`]\s*\]/ },
];

/**
 * @param {string} source
 * @returns {string[]}
 */
export function forbiddenAccess(source) {
  return source.split('\n').flatMap((line, i) =>
    FORBIDDEN.filter(({ pattern }) => pattern.test(line)).map(({ name }) => `${i + 1}: ${name}: ${line.trim()}`)
  );
}

describe('forbiddenAccess', () => {
  it.each([
    'const x = game.sr4.dialogUtility;',
    'const x = game?.sr4;',
    'const s = actor.system.realm;',
    'const s = item.system?.equipped;',
    'const s = actor?.system;',
    "const s = actor['system'];",
  ])('flags %s', (line) => {
    expect(forbiddenAccess(line)).toHaveLength(1);
  });

  it.each([
    'const api = game.system.api;',
    'if (game.system?.id !== SYSTEM_ID) return;',
    "this.addActions(actions, { type: 'system' });",
    '// older system versions stored it in lower case',
  ])('allows %s', (line) => {
    expect(forbiddenAccess(line)).toEqual([]);
  });
});

describe('src', () => {
  const files = readdirSync(SRC).filter(f => f.endsWith('.js'));

  it.each(files)('%s uses only the system API', (file) => {
    expect(forbiddenAccess(readFileSync(path.join(SRC, file), 'utf8'))).toEqual([]);
  });
});
