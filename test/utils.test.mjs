import { describe, it, expect, vi } from 'vitest';
import { useFakeSystemApi } from './helpers/fake-system-api.mjs';
import { hudApiStubs } from './helpers/hud-api.mjs';
import {
  attributeValue,
  doubleEdgePool,
  soakPool,
  attributeTestPool,
  poolBreakdown,
  findActiveCombatant,
  actionCategories,
  canRestOn,
} from '../src/utils.js';

const api = useFakeSystemApi(() => hudApiStubs());

function makeActor({ id = 'a1', attrs = {}, system = {} } = {}) {
  return { id, uuid: `Actor.${id}`, system, getAttribute: key => attrs[key] ?? 0 };
}

describe('dice pools', () => {
  it('doubles Edge', () => {
    expect(doubleEdgePool(makeActor({ attrs: { EDGE: 4 } }))).toBe(8);
  });

  it('soaks with willpower alone', () => {
    expect(soakPool(makeActor({ attrs: { WILLPOWER: 3 } }), 'willpower')).toEqual({
      total: 3,
      parts: [{ key: 'WILLPOWER', label: 'sr4.stats.WILLPOWER', value: 3 }],
    });
  });

  it.each([
    ['body', undefined],
    ['body-impact', { armor: 'impact' }],
    ['body-ballistic', { armor: 'ballistic' }],
  ])('asks the system for the %s soak pool', (mode, options) => {
    const actor = makeActor({ attrs: { BODY: 4 } });
    soakPool(actor, mode);
    expect(api.current.rolls.pools.soak).toHaveBeenCalledWith(actor, ...(options ? [options] : []));
  });

  it('has no pool for an unknown soak mode', () => {
    expect(soakPool(makeActor(), 'bogus')).toBeNull();
  });

  it('sums both attributes of a test', () => {
    const actor = makeActor({ attrs: { LOGIC: 4, WILLPOWER: 3 } });
    expect(attributeTestPool(actor, { attr1: 'LOGIC', attr2: 'WILLPOWER' })).toEqual({ v1: 4, v2: 3, total: 7 });
  });

  it('reads 0 for an attribute key outside the vocabulary', () => {
    const actor = makeActor({ attrs: { '': 9, CURRENTEDGE: 3 } });
    expect(attributeValue(actor, '')).toBe(0);
    expect(attributeValue(actor, 'CURRENTEDGE')).toBe(0);
    expect(api.current.actors.attribute).not.toHaveBeenCalled();
  });

  it('breaks a pool down into its parts', () => {
    const pool = { total: 7, parts: [{ key: 'pilot', label: 'sr4.vehicle.pilot', value: 4 }, { key: 'autosoft', label: 'Clearsight', value: 3 }] };
    expect(poolBreakdown(pool)).toBe('sr4.vehicle.pilot 4 + Clearsight 3 = 7');
  });

  it.each(['autosoft', 'command'])('shows the %s name as it is', (key) => {
    game.i18n.localize = vi.fn(k => `localized:${k}`);
    try {
      const pool = { total: 5, parts: [{ key: 'BODY', label: 'sr4.stats.BODY', value: 2 }, { key, label: 'sr4.looks.like.a.key', value: 3 }] };
      expect(poolBreakdown(pool)).toBe('localized:sr4.stats.BODY 2 + sr4.looks.like.a.key 3 = 5');
    } finally {
      game.i18n.localize = (k) => k;
    }
  });

  it('names a single-part pool by its dice', () => {
    expect(poolBreakdown({ total: 4, parts: [{ key: 'BODY', label: 'sr4.stats.BODY', value: 4 }] })).toBe('4 sr4.skills.dice');
  });
});

describe('findActiveCombatant', () => {
  function withCombat(combatants, fn) {
    const combat = game.combat;
    game.combat = { combatants };
    try { return fn(); } finally { game.combat = combat; }
  }

  it('returns nothing outside of combat', () => {
    expect(findActiveCombatant(makeActor())).toBeUndefined();
  });

  it('finds the combatant by actor uuid', () => withCombat([
    { tokenId: 't0', actor: { id: 'other', uuid: 'Actor.other' } },
    { tokenId: 't9', actor: { id: 'a1', uuid: 'Actor.a1' } },
  ], () => {
    expect(findActiveCombatant(makeActor())?.tokenId).toBe('t9');
  }));

  it('takes the first combatant of a linked actor, like the system', () => withCombat([
    { tokenId: 'tA', actor: { id: 'a1', uuid: 'Actor.a1' } },
    { tokenId: 'tB', actor: { id: 'a1', uuid: 'Actor.a1' } },
  ], () => {
    expect(findActiveCombatant(makeActor())?.tokenId).toBe('tA');
  }));

  it('keeps unlinked tokens of one actor apart', () => withCombat([
    { tokenId: 'tA', actor: { id: 'a1', uuid: 'Scene.s.Token.tA.Actor.a1' } },
    { tokenId: 'tB', actor: { id: 'a1', uuid: 'Scene.s.Token.tB.Actor.a1' } },
  ], () => {
    const gangerB = { id: 'a1', uuid: 'Scene.s.Token.tB.Actor.a1' };
    expect(findActiveCombatant(gangerB)?.tokenId).toBe('tB');
  }));
});

describe('actionCategories', () => {
  it('comes from the system', () => {
    expect(actionCategories()).toEqual(['MATRIX', 'RIGGING']);
  });
});

describe('canRestOn', () => {
  const damaged = type => ({
    type,
    system: { conditionMonitor: { physical: { value: 2, max: 10 }, stun: { value: 0, max: 9 } } },
  });

  it.each([['character'], ['npc']])('asks the system for a %s', (type) => {
    const actor = damaged(type);
    expect(canRestOn(actor, 'physical')).toBe(true);
    expect(api.current.healing.canRest).toHaveBeenCalledWith(actor, 'physical');
  });

  it('is false where rest cannot heal the track', () => {
    expect(canRestOn(damaged('character'), 'stun')).toBe(false);
  });

  it.each([
    ['an actor that cannot heal by resting', 'spirit', 'physical'],
    ['a track rest does not heal', 'character', 'matrix'],
  ])('is false for %s without asking the system', (_label, type, track) => {
    expect(canRestOn(damaged(type), track)).toBe(false);
    expect(api.current.healing.canRest).not.toHaveBeenCalled();
  });
});
