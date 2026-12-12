/**
 * @fileoverview Action Handler — Token Action HUD SR4
 */

import {
  api,
  loc,
  plural,
  attributeValue,
  doubleEdgePool,
  soakPool,
  attributeTestPool,
  poolBreakdown,
  findActiveCombatant,
  actionCategories,
  canRestOn,
} from './utils.js';
import {
  ACTIVE_SKILL_CATEGORIES,
  KNOWLEDGE_SKILL_CATEGORIES,
  SPELL_CATEGORIES,
  ATTRIBUTE_KEYS,
  ATTRIBUTE_TESTS,
  DRONE_ACTIONS,
  SOAK_MODES,
} from './constants.js';

const MATRIX_CATEGORY = 'MATRIX';

/** Skill category in upper case; older system versions stored it in lower case. */
const skillCategoryOf = skill => api().items.skill(skill).category.toUpperCase();

const isEquipped = item => api().items.info(item).equipped === true;

const CONTROL_MODE_ICONS = {
  autonomous: 'icons/svg/mystery-man.svg',
  remote:     'icons/svg/net.svg',
  jumped:     'icons/svg/eye.svg',
};

const DRONE_ACTION_ICONS = {
  maneuvering:  'icons/svg/wingfoot.svg',
  perception:   'icons/svg/eye.svg',
  infiltration: 'icons/svg/cowled.svg',
};

const REALM_ICONS = {
  physical: 'icons/svg/mystery-man.svg',
  matrix:   'icons/svg/net.svg',
  astral:   'icons/svg/eye.svg',
};

// Fixed buttons: name and tooltip come from `${key}` and `${key}Tooltip`.
const SUMMONING_ACTIONS = [
  { id: 'summon-spirit',  key: 'sr4.hud.magic.summonSpirit',  img: 'icons/svg/aura.svg',    encodedValue: 'summon|spirit' },
  { id: 'summon-watcher', key: 'sr4.hud.magic.summonWatcher', img: 'icons/svg/eye.svg',     encodedValue: 'summon|watcher' },
  { id: 'banish-spirit',  key: 'sr4.hud.magic.banishSpirit',  img: 'icons/svg/falling.svg', encodedValue: 'banish|spirit' },
  { id: 'bind-spirit',    key: 'sr4.hud.magic.bindSpirit',    img: 'icons/svg/net.svg',     encodedValue: 'bind|spirit' },
];

const RESONANCE_ACTIONS = [
  { id: 'compile-sprite',      key: 'sr4.hud.matrix.compileSprite',     img: 'icons/svg/aura.svg',      encodedValue: 'summon|sprite' },
  { id: 'thread-complex-form', key: 'sr4.hud.matrix.threadComplexForm', img: 'icons/svg/d20.svg',       encodedValue: 'threading|thread' },
  { id: 'decompile-sprite',    key: 'sr4.hud.matrix.decompileSprite',   img: 'icons/svg/downgrade.svg', encodedValue: 'decompile|sprite' },
  { id: 'bind-sprite',         key: 'sr4.hud.matrix.bindSprite',        img: 'icons/svg/net.svg',       encodedValue: 'bind|sprite' },
];

const MATRIX_ATTACK_ACTION = { id: 'matrix-attack',   key: 'sr4.hud.matrix.attack',  img: 'icons/svg/lightning.svg', encodedValue: 'matrixAttack|attack' };
const JACK_OUT_ACTION      = { id: 'matrix-jack-out', key: 'sr4.hud.matrix.jackOut', img: 'icons/svg/net.svg',       encodedValue: 'jackOut|jackOut' };

