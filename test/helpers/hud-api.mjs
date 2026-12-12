import { vi } from 'vitest';

/**
 * Stubs for createSystemApiMock as the HUD uses them.
 *
 * The read functions turn the `system` data of the test fixtures into the
 * shapes the system API documents (docs/api.md of the system), so the HUD
 * only ever sees API results. Actions and writes are plain spies.
 */

const OWNER_LINK_FIELDS = { spirit: 'ownerUuid', sprite: 'ownerUuid', vehicle: 'riggerUuid' };
const BOND_COUNT_FIELDS = { spirit: 'services', sprite: 'tasks' };
const EDGE_TYPES = new Set(['character', 'npc', 'spirit', 'sprite']);

function monitors(actor) {
  const cm = actor.system?.conditionMonitor ?? {};
  const tracks = actor.type === 'device' ? ['matrix'] : Object.keys(cm);
  return Object.fromEntries(
    tracks.filter(t => cm[t]).map(t => [t, { value: cm[t].value ?? 0, max: cm[t].max ?? 0 }])
  );
}

function status(actor) {
  const system = actor.system ?? {};
  const ownerField = OWNER_LINK_FIELDS[actor.type];
  const countField = BOND_COUNT_FIELDS[actor.type];
  return {
    realm:         system.realm || 'physical',
    technomancer:  system.technomancy?.technomancer === true,
    jammed:        Boolean(system.matrix?.jammedBy),
    armor:         system.armor && typeof system.armor === 'object'
      ? { ballistic: system.armor.ballistic ?? 0, impact: system.armor.impact ?? 0 }
      : null,
    monitors:      monitors(actor),
    edge:          EDGE_TYPES.has(actor.type)
      ? { current: actor.getAttribute?.('CURRENTEDGE') ?? 0, max: actor.getAttribute?.('EDGE') ?? 0 }
      : null,
    linkedToOwner: Boolean(ownerField && system[ownerField]),
    bond:          countField ? { bound: system.bound === true, [countField]: system[countField] ?? 0 } : null,
  };
}

function canRest(actor, track) {
  const cm = actor.system?.conditionMonitor ?? {};
  const monitor = cm[track];
  if (!monitor || monitor.value <= 0) return false;
  if (track !== 'physical') return true;
  return !(cm.stun?.value > 0) && monitor.value <= monitor.max;
}

function vehicle(actor) {
  if (actor.type !== 'vehicle') return null;
  const s = actor.system ?? {};
  return {
    controlMode: s.controlMode || 'autonomous',
    body: s.body ?? 0, pilot: s.pilot ?? 0, armor: s.armor ?? 0, sensor: s.sensor ?? 0,
    handling: s.handling ?? 0, speed: s.speed ?? 0, accel: s.accel ?? 0, response: s.response ?? 0,
  };
}

function weapon(item) {
  const ranged = item.type === 'Ranged Weapon';
  if (!ranged && item.type !== 'Melee Weapon') return null;
  const s = item.system ?? {};
  return {
    kind:        ranged ? 'ranged' : 'melee',
    damage:      s.effectiveDamage ?? s.damage ?? 0,
    damageType:  s.effectiveDamageType ?? s.damageType ?? '',
    ap:          s.effectiveAP ?? s.ap ?? 0,
    attackSkill: s.attackSkill || 'NONE',
    equipped:    s.equipped === true,
    ammo:        ranged && s.maxAmmo > 0 ? { current: s.currentAmmo ?? 0, max: s.maxAmmo } : null,
    reach:       ranged ? null : (s.reach ?? 0),
  };
}

function skill(item) {
  if (item.type !== 'Skill') return null;
  const s = item.system ?? {};
  return {
    type: s.type || 'active', category: s.category || 'MISC', rating: s.rating ?? 0,
    attribute: s.attribute ?? '', label: s.label ?? '', specialization: s.specialization ?? '',
    group: s.group ?? '',
  };
}

function spell(item) {
  if (item.type !== 'Spell') return null;
  const s = item.system ?? {};
  return {
    category: s.category ?? '', type: s.type ?? '', combatType: s.combatType ?? '',
    range: s.range ?? '', duration: s.duration ?? '', dv: s.dv ?? 0,
    damageType: s.damageType ?? '', element: s.element ?? '', area: s.area === true,
  };
}

function program(item) {
  if (item.type !== 'Program') return null;
  const s = item.system ?? {};
  return { category: s.category ?? '', rating: s.rating ?? 0, complexForm: s.complexform === true };
}

