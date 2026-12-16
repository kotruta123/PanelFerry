import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";

let profile=null,plan=null,requests=0,signIns=0,cloudFirst=true;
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
  authDialog:()=>signIns++,cloudFirst:()=>cloudFirst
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

profile={verified:true};
plan={remaining:0};
const automatic={engine:"device",contextAI:true,cloudVision:true,chapterKey:"old"};
const local=permit=>{
  assert.ok(permit);
  const effective={...automatic,...permit};
  assert.equal(access.offline(effective),true);
  assert.equal(effective.chapterKey,undefined);
  return effective;
};
assert.match(local(await membership.permit({},automatic)).cloudFallback,/daily/);
assert.match(local(await membership.permit({},automatic,true)).cloudFallback,/daily/);
for(const options of [{engine:"ai"},{engine:"horde"},{engine:"device",cloudVision:true}]){
  assert.equal(await membership.permit({},options,true),null);
}
for(const code of ["UNAVAILABLE","LIMIT","OFFLINE","BLOCKED","VERIFY_EMAIL","SIGN_IN","FORBIDDEN"]){
  access.claim=async()=>{throw Object.assign(Error(code),{code});};
  const result=await membership.permit({},automatic,true);
  if(["UNAVAILABLE","LIMIT","OFFLINE"].includes(code))assert.match(local(result).cloudFallback,/unavailable/);
  else assert.equal(result,null);
}
requests=0;
access.claim=async()=>{requests++;return "retried-chapter";};
assert.equal((await membership.permit({},automatic)).chapterKey,"retried-chapter",
  "An existing chapter can still be translated at zero remaining daily slots.");
assert.equal(requests,1);
plan={blocked:true};
assert.equal(await membership.permit({},automatic,true),null);
plan=null;
environment.navigator={onLine:false};
local(await membership.permit({},automatic));
environment.navigator.onLine=true;
environment.FerryDevice={contextReady:()=>false};
local(await membership.permit({},automatic,true));
environment.FerryDevice.contextReady=()=>true;
cloudFirst=false;
local(await membership.permit({},automatic,true));
assert.equal(requests,1,"Do not reserve a chapter while blocked, offline, on cooldown or after opt-out.");
cloudFirst=true;
access.claim=async()=>{cloudFirst=false;return "no-longer-approved";};
local(await membership.permit({},automatic));
console.log("Cloud first falls back locally without stale permissions; explicit cloud-only choices and account blocks are enforced.");
