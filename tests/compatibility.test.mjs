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
test('visibility uses token collection rather than PIXI child positions',()=>{
 canvas.tokens.get=id=>id==='visible'?{isVisible:true}:undefined;
 assert.equal(Mook.prototype.canSee('visible'),true);
 assert.equal(Mook.prototype.canSee('missing'),false);
});
