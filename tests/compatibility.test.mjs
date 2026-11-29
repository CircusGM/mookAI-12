import test from 'node:test';
import assert from 'node:assert/strict';
const hooks=new Map();
globalThis.Hooks={on:(name,fn)=>hooks.set(name,fn),once(){}};
globalThis.game={user:{isGM:true},system:{id:'pf2e'},modules:new Map([['lib-find-the-path-12',{active:true}]]),settings:{get:(_,key)=>({DistanceMetric:'PF2E',MookType:'EAGER_BEAVER',MookInitiative:'WANDER'}[key])}};
globalThis.document={addEventListener(){}};
globalThis.canvas={ready:true,scene:{id:'viewed'},tokens:{get:()=>undefined}};
const {MookAI}=await import('../scripts/mookAI.js');
const {getMookType,MookTypes}=await import('../scripts/behaviors.js');
const {MookModelSettings,MookInitiative}=await import('../scripts/mookModelSettings.js');
const {Mook}=await import('../scripts/mook.js');
test('named settings and saved numeric settings resolve',()=>{
 assert.equal(getMookType('EAGER_BEAVER'),MookTypes.EAGER_BEAVER);
 assert.equal(getMookType('1'),MookTypes.SHIA_SURPRISE);
 assert.equal(new MookModelSettings({actor:{}}).mookInitiative,MookInitiative.WANDER);
});
test('update hooks route document IDs and delete from the owning combat',()=>{
 const ai=new MookAI();ai.ready();
 const updates=[];
 ai.combats.set('other',new Map([['token',{handleTokenUpdate:c=>updates.push(c)}]]));
 hooks.get('updateToken')({id:'token',parent:{id:'viewed'}},{x:100});
 assert.deepEqual(updates,[{x:100,_id:'token'}]);
 hooks.get('deleteCombatant')({parent:{id:'other'},tokenId:'token'});
 assert.equal(ai.combats.get('other').size,0);
 hooks.get('deleteCombatant')({parent:{id:'absent'},tokenId:'token'});
});
test('mook sight uses Foundry detection even when the GM display filters out the target', t => {
 const point = {x: 1800, y: 200, elevation: 2.5};
 const level = {id: 'floor'};
 const target = {isVisible: false, document: {hidden: false, level: level.id, getVisibilityTestPoints: () => [point]}};
 const observer = {document: {detectionModes: {basicSight: {enabled: true}, hearing: {enabled: true}}}};
 const source = {active: true, object: observer};
 const canSee = Mook.prototype.canSee.bind({token: observer, tokenDoc: observer.document});
 t.mock.method(canvas.tokens, 'get', id => id === 'hero' ? target : undefined);
 canvas.scene.levels = new Map([[level.id, level]]);
 canvas.visibility = {tokenVision: true};
 canvas.effects = {visionSources: [{active: true, object: {}}, source], lightSources: []};
 let detected = true;
 globalThis.foundry = {canvas: {perception: {DetectionMode: {DETECTION_TYPES: {SIGHT: 0}}}}};
 globalThis.CONFIG = {Canvas: {detectionModes: {
  basicSight: {type: 0, testVisibility(actualSource, mode, config) {
   assert.equal(actualSource, source);
   assert.equal(mode, observer.document.detectionModes.basicSight);
   assert.deepEqual(config, {object: target, level, tests: [{point, level, los: new Map()}]});
   return detected;
  }},
  hearing: {type: 1, testVisibility() { assert.fail('Hearing must not qualify a PC for an attack'); }}
 }}};
 t.after(() => {
  delete canvas.scene.levels;
  delete canvas.visibility;
  delete canvas.effects;
  delete globalThis.foundry;
  delete globalThis.CONFIG;
 });

 assert.equal(canSee('hero'), true);
 detected = false;
 target.isVisible = true;
 assert.equal(canSee('hero'), false);
 canvas.visibility.tokenVision = false;
 assert.equal(canSee('hero'), true);
 target.document.hidden = true;
 assert.equal(canSee('hero'), false);
 assert.equal(canSee('missing'), false);
});