// Where a character's linked spirits and sprites are listed, and how binding is worded for each.
// Each list only appears while the character can still bind that kind of entity.
// Vehicles are left out on purpose: unlinking a drone is rare and better done on the sheet.
const L = 'sr4.hud.links';
const LINK_PLACEMENT = {
  spirit: {
    parent: 'magic', group: 'magic-spirits', countField: 'services', unit: `${L}.services`,
    available: actor => !!attributeValue(actor, 'MAGIC'),
    bound:   { status: `${L}.bound`,   hint: `${L}.rebindHint` },
    unbound: { status: `${L}.unbound`, hint: `${L}.bindHint` },
  },
  sprite: {
    parent: 'matrix', group: 'matrix-sprites', countField: 'tasks', unit: `${L}.tasks`,
    available: actor => api().actors.status(actor).technomancer,
    bound:   { status: `${L}.registered`,   hint: `${L}.reregisterHint` },
    unbound: { status: `${L}.unregistered`, hint: `${L}.registerHint` },
  },
};

// Linked actor types that get a "Remove from Owner" button on their own HUD.
// Kept apart from LINK_PLACEMENT so listing drones later does not bring this back for vehicles.
const SELF_UNLINKABLE = new Set(['spirit', 'sprite']);

function fixedAction({ key, ...action }) {
  return { ...action, name: loc(key), tooltip: loc(`${key}Tooltip`) };
}