function action(item) {
  if (item.type !== 'Action') return null;
  const s = item.system ?? {};
  return {
    category:     s.category ?? '',
    actionType:   s.actionType || 'SIMPLE',
    dice:         (s.rating1 ?? 0) + (s.rating2 ?? 0),
    linkedItemId: s.linkedItemId || null,
  };
}

function info(item) {
  const s = item.system ?? {};
  return {
    description: s.description ?? '',
    equipped:    typeof s.equipped === 'boolean' ? s.equipped : null,
    rating:      typeof s.rating === 'number' ? s.rating : null,
    category:    s.category ?? '',
  };
}

const pool = parts => ({ total: Math.max(0, parts.reduce((sum, p) => sum + p.value, 0)), parts });

function soak(actor, { armor = null } = {}) {
  const parts = [{ key: 'BODY', label: 'sr4.stats.BODY', value: actor.getAttribute('BODY') }];
  if (armor === 'ballistic') parts.push({ key: 'armorBallistic', label: 'sr4.armor.ballisticarmor', value: actor.system?.armor?.ballistic ?? 0 });
  if (armor === 'impact')    parts.push({ key: 'armorImpact',    label: 'sr4.armor.impactarmor',    value: actor.system?.armor?.impact ?? 0 });
  return pool(parts);
}

function autosoft(vehicleActor, item) {
  return pool([
    { key: 'pilot',    label: 'sr4.vehicle.pilot', value: vehicleActor.system?.pilot ?? 0 },
    { key: 'autosoft', label: item.name,           value: item.system?.rating ?? 0 },
  ]);
}

/**
 * @param {Record<string, Record<string, Function>>} [overrides] stubs per namespace that replace the defaults
 * @returns {Record<string, any>}
 */
export function hudApiStubs(overrides = {}) {
  const defaults = {
    rolls: {
      skill: vi.fn(async () => {}), free: vi.fn(async () => {}),
      action: vi.fn(async () => {}), matrixAction: vi.fn(async () => {}),
      pools: { soak: vi.fn(soak), autosoft: vi.fn(autosoft) },
    },
    combat: { attack: vi.fn(async () => true), reload: vi.fn(async () => {}) },
    magic: { castSpell: vi.fn(async () => {}) },
    summoning: {
      summon: vi.fn(async () => {}), summonWatcher: vi.fn(async () => {}),
      bind: vi.fn(async () => {}), bindTargeted: vi.fn(async () => {}), dismiss: vi.fn(async () => {}),
    },
    resonance: { thread: vi.fn(async () => {}) },
    matrix: { attack: vi.fn(async () => {}), jackOut: vi.fn(async () => {}) },
    rigging: {
      openDroneAttack: vi.fn(async () => {}), openDroneRoll: vi.fn(async () => {}),
      dronePool: vi.fn(async () => ({ total: 5, mode: 'autonomous', parts: [], warnings: [] })),
    },
    initiative: {
      availableRealms: vi.fn(() => ['physical']),
      combatantRealm: vi.fn(() => 'physical'),
    },
    linkedActors: {
      find: vi.fn(() => []),
      confirmAndUnlink: vi.fn(async () => true),
      ownerLinkField: vi.fn(type => OWNER_LINK_FIELDS[type]),
      isLinkChange: vi.fn(() => false),
    },
    effects: {
      templates: vi.fn(() => []),
      toggle: vi.fn(async () => {}),
      applyTemplate: vi.fn(async () => {}),
    },
    healing: {
      canRest: vi.fn(canRest),
      rest: vi.fn(async () => null),
    },
    actors: {
      status: vi.fn(status), vehicle: vi.fn(vehicle),
      attribute: vi.fn((actor, key) => actor.getAttribute(key)),
      setControlMode: vi.fn(async () => {}), setRealm: vi.fn(async () => true),
      adjustEdge: vi.fn(async () => ({ value: 0, changed: true })),
      dealDamage: vi.fn(async () => {}), resetMonitor: vi.fn(async () => {}),
    },
    items: {
      weapon: vi.fn(weapon), skill: vi.fn(skill), spell: vi.fn(spell),
      program: vi.fn(program), action: vi.fn(action), info: vi.fn(info),
      setEquipped: vi.fn(async () => {}),
    },
  };
  for (const [namespace, stubs] of Object.entries(overrides)) {
    defaults[namespace] = { ...defaults[namespace], ...stubs };
  }
  return defaults;
}
