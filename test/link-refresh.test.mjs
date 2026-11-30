import { describe, it, expect, vi, beforeEach } from 'vitest';
import { useFakeSystemApi } from './helpers/fake-system-api.mjs';
import { hudApiStubs } from './helpers/hud-api.mjs';
import { registerLinkRefresh } from '../src/link-refresh.js';

const api = useFakeSystemApi(() => hudApiStubs());

let handlers;

beforeEach(() => {
  handlers = new Map();
  Hooks.on = vi.fn((event, handler) => handlers.set(event, handler));
  registerLinkRefresh();
});

describe('registerLinkRefresh', () => {
  it('refreshes the HUD when the system reports a link change', () => {
    api.current.linkedActors.isLinkChange.mockReturnValueOnce(true);
    const actor = { type: 'spirit' };
    const changes = { system: { services: 2 } };

    handlers.get('updateActor')(actor, changes);

    expect(api.current.linkedActors.isLinkChange).toHaveBeenCalledWith(actor, changes);
    expect(game.tokenActionHud.update).toHaveBeenCalledOnce();
  });

  it('ignores other updates', () => {
    handlers.get('updateActor')({ type: 'spirit' }, { system: { force: 5 } });

    expect(game.tokenActionHud.update).not.toHaveBeenCalled();
  });

  it.each(['createActor', 'deleteActor'])('refreshes the HUD on %s of a linked spirit', (event) => {
    handlers.get(event)({ type: 'spirit', system: { ownerUuid: 'Actor.char1' } });

    expect(game.tokenActionHud.update).toHaveBeenCalledOnce();
  });

  it('ignores a created spirit without an owner', () => {
    handlers.get('createActor')({ type: 'spirit', system: { ownerUuid: '' } });

    expect(game.tokenActionHud.update).not.toHaveBeenCalled();
  });

  it('ignores a created character', () => {
    handlers.get('createActor')({ type: 'character', system: {} });

    expect(game.tokenActionHud.update).not.toHaveBeenCalled();
  });
});
