import test from 'node:test';
import assert from 'node:assert/strict';
globalThis.Hooks={on(){},once(){}};
const notices=[];
globalThis.ui={notifications:{warn:m=>notices.push(m)}};
globalThis.CONST={GRID_TYPES:{SQUARE:1}};
globalThis.canvas={ready:true,grid:{type:1},scene:{id:'arena'}};
globalThis.game={system:{id:'pf2e'},settings:{get:(_,key)=>key==='SkipActionConfirmation'||key==='AutoEndTurn'},modules:new Map()};
const {Mook,Abort}=await import('../scripts/mook.js');
const {MookAI}=await import('../scripts/mookAI.js');
const {ActionType}=await import('../scripts/mookModel.js');
function fixture() {
 notices.length=0;
 const ai=new MookAI();ai._busy=false;const effects={attacks:0,cleanup:0,advance:0};
 const m=Object.create(Mook.prototype);
 const utility={lastFailure:{code:'movement-constrained',message:'Foundry blocked the next movement segment.'},clearHighlights(){},highlightPoints(){},traverse:async()=>false};
 Object.defineProperties(m,{token:{value:{id:'npc',name:'Viper'}},utility:{value:utility},plan:{value:[]},time:{value:12,writable:true},rotationDelay:{value:0},moveDelay:{value:0},mookModel:{value:{canAttack:true,attack:async()=>effects.attacks++,recordMovement(){}}}});
 m.startTurn=async()=>{};m.sense=async()=>{};m.endTurn=async()=>{};
 m.planTurn=()=>m.plan.push({actionType:ActionType.TRAVERSE,cost:3,data:{path:{path:[]},dist:1}},{actionType:ActionType.ATTACK});
 m.cleanup=async()=>{effects.cleanup++;};
 const combatant={tokenId:'npc',sceneId:'arena'};
 const encounter={scene:null,combatant,current:{tokenId:'npc'},nextTurn:async()=>effects.advance++};combatant.parent=encounter;
 game.combat=encounter;canvas.tokens={get:()=>m.token};
 ai.applySettings=()=>{};ai.getCombat=()=>new Map();ai.getMook=()=>m;
 return {ai,m,effects};
}
test('a turn locks and restores rotation on the viewed token when another scene is active', async t => {
 const getSetting = game.settings.get;
 t.mock.method(game.settings, 'get', (module, key) => key === 'DisableRotation' || getSetting(module, key));
 game.scenes = {active: {id: 'landing', tokens: new Map()}};
 t.after(() => { delete game.scenes; });

 for (const initiallyLocked of [false, true]) {
  const {ai, m, effects} = fixture();
  const rotationUpdates = [];
  const document = {
   lockRotation: initiallyLocked,
   async update({lockRotation}) {
    rotationUpdates.push(lockRotation);
    this.lockRotation = lockRotation;
   },
  };
  Object.assign(m.token, {document, control() {}, release() {}});
  m._token = m.token;
  m._pointFactory = {segmentFromToken: () => ({})};
  m._visibleTargets = [];
  m.mookModel.startTurn = () => {};
  m.mookModel.time = 12;
  m.startTurn = Mook.prototype.startTurn;
  m.endTurn = Mook.prototype.endTurn;
  m.act = async () => { assert.equal(document.lockRotation, true); };

  assert.equal(await ai.takeNextTurn(), true);
  assert.deepEqual(rotationUpdates, initiallyLocked ? [] : [true, false]);
  assert.equal(document.lockRotation, initiallyLocked);
  assert.equal(effects.advance, 1);
  assert.equal(notices.length, 0);
 }
});
test('a planned attack is skipped if the mook has lost sight of its target', async () => {
 const {ai, m, effects} = fixture();
 m.mookModel.hasVision = true;
 Object.defineProperty(m.mookModel, 'canAttack', {get: () => effects.attacks === 0});
 m.canSee = id => {
  assert.equal(id, 'hero');
  return false;
 };
 m.planTurn = () => m.plan.push(
  {actionType: ActionType.ATTACK, data: {target: {id: 'hero'}}}, {actionType: ActionType.HALT}
 );

 assert.equal(await ai.takeNextTurn(), true);
 assert.equal(effects.attacks, 0);
 assert.equal(effects.advance, 1);
});
test('movement refusal stops before attack, preserves combat turn, cleans up, and releases busy',async()=>{
 const {ai,m,effects}=fixture();
 assert.equal(await ai.takeNextTurn(),false);
 assert.deepEqual(effects,{attacks:0,cleanup:1,advance:0});
 assert.equal(ai.busy,false);
 assert.equal(notices.length,1);
 assert.match(notices[0],/Viper.*Foundry blocked/);
 // A later invocation is not permanently locked out by the interrupted turn.
 m.act=async()=>{};
 assert.equal(await ai.takeNextTurn(),true);
 assert.equal(effects.advance,1);
});
test('unexpected adapter errors and even cleanup errors cannot escape or strand busy',async()=>{
 const {ai,m,effects}=fixture();const old=console.warn;console.warn=()=>{};
 m.sense=async()=>{throw Error('Adapter unavailable');};
 m.cleanup=async()=>{effects.cleanup++;throw Error('Token deleted');};
 try {
  assert.equal(await ai.takeNextTurn(),false);
  assert.equal(effects.advance,0);assert.equal(effects.cleanup,1);assert.equal(ai.busy,false);
  assert.equal(notices.length,1);assert.match(notices[0],/Adapter unavailable/);
 } finally {console.warn=old;}
});
test('errors during encounter setup are contained before automation starts',async()=>{
 const {ai,effects}=fixture();const old=console.warn;console.warn=()=>{};
 ai.getCombat=()=>{throw Error('Encounter removed');};
 try {assert.equal(await ai.takeNextTurn(),false);assert.equal(ai.busy,false);assert.equal(effects.advance,0);assert.equal(notices.length,1);}
 finally {console.warn=old;}
});
test('cleanup releases control even if highlights or rotation restoration fails',async()=>{
 const m=Object.create(Mook.prototype),calls=[];
 m.utility={clearHighlights(){calls.push('highlights');throw Error('Canvas removed');}};
 m.clearTargets=()=>calls.push('targets');m.unlockRotation=async()=>{calls.push('rotation');throw Error('Token removed');};m.releaseControl=()=>calls.push('control');
 await assert.rejects(m.cleanup());assert.deepEqual(calls,['highlights','targets','rotation','control']);
});
test('an empty plan and an over-budget plan stop instead of silently ending the turn',async()=>{
 for(const actions of [[],[{actionType:ActionType.TRAVERSE,cost:99}]]) {
  const {ai,m,effects}=fixture();m.planTurn=()=>m.plan.push(...actions);
  assert.equal(await ai.takeNextTurn(),false);assert.equal(effects.advance,0);assert.equal(effects.attacks,0);assert.equal(notices.length,1);
 }
});
test('batch automation stops on a failed NPC rather than starting the next selected token',async()=>{
 const {ai,m}=fixture();
 const other={id:'next'};canvas.tokens.controlled=[m.token,other];
 game.combat.combatants=[{tokenId:'npc',sceneId:'arena',parent:game.combat},{tokenId:'next',sceneId:'arena',parent:game.combat}];
 canvas.tokens.get=id=>id==='npc'?m.token:other;
 let calls=0;ai.takeMookTurn=async()=>{calls++;return false;};
 assert.equal(await ai.takeControlledTurns(),false);assert.equal(calls,1);
});
