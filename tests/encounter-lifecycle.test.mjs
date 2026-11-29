import test from 'node:test';
import assert from 'node:assert/strict';
const hooks = new Map();
globalThis.Hooks = {on: (name, fn) => hooks.set(name, fn), once() {}};
globalThis.ui = {notifications: {warn() {}}};
globalThis.canvas = {ready: true, scene: {id: 'arena'}, grid: {size: 100}, dimensions: {width: 2000,height: 2000,size: 100}};
const settings = {DistanceMetric: 'PF2E', MookType: 'EAGER_BEAVER', MookInitiative: 'WANDER', AutoEndTurn: true};
globalThis.game = {user: {isGM: true}, system: {id: 'pf2e'}, settings: {get: (_, key) => settings[key]}, modules: new Map([['lib-find-the-path-12',{active:true}]])};
const {MookAI} = await import('../scripts/mookAI.js');

function fixture() {
 const ai = new MookAI();
 ai.systemModels.pf2e = {model: class {get time() {return 15;}}, settings: class {}};
 game.modules.set('mookAI-12', {api: ai});
 const token = {id: 'snake',x:200,y:200,document:{id:'snake',width:1,height:1},actor:{}};
 canvas.tokens = {get: id => id === token.id ? token : undefined, controlled: [token]};
 game.combats = {combats: []};
 const turns=[];
 ai.takeMookTurn = async mook => {turns.push(mook.token.id);return true;};
 ai.ready();
 function encounter(id, scene=null, sceneId='arena') {
  const combatant = {tokenId:'snake',sceneId};
  const combat = {id,scene,combatants:[combatant],combatant,current:{tokenId:'snake'},turn:0,activate:async()=>{},nextTurn:async()=>{combat.turn++;}};
  combatant.parent=combat;
  game.combat=combat;
  game.combats.combats.push(combat);
  return combat;
 }
 return {ai,encounter,turns};
}

test('reload discovers a standard unlinked encounter and automates its NPC', async()=>{
 const {ai,encounter,turns}=fixture();
 const combat=encounter('first');
 await ai.takeNextTurn();
 assert.deepEqual(turns,['snake']);
 assert.equal(combat.turn,1);
});
test('end encounter, create a new unlinked encounter, then automate without reloading',async()=>{
 const {ai,encounter,turns}=fixture();
 const old=encounter('old',canvas.scene);
 hooks.get('createCombat')(old);
 hooks.get('deleteCombat')(old);
 game.combats.combats=[];
 const next=encounter('new');
 hooks.get('createCombat')(next);
 hooks.get('createCombatant')(next.combatant);
 await ai.takeNextTurn();
 assert.deepEqual(turns,['snake']);
 assert.equal(next.turn,1);
 assert.equal(ai.combats.has('old'),false);
});
test('a cached encounter must not prevent discovery of the newly selected encounter',async()=>{
 const {ai,encounter,turns}=fixture();
 const old=encounter('cached',canvas.scene);
 hooks.get('createCombat')(old);
 const selected=encounter('selected');
 await ai.takeNextTurn();
 assert.deepEqual(turns,['snake']);
 assert.equal(selected.turn,1);
 assert.equal(old.turn,0);
});
test('a combatant from another scene must not resolve to a same-ID token here',async()=>{
 const {ai,encounter,turns}=fixture();
 const combat=encounter('elsewhere',null,'other-scene');
 await ai.takeNextTurn();
 assert.deepEqual(turns,[]);
 assert.equal(combat.turn,0);
});
test('switching encounters during automation does not advance the new encounter',async()=>{
 const {ai,encounter}=fixture();
 const original=encounter('original');
 let next;
 ai.takeMookTurn=async()=>{next=encounter('new-selection');return true;};
 await ai.takeNextTurn();
 assert.equal(original.turn,0);
 assert.equal(next.turn,0);
});
test('Shift-G rebuilds an unlinked encounter and snapshots selected tokens',async()=>{
 const {ai,encounter,turns}=fixture();
 encounter('selected-tokens');
 await ai.takeControlledTurns();
 assert.deepEqual(turns,['snake']);
});
test('automatic turn hook accepts an unlinked encounter for the active GM',async()=>{
 const {encounter}=fixture();
 const {initAI}=await import('../scripts/mookAI.js');
 game.settings.register=()=>{};
 game.keybindings={register(){}};
 game.user.id='gm';
 game.users={activeGM:game.user};
 settings.AutoControlMooks=true;
 initAI();
 const ai=game.modules.get('mookAI-12').api;
 ai.ready();
 const encounterDoc=encounter('auto');
 let calls=0;
 ai.takeNextTurn=async()=>{calls++;};
 await hooks.get('updateCombat')(encounterDoc,{turn:0},{},'gm');
 assert.equal(calls,1);
 game.users.activeGM={id:'another-gm'};
 await hooks.get('updateCombat')(encounterDoc,{turn:1},{},'gm');
 assert.equal(calls,1);
 settings.AutoControlMooks=false;
});
