/**
 * @fileoverview Roll Handler — Token Action HUD SR4
 */

import {
  api,
  loc,
  fmt,
  attributeValue,
  doubleEdgePool,
  soakPool,
  attributeTestPool,
  actionCategories,
  canRestOn,
} from './utils.js';
import { ATTRIBUTE_TESTS, SOAK_MODES } from './constants.js';

const EDGE_LIMIT_WARNINGS = {
  add:   'sr4.hud.edge.maxreached',
  spend: 'sr4.hud.edge.nocurrent',
};

export function createRollHandler(coreModule) {
  return class SR4RollHandler extends coreModule.api.RollHandler {

    async handleActionClick(event, encodedValue) {
      const [type, id] = encodedValue.split('|');
      const actor = this.actor;
      const sys = api();

      if (event.ctrlKey && type === 'effectToggle') return this.#refreshAfter(actor.effects.get(id)?.delete());
      if (event.ctrlKey && type === 'weapon')       return this.#toggleEquip(actor, id);
      if (event.ctrlKey && type === 'linkedActor')  return this.#unlink(id);
      // TAH routes right-clicks here too; binding costs drain, so only a deliberate left-click starts it.
      if (this.isRightClick && type === 'linkedActor') return;
      if (event.shiftKey && type === 'weapon')      return this.#weaponReloadShortcut(actor, id);

      switch (type) {
        case 'skill':            return this.#rollSkill(actor, id);
        case 'weapon':           return this.#rollWeapon(actor, id);
        case 'monitor-deal':     return this.#dealDamage(actor, id);
        case 'monitor-rest':     return sys.healing.rest(actor, id);
        case 'action':           return this.#rollAction(actor, id);
        case 'spell':            return this.#castSpell(actor, id);
        case 'edge':             return this.#adjustEdge(actor, id);
        case 'attribute':        return this.#rollAttribute(actor, id);
        case 'edgeRoll':         return this.#rollEdge(actor);
        case 'freeRoll':         return sys.rolls.free();
        case 'soak':             return this.#rollSoak(actor, id);
        case 'attrTest':         return this.#rollAttrTest(actor, id);
        case 'autosoft':         return this.#rollAutosoft(actor, id);
        case 'controlMode':      return this.#refreshAfter(sys.actors.setControlMode(actor, id));
        case 'realm':            return this.#refreshAfter(sys.actors.setRealm(actor, id));
        case 'droneAction':      return sys.rigging.openDroneRoll(actor, id);
        case 'effectToggle':     return this.#refreshAfter(sys.effects.toggle(actor, id));
        case 'effectTemplate':   return this.#refreshAfter(sys.effects.applyTemplate(actor, id));
        case 'itemEffectToggle': return this.#toggleItemEffect(actor, id);
        case 'itemSheet':        return this.#openItemSheet(actor, id);
        case 'equip':            return this.#toggleEquip(actor, id);
        case 'summon':           return this.#refreshAfter(id === 'watcher'
                                   ? sys.summoning.summonWatcher(actor)
                                   : sys.summoning.summon(actor, id));
        case 'threading':        return this.#refreshAfter(sys.resonance.thread(actor));
        case 'banish':           return this.#refreshAfter(sys.summoning.dismiss(actor, 'spirit'));
        case 'decompile':        return this.#refreshAfter(sys.summoning.dismiss(actor, 'sprite'));
        case 'bind':             return this.#refreshAfter(sys.summoning.bindTargeted(actor, id));
        case 'matrixAttack':     return this.#refreshAfter(sys.matrix.attack(actor));
        case 'jackOut':          return this.#refreshAfter(sys.matrix.jackOut(actor));
        case 'unlink':           return this.#unlink(id);
        case 'linkedActor':      return this.#bindLinked(actor, id);
      }
    }

    #updateHud() { game.tokenActionHud?.update?.(); }

    /** Waits for an action that changes actor or world state, then redraws the HUD. */
    async #refreshAfter(pending) {
      await pending;
      this.#updateHud();
    }

    // -----------------------------------------------------------------------
    // Skills / Weapons / Spells
    // -----------------------------------------------------------------------

    async #rollAutosoft(actor, autosoftId) {
      const autosoft = actor.items.get(autosoftId);
      if (!autosoft) return;
      api().rolls.action(
        actor,
        `${loc('sr4.vehicle.autonomous')}: ${autosoft.name}`,
        api().rolls.pools.autosoft(actor, autosoft).total
      );
    }

    async #rollSkill(actor, skillId) {
      const skill = actor.items.get(skillId);
      if (skill) api().rolls.skill(actor, skill.name);
    }

    /** Shift+Click on a weapon: ranged with an ammo store reloads, everything else rolls. */
    async #weaponReloadShortcut(actor, weaponId) {
      const weapon = actor.items.get(weaponId);
      if (!weapon) return;

      if (api().items.weapon(weapon)?.ammo) {
        return this.#refreshAfter(api().combat.reload(actor, weaponId));
      }
      return this.#rollWeapon(actor, weaponId);
    }

    async #rollWeapon(actor, weaponId) {
      const weapon = actor.items.get(weaponId);
      if (!weapon) return;

      if (actor.type === 'vehicle') return api().rigging.openDroneAttack(actor, weapon);

      if (!(await api().combat.attack(actor, weapon))) {
        ui.notifications?.warn(fmt('sr4.hud.weapons.noAttackSkill', { name: weapon.name }));
      }
    }

    async #castSpell(actor, spellId) {
      const spell = actor.items.get(spellId);
      if (!spell) return;
      await api().magic.castSpell(actor, spell);
    }

    // -----------------------------------------------------------------------
    // Attribute / Edge / Soak / Test rolls
    // -----------------------------------------------------------------------

    async #rollAttribute(actor, attribute) {
      const value = Math.max(attributeValue(actor, attribute) - 1, 1);
      api().rolls.action(actor, loc(`sr4.stats.${attribute}`), value);
    }

    async #rollEdge(actor) {
      api().rolls.action(actor, loc('sr4.hud.edge.double'), doubleEdgePool(actor));
    }

    async #rollSoak(actor, mode) {
      const soak = SOAK_MODES.find(s => s.mode === mode);
      if (!soak) return;
      api().rolls.action(actor, loc(soak.label), soakPool(actor, mode).total);
    }

    async #rollAttrTest(actor, key) {
      const test = ATTRIBUTE_TESTS.find(t => t.key === key);
      if (!test) return;
      api().rolls.action(actor, loc(`sr4.hud.tests.${key}`), attributeTestPool(actor, test).total);
    }

    // -----------------------------------------------------------------------
    // Monitor / Action
    // -----------------------------------------------------------------------

    async #dealDamage(actor, track) {
      const monitor = api().actors.status(actor).monitors[track];
      if (!monitor) return;

      await foundry.applications.api.DialogV2.wait({
        window: {
          title: `${loc(`sr4.hud.monitor.${track}`)} — ${monitor.value}/${monitor.max}`,
        },
        content: `
          <div style="display:flex;flex-direction:column;gap:8px;padding:8px;">
            <label>${loc('sr4.hud.monitor.dealAmount')}</label>
            <input
              id="monitor-value"
              type="number"
              min="0"
              value="0"
              style="width:100%;"
            >
          </div>
        `,
        buttons: [
          {
            label: loc('sr4.hud.monitor.deal'),
            action: 'deal',
            callback: async (_event, button) => {
              const dmg = Math.max(parseInt(button.form.querySelector('#monitor-value').value) || 0, 0);
              await api().actors.dealDamage(actor, track, dmg);
            },
          },
          {
            label: loc('sr4.hud.monitor.reset'),
            action: 'reset',
            callback: async () => api().actors.resetMonitor(actor, track),
          },
          ...(canRestOn(actor, track) ? [{
            label: loc('sr4.hud.monitor.rest'),
            action: 'rest',
            callback: async () => api().healing.rest(actor, track),
          }] : []),
        ],
      });
    }

    async #rollAction(actor, id) {
      const item = actor.items.get(id);
      const action = item && api().items.action(item);
      if (!action) return;

      if (actionCategories().includes(action.category)) {
        return api().rolls.matrixAction(actor, item.name, action.dice, action.category);
      }
      api().rolls.action(actor, item.name, action.dice);
    }

    // -----------------------------------------------------------------------
    // Edge management
    // -----------------------------------------------------------------------

    async #adjustEdge(actor, operation) {
      if (!['add', 'spend', 'reset'].includes(operation)) return;
      const { changed } = await api().actors.adjustEdge(actor, operation);
      const warning = EDGE_LIMIT_WARNINGS[operation];
      if (!changed && warning) ui.notifications?.warn(loc(warning));
    }

    // -----------------------------------------------------------------------
    // Items / Effects
    // -----------------------------------------------------------------------

    async #toggleItemEffect(actor, compoundId) {
      const [itemId, effectId] = compoundId.split(':');
      const effect = actor.items.get(itemId)?.effects.get(effectId);
      if (!effect) return;
      await this.#refreshAfter(effect.update({ disabled: !effect.disabled }));
    }

    async #openItemSheet(actor, id) {
      actor.items.get(id)?.sheet?.render(true);
    }

    async #toggleEquip(actor, itemId) {
      const item = actor.items.get(itemId);
      const equipped = item && api().items.info(item).equipped;
      if (typeof equipped !== 'boolean') return;
      await this.#refreshAfter(api().items.setEquipped(item, !equipped));
    }

    // -----------------------------------------------------------------------
    // Linked actors
    // -----------------------------------------------------------------------

    /** Binds a linked spirit or registers a linked sprite; rebinding adds services/tasks. */
    async #bindLinked(actor, uuid) {
      const target = await fromUuid(uuid);
      if (!target) return ui.notifications?.warn(loc('sr4.ui.linkedActorNotFound'));
      await this.#refreshAfter(api().summoning.bind(actor, target));
    }

    async #unlink(uuid) {
      const linked = await fromUuid(uuid);
      if (!linked) return ui.notifications?.warn(loc('sr4.ui.linkedActorNotFound'));
      if (await api().linkedActors.confirmAndUnlink(linked)) this.#updateHud();
    }
  };
}
