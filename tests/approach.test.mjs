import test from 'node:test';
import assert from 'node:assert/strict';
globalThis.Hooks={on(){},once(){}};
globalThis.game={settings:{get:()=>false}};
const {Mook}=await import('../scripts/mook.js');
const {ActionType}=await import('../scripts/mookModel.js');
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
