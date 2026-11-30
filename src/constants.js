/**
 * @fileoverview Shared constants — Token Action HUD SR4
 */

export const MODULE_ID = 'token-action-hud-sr4';

export const ACTIVE_SKILL_CATEGORIES = [
  'COMBAT',
  'PHYSICAL',
  'SOCIAL',
  'TECHNICAL',
  'MATRIX',
  'MAGIC',
  'VEHICLE',
  'MISC',
  'RESONANCE',
];

export const KNOWLEDGE_SKILL_CATEGORIES = [
  'ACADEMIC',
  'STREET',
  'LANGUAGE',
  'HOBBY',
  'MISC',
];

export const SPELL_CATEGORIES = [
  'COMBAT',
  'DETECTION',
  'HEALTH',
  'ILLUSION',
  'GEOMANCY',
  'MANIPULATION',
];

export const ATTRIBUTE_KEYS = [
  'BODY',
  'AGILITY',
  'REACTION',
  'STRENGTH',
  'CHARISMA',
  'INTUITION',
  'LOGIC',
  'WILLPOWER',
];

/** Drone actions rollable from the HUD (SR4 rigger table). */
export const DRONE_ACTIONS = ['maneuvering', 'perception', 'infiltration'];

/** Standard two-attribute tests (SR4, p.139). */
export const ATTRIBUTE_TESTS = [
  { key: 'composure',       attr1: 'WILLPOWER', attr2: 'CHARISMA' },
  { key: 'judgeIntentions', attr1: 'INTUITION',  attr2: 'CHARISMA' },
  { key: 'memory',          attr1: 'LOGIC',      attr2: 'WILLPOWER' },
  { key: 'liftCarry',       attr1: 'STRENGTH',   attr2: 'BODY' },
];

/** Soak modes with their label keys; pools come from soakPool() in utils.js. */
export const SOAK_MODES = [
  { mode: 'willpower',      label: 'sr4.hud.soak.willpower' },
  { mode: 'body',           label: 'sr4.hud.soak.body' },
  { mode: 'body-impact',    label: 'sr4.hud.soak.bodyImpact' },
  { mode: 'body-ballistic', label: 'sr4.hud.soak.bodyBallistic' },
];
