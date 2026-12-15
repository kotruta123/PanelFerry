import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";

let profile=null,plan=null,requests=0,signIns=0;
const nodes={modal:{firstChild:null},membership:null};
const environment={
  console,URL,TextEncoder,setTimeout,clearTimeout,
  FerryAccount:{profile:()=>profile},
  document:{hidden:false,getElementById:id=>nodes[id],addEventListener(){},documentElement:{}},
  MutationObserver:class{observe(){}},
  addEventListener(){},
  fetch(){requests++;throw Error("Offline translation must not contact the membership service.");}
};
environment.window=environment;
const context=vm.createContext(environment);
for(const name of ["access.js","membership.js"]){
  vm.runInContext(readFileSync(new URL("../reader/"+name,import.meta.url),"utf8"),context);
}
const access=vm.runInContext("FerryAccess",context);
const membership=vm.runInContext("FerryMembership",context)({
  dialog(){throw Error("Offline translation must not open a plan dialog.");},
  closeModal(){},action:()=>"",esc:value=>value,toast(){},screen:()=>"choose",go(){},
  authDialog:()=>signIns++
});

for(const engine of ["device","portable"]){
  for(let chapter=0;chapter<4;chapter++){
    const result=await membership.permit({url:"https://example.org/"+chapter},{engine});
    assert.equal(Object.keys(result).length,0);
  }
}
assert.equal(requests,0);
assert.equal(signIns,0);
for(const options of [{engine:"horde"},{engine:"ai"},{engine:"device",contextAI:true},{engine:"device",cloudVision:true}]){
  assert.equal(await membership.permit({},options),null);
}
assert.equal(signIns,4);
assert.equal(requests,0);

profile={verified:true};
access.plan=()=>plan;
access.claim=async()=>{requests++;throw Object.assign(Error("DAILY_LIMIT"),{code:"DAILY_LIMIT"});};
assert.ok(await membership.permit({}, {engine:"device"}));
assert.ok(await membership.permit({}, {engine:"portable"}));
assert.equal(requests,0);
assert.equal(await membership.permit({}, {engine:"horde"},true),null);
assert.equal(requests,1);
plan={blocked:true};
assert.ok(await membership.permit({}, {engine:"device"}));
assert.equal(await membership.permit({}, {engine:"horde"},true),null);
assert.equal(requests,1);
// Offline access is independent of verification, plan availability and AI quota.
for(const verified of [false,true]){
  profile={verified};
  for(const status of [null,{remaining:0},{blocked:true,remaining:0}]){
    plan=status;
    for(const engine of ["device","portable"]){
      assert.deepEqual(Object.keys(await membership.permit({}, {engine},true)),[]);
    }
  }
}
assert.equal(requests,1);
console.log("Guest offline translation bypasses sign-in, chapter limits and network checks; all online AI options require sign-in.");
