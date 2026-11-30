import { beforeEach, afterEach } from 'vitest';
import { createSystemApiMock } from './system-api-mock.js';

/**
 * Installs a fresh API mock as `game.system.api` before each test.
 * @param {() => Record<string, any>} [stubs]
 * @returns {{ current: Readonly<Record<string, any>> | null }}
 */
export function useFakeSystemApi(stubs = () => ({})) {
  let previous;
  const handle = { current: null };
  beforeEach(() => {
    previous = globalThis.game.system;
    handle.current = createSystemApiMock(stubs());
    globalThis.game.system = { ...previous, api: handle.current };
  });
  afterEach(() => {
    globalThis.game.system = previous;
  });
  return handle;
}