export function createActionHandler(coreModule) {
  return class SR4ActionHandler extends coreModule.api.ActionHandler {

    async buildSystemActions(_groupIds) {
      const actor = this.actor;
      if (!actor) return;

      this.#buildLinks(actor);

      if (actor.type === 'vehicle') {
        await this.#buildVehicle(actor);
        return;
      }

      if (actor.type === 'spirit') {
        this.#buildSpirit(actor);
        return;
      }

      if (actor.type === 'device') {
        this.#buildDevice(actor);
        return;
      }

      this.#buildBasics(actor);
      this.#buildSkills(actor, 'active',    ACTIVE_SKILL_CATEGORIES,    'active-skills',    skillCategoryOf);
      this.#buildSkills(actor, 'knowledge', KNOWLEDGE_SKILL_CATEGORIES, 'knowledge-skills', skillCategoryOf);
      this.#buildWeapons(actor);
      this.#buildMagic(actor);
      this.#buildMatrix(actor);
      this.#buildMonitor(actor);
      this.#buildActions(actor);
      this.#buildItemActionsEffects(actor, 'Power', 'powers');
      this.#buildItemActionsEffects(actor, 'CritterPower', 'powers');
      this.#buildItemActionsEffects(actor, 'Implant', 'implants');
      this.#buildEffects(actor);
    }

    // -----------------------------------------------------------------------
    // Helpers
    // -----------------------------------------------------------------------

    #addToGroup(actions, parent, groupId) {
      this.addActions(actions, { id: groupId, nestId: `${parent}_${groupId}`, type: 'system' });
    }

    #equipAction(item, equippedIcon) {
      return {
        id:           `equip-${item.id}`,
        name:         `${isEquipped(item) ? '✦' : '○'} ${item.name}`,
        img:          isEquipped(item) ? equippedIcon : 'icons/svg/item-bag.svg',
        encodedValue: `equip|${item.id}`,
        cssClass:     isEquipped(item) ? 'active' : '',
        tooltip:      `${loc('sr4.hud.weapons.equip')}: ${item.name}`,
      };
    }

    /** Adds `${groupPrefix}-actions` / `-effects` under the tab `parent` (they differ for spells: magic_spells-*). */
    #addLinkedActionsAndEffects(actor, items, parent, groupPrefix = parent) {
      const { linkedActions, effectActions } = this.#collectLinkedActionsAndEffects(actor, items);
      if (linkedActions.length) this.#addToGroup(linkedActions, parent, `${groupPrefix}-actions`);
      if (effectActions.length) this.#addToGroup(effectActions, parent, `${groupPrefix}-effects`);
    }

    /** Filter items into per-category groups, sort, map to actions, and add non-empty groups. */
    #buildByCategory(items, categories, parentId, groupIdFor, categorize, compare, toAction) {
      for (const category of categories) {
        const actions = items
          .filter(item => categorize(item) === category)
          .sort(compare)
          .map(toAction);

        if (!actions.length) continue;

        this.#addToGroup(actions, parentId, groupIdFor(category));
      }
    }

    #actionButton(a) {
      return {
        id:           a.id,
        name:         a.name,
        img:          a.img,
        encodedValue: `action|${a.id}`,
        tooltip:      `${a.name} · ${api().items.action(a).actionType}`,
      };
    }

    // -----------------------------------------------------------------------
    // Linked actors (spirits, sprites)
    // -----------------------------------------------------------------------

    #buildLinks(actor) {
      const { linkedActors, actors } = api();

      if (linkedActors.ownerLinkField(actor.type)) {
        if (!SELF_UNLINKABLE.has(actor.type) || !actor.isOwner || !actors.status(actor).linkedToOwner) return;
        this.#addToGroup([{
          id:           'unlink-self',
          name:         loc('sr4.hud.links.removeFromOwner'),
          img:          'icons/svg/cancel.svg',
          encodedValue: `unlink|${actor.uuid}`,
          tooltip:      loc('sr4.hud.links.removeFromOwnerTooltip'),
        }], 'basics', 'basics-links');
        return;
      }

      const owned = linkedActors.find(actor.uuid).filter(l => l.isOwner);
      for (const [type, placement] of Object.entries(LINK_PLACEMENT)) {
        if (!placement.available(actor)) continue;
        const actions = owned.filter(l => l.type === type).map(l => this.#linkedActorAction(l, placement));
        if (actions.length) this.#addToGroup(actions, placement.parent, placement.group);
      }
    }

    /**
     * One button per linked spirit/sprite: click binds (or rebinds), Ctrl+Click unlinks it.
     * Binding and linking are independent: a linked spirit may be unbound but still owe services.
     * Status and services sit in info1/info2 so long names do not push them out of view.
     */
    #linkedActorAction(linked, placement) {
      const bond = api().actors.status(linked).bond;
      const bound = bond?.bound === true;
      const state = bound ? placement.bound : placement.unbound;
      const count = bond?.[placement.countField] ?? 0;

      return {
        id:           `linked-${linked.id}`,
        name:         linked.name,
        img:          linked.img,
        encodedValue: `linkedActor|${linked.uuid}`,
        cssClass:     bound ? 'active' : '',
        info1:        { text: loc(state.status) },
        info2:        { text: `${count}`, title: `${count} ${plural(placement.unit, count)}` },
        tooltip:      `${loc(state.hint)}<br>${loc('sr4.hud.links.unlinkHint')}`,
      };
    }

    // -----------------------------------------------------------------------
    // Vehicle
    // -----------------------------------------------------------------------

    async #buildVehicle(actor) {
      const stats = api().actors.vehicle(actor);

      this.#buildControlModes(stats);
      await this.#buildDroneActions(actor);

      const statActions = [
        { id: 'veh-body',     name: `${loc('sr4.vehicle.body')} (${stats.body})`,       encodedValue: 'freeRoll|free-roll', img: 'icons/svg/shield.svg' },
        { id: 'veh-pilot',    name: `${loc('sr4.vehicle.pilot')} (${stats.pilot})`,      encodedValue: 'freeRoll|free-roll', img: 'icons/svg/d20.svg' },
        { id: 'veh-armor',    name: `${loc('sr4.vehicle.armor')} (${stats.armor})`,      encodedValue: 'freeRoll|free-roll', img: 'icons/svg/shield.svg' },
        { id: 'veh-sensor',   name: `${loc('sr4.vehicle.sensor')} (${stats.sensor})`,    encodedValue: 'freeRoll|free-roll', img: 'icons/svg/d20.svg' },
        { id: 'veh-handling', name: `${loc('sr4.vehicle.handling')} (${stats.handling})`,encodedValue: 'freeRoll|free-roll', img: 'icons/svg/d20.svg' },
      ];
      this.#addToGroup(statActions, 'basics', 'basics-improvise');

      const autosoftActions = actor.items
        .filter(i => i.type === 'Autosoft')
        .map(a => {
          const pool = api().rolls.pools.autosoft(actor, a);
          return {
            id:           a.id,
            name:         `${a.name} (${pool.total})`,
            img:          a.img ?? 'icons/svg/d20.svg',
            encodedValue: `autosoft|${a.id}`,
            tooltip:      `${loc('sr4.vehicle.autonomous')}: ${poolBreakdown(pool)}`,
          };
        });
      if (autosoftActions.length) {
        this.#addToGroup(autosoftActions, 'basics', 'basics-free-roll');
      }

      this.#buildWeapons(actor);
      this.#buildVehicleMonitor(actor);
      this.#buildEffects(actor);
    }

    #buildControlModes({ controlMode }) {
      const actions = api().rigging.CONTROL_MODES.map(mode => ({
        id:           `mode-${mode}`,
        name:         loc(`sr4.vehicle.controlModes.${mode}`),
        img:          CONTROL_MODE_ICONS[mode] ?? 'icons/svg/d20-grey.svg',
        encodedValue: `controlMode|${mode}`,
        cssClass:     mode === controlMode ? 'active' : '',
        tooltip:      loc('sr4.hud.vehicle.modeTooltip'),
      }));

      this.#addToGroup(actions, 'basics', 'basics-control-mode');
    }

    async #buildDroneActions(actor) {
      const pools = await Promise.all(DRONE_ACTIONS.map(action => api().rigging.dronePool(actor, action)));

      const actions = DRONE_ACTIONS.map((action, i) => {
        const { total, mode } = pools[i];
        return {
          id:           `drone-${action}`,
          name:         `${loc(`sr4.vehicle.actions.${action}`)} (${total})`,
          img:          DRONE_ACTION_ICONS[action] ?? 'icons/svg/d20.svg',
          encodedValue: `droneAction|${action}`,
          tooltip:      `${loc(`sr4.vehicle.actions.${action}`)} · ${loc(`sr4.vehicle.controlModes.${mode}`)}`,
        };
      });

      this.#addToGroup(actions, 'basics', 'basics-drone-actions');
    }

    #buildVehicleMonitor(actor) {
      const physical = api().actors.status(actor).monitors.physical;
      if (!physical) return;
      this.#addToGroup([{
        id:           'physical',
        name:         `${loc('sr4.hud.monitor.physical')}: ${physical.value}/${physical.max}`,
        img:          'icons/svg/regen.svg',
        encodedValue: 'monitor-deal|physical',
      }], 'monitor', 'monitor-list');
    }

    // -----------------------------------------------------------------------
    // Spirit / Sprite
    // -----------------------------------------------------------------------

    #buildSpirit(actor) {
      this.#buildAttributes(actor);
      this.#buildFreeRoll();
      this.#buildEdge(actor);
      this.#buildItemActionsEffects(actor, 'CritterPower', 'powers');
      this.#buildSkills(actor, 'active', ACTIVE_SKILL_CATEGORIES, 'active-skills', skillCategoryOf);
      this.#buildMonitor(actor);
      this.#buildEffects(actor);
    }

    #buildDevice(actor) {
      this.#addMatrixCombatActions(false);
      this.#buildMonitor(actor);
      this.#buildEffects(actor);
    }

    #buildItemActionsEffects(actor, type, groupPrefix) {
      const items = actor.items.filter(i => i.type === type);
      if (!items.length) return;

      const itemActions = items.map(item => ({
        id:           item.id,
        name:         item.name,
        img:          item.img ?? 'icons/svg/aura.svg',
        encodedValue: `itemSheet|${item.id}`,
        tooltip:      api().items.info(item).description || item.name,
      }));

      this.#addToGroup(itemActions, groupPrefix, `${groupPrefix}-list`);
      this.#addLinkedActionsAndEffects(actor, items, groupPrefix);
    }

    #collectLinkedActionsAndEffects(actor, items) {
      const actionsByLinkedId = new Map();
      for (const a of actor.items.filter(i => api().items.action(i)?.linkedItemId)) {
        const linkedItemId = api().items.action(a).linkedItemId;
        const list = actionsByLinkedId.get(linkedItemId);
        if (list) list.push(a);
        else actionsByLinkedId.set(linkedItemId, [a]);
      }

      const linkedActions = [];
      const effectActions = [];

      for (const item of items) {
        for (const a of actionsByLinkedId.get(item.id) ?? []) {
          linkedActions.push({
            ...this.#actionButton(a),
            name: `${item.name}: ${a.name}`,
            img:  a.img ?? 'icons/svg/d20.svg',
          });
        }

        for (const e of item.effects?.contents ?? []) {
          effectActions.push({
            id:           `${item.id}-${e.id}`,
            name:         `${item.name}: ${e.name}`,
            img:          e.img ?? 'icons/svg/aura.svg',
            encodedValue: `itemEffectToggle|${item.id}:${e.id}`,
            cssClass:     e.disabled ? '' : 'active',
            tooltip:      `${e.name} — ${loc('sr4.hud.effects.toggleHint')}`,
          });
        }
      }

      return { linkedActions, effectActions };
    }

    // -----------------------------------------------------------------------
    // Basics
    // -----------------------------------------------------------------------

    #buildBasics(actor) {
      this.#buildAttributes(actor);
      this.#buildRealms(actor);
      this.#buildEdgeRolls(actor);
      this.#buildFreeRoll();
      this.#buildEdge(actor);
      this.#buildSoak(actor);
      this.#buildTests(actor);
    }

    #buildRealms(actor) {
      const { initiative, actors } = api();
      const realms = initiative.availableRealms(actor);
      if (realms.length < 2) return;

      const combatant = findActiveCombatant(actor);
      const current = combatant
        ? initiative.combatantRealm(combatant)
        : actors.status(actor).realm;

      const actions = realms.map(realm => ({
        id:           `realm-${realm}`,
        name:         loc(`sr4.combat.realm.${realm}`),
        img:          REALM_ICONS[realm] ?? 'icons/svg/d20-grey.svg',
        encodedValue: `realm|${realm}`,
        cssClass:     realm === current ? 'active' : '',
        tooltip:      loc('sr4.hud.realm.tooltip'),
      }));

      this.#addToGroup(actions, 'basics', 'basics-realm');
    }

    #buildAttributes(actor) {
      const actions = ATTRIBUTE_KEYS.map(attr => ({
        id:           attr,
        name:         loc(`sr4.stats.${attr}`),
        img:          'icons/svg/d20.svg',
        encodedValue: `attribute|${attr}`,
        tooltip:
          `${loc('sr4.hud.improvisedRoll')} ` +
          `${loc(`sr4.stats.${attr}`)} ` +
          `${attributeValue(actor, attr)} - 1`,
      }));

      this.#addToGroup(actions, 'basics', 'basics-improvise');
    }

    #buildEdgeRolls(actor) {
      this.#addToGroup([{
        id:           'edge-roll-double',
        name:         `${loc('sr4.hud.edge.double')} (${doubleEdgePool(actor)})`,
        img:          'icons/svg/explosion.svg',
        encodedValue: 'edgeRoll|double',
        tooltip:      loc('sr4.hud.edge.doubleTooltip'),
      }], 'basics', 'basics-edge-rolls');
    }

    #buildSoak(actor) {
      // The tooltip lists the parts the system counts, incl. soak bonuses.
      const soakActions = SOAK_MODES.map(({ mode, label }) => {
        const pool = soakPool(actor, mode);
        return {
          id:           `soak-${mode}`,
          name:         `${loc(label)} (${pool.total})`,
          img:          'icons/svg/shield.svg',
          encodedValue: `soak|${mode}`,
          tooltip:      `${loc(label)} · ${poolBreakdown(pool)}`,
        };
      });

      const armorActions = actor.items
        .filter(i => i.type === 'Armor')
        .map(a => this.#equipAction(a, 'icons/svg/shield.svg'));

      this.#addToGroup([...soakActions, ...armorActions], 'basics', 'basics-soak');
    }

    #buildTests(actor) {
      const actions = ATTRIBUTE_TESTS.map(test => {
        const { key, attr1, attr2 } = test;
        const { v1, v2, total } = attributeTestPool(actor, test);
        return {
          id:           `test-${key}`,
          name:         `${loc(`sr4.hud.tests.${key}`)} (${total})`,
          img:          'icons/svg/d20.svg',
          encodedValue: `attrTest|${key}`,
          tooltip:      `${loc(`sr4.hud.tests.${key}`)} · ${loc(`sr4.stats.${attr1}`)} ${v1} + ${loc(`sr4.stats.${attr2}`)} ${v2} = ${total}`,
        };
      });

      this.#addToGroup(actions, 'basics', 'basics-tests');
    }

    #buildFreeRoll() {
      this.#addToGroup([{
        id:           'free-roll',
        name:         loc('sr4.hud.freeRoll'),
        img:          'icons/svg/d20-grey.svg',
        encodedValue: 'freeRoll|free-roll',
      }], 'basics', 'basics-free-roll');
    }

    #buildEdge(actor) {
      const edge = api().actors.status(actor).edge;
      if (!edge) return;
      const { current, max } = edge;

      this.#addToGroup([
        { id: 'edge-add',   name: `${loc('sr4.hud.edge.add')} (${current}/${max})`, img: 'icons/svg/upgrade.svg',   encodedValue: 'edge|add',   tooltip: loc('sr4.hud.edge.addTooltip')   },
        { id: 'edge-spend', name: loc('sr4.hud.edge.spend'),                        img: 'icons/svg/downgrade.svg', encodedValue: 'edge|spend', tooltip: loc('sr4.hud.edge.spendTooltip') },
        { id: 'edge-reset', name: loc('sr4.hud.edge.reset'),                        img: 'icons/svg/regen.svg',     encodedValue: 'edge|reset', tooltip: loc('sr4.hud.edge.resetTooltip') },
      ], 'basics', 'basics-edge-management');
    }

    // -----------------------------------------------------------------------
    // Skills
    // -----------------------------------------------------------------------

    #buildSkills(actor, type, categories, parentId, categorize) {
      const skills = actor.items.filter(
        i => { const skill = api().items.skill(i); return skill?.type === type && skill.rating > 0; }
      );
      const prefix = type === 'active' ? 'skills' : 'knowledge';

      this.#buildByCategory(
        skills, categories, parentId,
        category => `${prefix}-${category.toLowerCase()}`,
        categorize,
        (a, b) => this.#skillName(a).localeCompare(this.#skillName(b)),
        skill => ({
          id:           skill.id,
          name:         this.#skillButtonLabel(skill, actor),
          img:          skill.img,
          encodedValue: `skill|${skill.id}`,
          tooltip:      this.#skillTooltip(skill),
        })
      );
    }

    #skillName(skill) {
      const { label } = api().items.skill(skill);
      return label ? loc(label) : skill.name;
    }

    #skillButtonLabel(skill, actor) {
      const { attribute: attrKey, rating } = api().items.skill(skill);
      const attrVal  = attributeValue(actor, attrKey);
      return (
        `${this.#skillName(skill)} ` +
        `(${rating} ${loc('sr4.skills.rating')} + ` +
        `${attrVal} ${loc(`sr4.attributeAbr.${attrKey?.toLowerCase()}`)})`
      );
    }

    #skillTooltip(skill) {
      const { attribute, rating, specialization: spec } = api().items.skill(skill);
      const attr    = loc(`sr4.attributeAbr.${attribute.toLowerCase()}`);
      const specStr = spec
        ? `(+2) ${loc('sr4.hud.specialization')} (${loc(spec)})`
        : '';

      return `${this.#skillName(skill)} · ${attr} · ${loc('sr4.hud.rating')} ${rating} ${specStr}`.trimEnd();
    }

    // -----------------------------------------------------------------------
    // Weapons
    // -----------------------------------------------------------------------

    #buildWeapons(actor) {
      const actions = actor.items
        .filter(i => i.type === 'Ranged Weapon' || i.type === 'Melee Weapon')
        .map(w => this.#weaponAction(w));

      if (!actions.length) return;
      this.#addToGroup(actions, 'weapons', 'weapons-list');
    }

    /** One button per weapon: click rolls, Ctrl+Click toggles equip, Shift+Click reloads (ranged). */
    #weaponAction(w) {
      const { damage: dmg, ap, ammo, equipped } = api().items.weapon(w);
      const stats = `${w.name} · ${loc('sr4.hud.weapons.damage')}: ${dmg} ${loc('sr4.hud.weapons.ap')}: ${ap}`;

      const hasAmmo = ammo !== null;
      const hints   = [loc('sr4.hud.weapons.equipHint')];
      if (hasAmmo) hints.push(loc('sr4.hud.weapons.reloadHint'));

      return {
        id:           w.id,
        name:         hasAmmo ? `${w.name} (${ammo.current}/${ammo.max})` : w.name,
        img:          w.img,
        encodedValue: `weapon|${w.id}`,
        cssClass:     equipped ? 'active' : '',
        tooltip:      [stats, ...hints].join('<br>'),
      };
    }

    // -----------------------------------------------------------------------
    // Magic (Spells + Summoning)
    // -----------------------------------------------------------------------

    #buildMagic(actor) {
      if (!attributeValue(actor, 'MAGIC')) return;

      const spells = actor.items.filter(i => i.type === 'Spell');

      this.#buildByCategory(
        spells, SPELL_CATEGORIES, 'magic',
        category => `spells-${category.toLowerCase()}`,
        spell => api().items.spell(spell).category,
        (a, b) => a.name.localeCompare(b.name),
        spell => ({
          id:           spell.id,
          name:         spell.name,
          img:          spell.img,
          encodedValue: `spell|${spell.id}`,
          tooltip:      this.#spellTooltip(spell),
        })
      );

      this.#addLinkedActionsAndEffects(actor, spells, 'magic', 'spells');

      this.#addToGroup(SUMMONING_ACTIONS.map(fixedAction), 'magic', 'magic-summoning');
    }

    #spellTooltip(spell) {
      const s = api().items.spell(spell);
      const t = (key, val) => val ? loc(`sr4.spell.${key}.${val.toLowerCase()}`) : '?';

      const combatInfo = s.category === 'COMBAT'
        ? ` · ${t('combatTypes', s.combatType)} · ${s.damageType ? loc(`sr4.damage.${s.damageType}`) : '?'}`
        : '';
      const element = s.element ? ` · ${t('elements', s.element)}` : '';
      const area    = s.area    ? ` · ${loc('sr4.spell.area')}`     : '';

      return `${t('types', s.type)} · ${t('ranges', s.range)} · ${t('durations', s.duration)} · DV ${s.dv}${combatInfo}${element}${area}`;
    }

    // -----------------------------------------------------------------------
    // Matrix (Programs + Compiling/Threading)
    // -----------------------------------------------------------------------

    #addMatrixCombatActions(jackOutAllowed) {
      const actions = jackOutAllowed ? [MATRIX_ATTACK_ACTION, JACK_OUT_ACTION] : [MATRIX_ATTACK_ACTION];
      this.#addToGroup(actions.map(fixedAction), 'matrix', 'matrix-combat');
    }

    #buildMatrix(actor) {
      const programs = actor.items.filter(i => api().items.program(i)?.complexForm === false);
      if (programs.length) {
        const actions = programs
          .sort((a, b) => a.name.localeCompare(b.name))
          .map(p => ({
            id:           p.id,
            name:         p.name,
            img:          p.img ?? 'icons/svg/item-bag.svg',
            encodedValue: `itemSheet|${p.id}`,
            tooltip:      api().items.info(p).description || p.name,
          }));

        this.#addToGroup(actions, 'matrix', 'matrix-list');
        this.#addLinkedActionsAndEffects(actor, programs, 'matrix');
      }

      const matrixCategoryActions = actor.items
        .filter(i => {
          const action = api().items.action(i);
          return action && !action.linkedItemId && action.category === MATRIX_CATEGORY;
        })
        .map(a => this.#actionButton(a));
      if (matrixCategoryActions.length) {
        this.#addToGroup(matrixCategoryActions, 'matrix', 'matrix-category-actions');
      }

      const status = api().actors.status(actor);
      const hasMatrixAccess = status.technomancer ||
        actor.items.some(i => i.type === 'Commlink' && isEquipped(i));
      if (hasMatrixAccess) {
        this.#addMatrixCombatActions(status.jammed);
      }

      if (!status.technomancer) return;

      this.#addToGroup(RESONANCE_ACTIONS.map(fixedAction), 'matrix', 'matrix-resonance');
    }

    // -----------------------------------------------------------------------
    // Monitor / Actions
    // -----------------------------------------------------------------------

    #buildMonitor(actor) {
      const cm = api().actors.status(actor).monitors;
      const tracks = actor.type === 'device' ? ['matrix'] : ['physical', 'stun'];

      const actions = tracks
        .filter(track => cm[track])
        .map(track => ({
          id:           track,
          name:         `${loc(`sr4.hud.monitor.${track}`)}: ${cm[track].value}/${cm[track].max}`,
          img:          track === 'physical' ? 'icons/svg/regen.svg' : 'icons/svg/daze.svg',
          encodedValue: `monitor-deal|${track}`,
        }));

      const restActions = api().healing.TRACKS
        .filter(track => canRestOn(actor, track))
        .map(track => ({
          id:           `rest-${track}`,
          name:         loc(track === 'stun' ? 'sr4.hud.monitor.restStun' : 'sr4.hud.monitor.restPhysical'),
          img:          'icons/svg/sleep.svg',
          encodedValue: `monitor-rest|${track}`,
        }));

      actions.push(...restActions);
      if (actions.length) this.#addToGroup(actions, 'monitor', 'monitor-list');
    }

    #buildActions(actor) {
      const items = actor.items.filter(i => { const action = api().items.action(i); return action && !action.linkedItemId; });
      if (!items.length) return;

      const categories = actionCategories();

      const uncategorized = items
        .filter(a => !categories.includes(api().items.action(a).category))
        .map(a => this.#actionButton(a));
      if (uncategorized.length) this.#addToGroup(uncategorized, 'actions', 'actions-list');

      this.#buildByCategory(
        items, categories, 'actions',
        category => `actions-category-${category.toLowerCase()}`,
        a => api().items.action(a).category,
        (a, b) => a.name.localeCompare(b.name),
        a => this.#actionButton(a)
      );
    }

    // -----------------------------------------------------------------------
    // Effects
    // -----------------------------------------------------------------------

    #buildEffects(actor) {
      const templates = api().effects.templates();
      const templateActions = templates.map(({ key, name, img, changes, duration }) => ({
        id:           `effect-${key}-add`,
        name,
        img:          img ?? 'icons/svg/aura.svg',
        encodedValue: `effectTemplate|${key}`,
        tooltip:      this.#effectTooltip({ name, changes, duration }, loc('sr4.hud.effects.applyHint')),
      }));
      this.#addToGroup(templateActions, 'effects', 'effects-templates');

      const effectActions = actor.effects.contents.map(effect => ({
        id:           effect.id,
        name:         effect.name,
        img:          effect.icon ?? 'icons/svg/aura.svg',
        encodedValue: `effectToggle|${effect.id}`,
        cssClass:     effect.disabled ? '' : 'active',
        tooltip:      this.#effectTooltip(effect, loc('sr4.hud.effects.deleteHint')),
      }));

      if (!effectActions.length) return;
      this.#addToGroup(effectActions, 'effects', 'effects-active');
    }

    #changeSummary(changes) {
      return (changes ?? [])
        .map(({ value }) => {
          const num = Number(value);
          return Number.isFinite(num) ? `${num > 0 ? '+' : ''}${num}` : `${value}`;
        })
        .join(', ');
    }

    #durationSummary(duration) {
      const turns = duration?.turns;
      if (!turns) return '';
      const unit = turns === 1 ? loc('sr4.hud.effects.turn') : loc('sr4.hud.effects.turns');
      return ` (${turns} ${unit})`;
    }

    #effectTooltip({ name, changes, duration }, hint) {
      const summary = this.#changeSummary(changes);
      const stats = summary ? ` · ${summary}${this.#durationSummary(duration)}` : '';
      return `${name}${stats}<br>${hint}`;
    }
  };
}
