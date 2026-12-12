/**
 * @fileoverview Shared helpers — Token Action HUD SR4
 *
 * All system data and actions go through the versioned system API
 * (`game.system.api`, see the system's docs/api.md). Dice pools live here so
 * the HUD button and the roll it triggers are always computed the same way.
 */

export const loc = (key) => game.i18n.localize(key);
export const fmt = (key, data) => game.i18n.format(key, data);

/** The system API; checked at startup by system-api-check.js. */
export const api = () => game.system.api;

/**
 * Localized noun for a count, using the plural category of the current language
 * (`${base}.one`, `${base}.few`, …), falling back to `${base}.other`.
 */
export function plural(base, count) {
  const category = new Intl.PluralRules(game.i18n.lang || 'en').select(count);
  const key = `${base}.${category}`;
  return loc(game.i18n.has(key) ? key : `${base}.other`);
}

/** Attribute value; 0 for skills without (or with an unknown) linked attribute. */
export function attributeValue(actor, key) {
  if (!api().import.vocabulary.attributes.includes(key)) return 0;
  return api().actors.attribute(actor, key);
}

// ---------------------------------------------------------------------------
// Dice pools
// ---------------------------------------------------------------------------

/** A pool with a single attribute part, in the shape of the system pools. */
function attributePool(actor, key) {
  const value = attributeValue(actor, key);
  return { total: value, parts: [{ key, label: `sr4.stats.${key}`, value }] };
}

export function doubleEdgePool(actor) {
  return attributeValue(actor, 'EDGE') * 2;
}

/** Soak pool per HUD soak mode; body modes come from the system, incl. soak bonuses. */
export function soakPool(actor, mode) {
  switch (mode) {
    case 'willpower':      return attributePool(actor, 'WILLPOWER');
    case 'body':           return api().rolls.pools.soak(actor);
    case 'body-impact':    return api().rolls.pools.soak(actor, { armor: 'impact' });
    case 'body-ballistic': return api().rolls.pools.soak(actor, { armor: 'ballistic' });
    default:               return null;
  }
}

/** Two-attribute test pool, e.g. Composure = Willpower + Charisma. */
export function attributeTestPool(actor, { attr1, attr2 }) {
  const v1 = attributeValue(actor, attr1);
  const v2 = attributeValue(actor, attr2);
  return { v1, v2, total: v1 + v2 };
}

/** Pool parts whose label is an item name, shown as it is instead of localized. */
const NAMED_PARTS = new Set(['autosoft', 'command']);

/** "label value + label value = total" for a tooltip. */
export function poolBreakdown(pool) {
  const parts = pool.parts.map(({ key, label, value }) =>
    `${NAMED_PARTS.has(key) ? label : loc(label)} ${value}`
  );
  return parts.length > 1 ? `${parts.join(' + ')} = ${pool.total}` : `${pool.total} ${loc('sr4.skills.dice')}`;
}

// ---------------------------------------------------------------------------
// System lookups
// ---------------------------------------------------------------------------

/**
 * The actor's combatant in the active combat, found exactly like the system's
 * realm switch (first match by actor uuid), so the highlighted realm is the one
 * a click changes. Unlinked tokens have their own uuid and stay apart.
 */
export function findActiveCombatant(actor) {
  return game.combat?.combatants.find(c => c.actor?.uuid === actor.uuid);
}

/** Action-item categories that roll as matrix actions. */
export const actionCategories = () => api().rolls.ACTION_CATEGORIES;

const HEALING_ACTOR_TYPES = new Set(['character', 'npc']);

/** Whether resting can heal the track of the actor now. */
export const canRestOn = (actor, track) =>
  HEALING_ACTOR_TYPES.has(actor.type) &&
  api().healing.TRACKS.includes(track) &&
  api().healing.canRest(actor, track);
