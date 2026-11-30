/**
 * @fileoverview Refreshes the HUD when a spirit, sprite or vehicle is linked
 * to or unlinked from its owner elsewhere (sheet, other client, other HUD),
 * or when a spirit's or sprite's binding state or owed services/tasks change.
 * Vehicles stay included: a vehicle's drone pools depend on its linked rigger.
 */

import { api } from './utils.js';

function refresh() {
  game.tokenActionHud?.update();
}

export function registerLinkRefresh() {
  Hooks.on('updateActor', (actor, changes) => {
    if (api().linkedActors.isLinkChange(actor, changes)) refresh();
  });

  const onCreateOrDelete = (actor) => {
    if (api().actors.status(actor).linkedToOwner) refresh();
  };
  Hooks.on('createActor', onCreateOrDelete);
  Hooks.on('deleteActor', onCreateOrDelete);
}
