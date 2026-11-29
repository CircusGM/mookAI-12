import test from 'node:test';
import assert from 'node:assert/strict';
globalThis.Hooks={on(){},once(){}};
globalThis.game={settings:{get:()=>false}};
const {Mook}=await import('../scripts/mook.js');
const {ActionType}=await import('../scripts/mookModel.js');
const {PathManager}=await import('../../lib-find-the-path-12/scripts/pathManager.js');
const {MinkowskiParameter}=await import('../../lib-find-the-path-12/scripts/point.js');
test('unreachable visible targets use the partial route and halt, independent of facing',()=>{
 const path={length:4,cost:12,terminus:{distTraveled:9},terminalDistanceToDest:3};
 const mook=Object.create(Mook.prototype);
 Object.defineProperties(mook,{
  plan:{value:[]},time:{value:9},visibleTargets:{value:[{id:'hero'}]},viableTargets:{value:null},
  token:{value:{id:'snake'}},pathManager:{value:{path:()=>path}},
  mookModel:{value:{haltAction:()=>({actionType:ActionType.HALT})}}
 });
 mook.planTurn();
 assert.deepEqual(mook.plan,[{actionType:ActionType.TRAVERSE,cost:9,data:{path,dist:3,approach:true}},{actionType:ActionType.HALT}]);
});
test('a blocked route halts without orientation-based movement or an attack',()=>{
 const mook=Object.create(Mook.prototype);
 Object.defineProperties(mook,{
  plan:{value:[]},time:{value:9},visibleTargets:{value:[{id:'hero'}]},viableTargets:{value:null},
  token:{value:{id:'snake'}},pathManager:{value:{path:()=>({length:1})}},
  mookModel:{value:{haltAction:()=>({actionType:ActionType.HALT})}}
 });
 mook.planTurn();
 assert.deepEqual(mook.plan,[{actionType:ActionType.HALT}]);
});
test('a mook approaches an unseen PC with its movement allowance and stops outside their square', async t => {
 const makeToken = (id, x, y, playerOwned, hidden = false) => ({
  id, inCombat: true, actor: {hasPlayerOwner: playerOwned},
  document: {id, x, y, width: 1, height: 1, level: 'floor', elevation: 0, hidden},
  checkCollision: () => false
 });
 const npc = makeToken('npc', 100, 100, false);
 const hero = makeToken('hero', 700, 100, true);
 const hidden = makeToken('hidden', 200, 300, true, true);
 const tokens = [npc, hero, hidden];
 const encounter = {scene: null};
 encounter.combatants = tokens.map(({id}) => ({parent: encounter, tokenId: id, sceneId: 'arena'}));
 game.combat = encounter;
 globalThis.canvas = {
  ready: true, scene: {id: 'arena'}, grid: {size: 100}, dimensions: {size: 100, width: 1000, height: 500},
  tokens: {placeables: tokens, get: id => tokens.find(token => token.id === id)}
 };
 const mook = Object.assign(Object.create(Mook.prototype), {
  _token: npc, _plan: [], _visibleTargets: [], _pathManager: new PathManager(MinkowskiParameter.PF2E),
  _pathManagerConfig: {collision: {checkCollision: true, whitelist: [npc]}},
  _mookModel: {hasVision: true, getCurrentHealth: () => 10, haltAction: () => ({actionType: ActionType.HALT})},
  canSee: () => false
 });

 for (const [budget, expectedX, expectedCost] of [[3, 400, 3], [8, 600, 5]]) {
  mook.time = budget;
  await mook.sense();
  assert.deepEqual(mook.visibleTargets, []);
  assert.equal(mook.pathManager.path(npc.id, hidden.id), undefined);
  mook.planTurn();
  assert.deepEqual(mook.plan.map(action => action.actionType), [ActionType.TRAVERSE, ActionType.HALT]);
  const [{cost, data}] = mook.plan;
  assert.equal(data.approach, true);
  assert.equal(data.path.terminus.origin.px, expectedX);
  assert.equal(cost, expectedCost);
 }

 // A PC directly across a wall is already one square away. The route still
 // needs to get around the wall and stop on the PC's side.
 t.mock.method(game.settings, 'get', (module, key) => key === 'MookOmniscience');
 hero.document.x = 200;
 npc.checkCollision = (destination, {origin}) =>
  (origin.x < 200) !== (destination.x < 200) && Math.min(origin.y, destination.y) < 300;
 await mook.sense();
 mook.planTurn();
 assert.deepEqual(mook.plan.map(action => action.actionType), [ActionType.TRAVERSE, ActionType.HALT]);
 const route = mook.plan[0].data.path;
 assert.ok(route.path.some(step => step.origin.py >= 300));
 assert.ok(route.terminus.origin.px >= 200);
 assert.equal(route.terminalDistanceToDest, 1);
});
