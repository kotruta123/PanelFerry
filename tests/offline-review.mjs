import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";

const session=new AbortController(),cache=new Map(),native=[];
const timers=new Set();
let now=0,online=0;
const env=vm.createContext({
  AbortController,console,URL,document:{hidden:true},performance:{now:()=>now},
  setInterval:fn=>{timers.add(fn);return fn;},clearInterval:fn=>timers.delete(fn),
  FerryLanguage:{detect:()=>"en"},
  FerryAccount:{aiSession:async()=>session.signal},
  FerryData:{read:async(_,keys)=>keys.map(k=>cache.get(k)),write:async(_,pairs)=>pairs.forEach(([k,v])=>cache.set(k,v))},
  FerryCloudAI:{available:()=>true,translate:async request=>{
    online++;
    return {texts:request.texts.map(t=>t.includes("17")?"Ещё 71 минута.":"Он здесь.")};
  }},
  PanelHost:{vision(){},account(){},compact:raw=>{
    const r=JSON.parse(raw);
    native.push(r);
    const texts=r.texts.map(t=>({
      "He arrived. The train left.":"Он приехал.","He arrived.":"Он приехал.","The train left.":"Поезд ушёл.",
      "We leave at dawn":"Уходим.","We leave at dawn.":"Выходим на рассвете.",
      "Уходим.":"Go.","Выходим на рассвете.":"We leave at dawn.",
      "Only 17 minutes remain.":"Осталось 17 минут.","He is here.":"Он тут.",
      "I'll buy only four.":"Я ') куплю только четыре.","I'll buy (only four).":"Я куплю (только четыре)."
    })[t]);
    env.panelDeviceReply({id:r.id,texts});
  }}
});
env.window=env;
for(const name of ["model-data","effects","dialogue","horde","device"])
  vm.runInContext(readFileSync(new URL("../reader/"+name+".js",import.meta.url),"utf8"),env);
const device=env.FerryDevice;
const request=async(lines,options)=>{
  const page={lang:"en",comic:true,items:[{type:"image",regions:lines.map(text=>({text,confidence:1,lang:"en"}))}]};
  return (await device.translate(page,"ru","",()=>{},()=>false,()=>true,options)).items[0].regions;
};
const lines=["He arrived. The train left.","We leave at dawn"];
const checked={engine:"device",localMode:"checked"};
const expected=["Он приехал. Поезд ушёл.","Выходим на рассвете."];
for(let run=0;run<2;run++)assert.deepEqual(Array.from(await request(lines,checked),r=>r.translated),expected);
assert.equal(online,0);
assert.equal(native.length,3,"One primary batch, one alternate batch and one comparison. No calls on repeat.");
assert.deepEqual(native.at(-1).texts,["Уходим.","Выходим на рассвете."]);
assert.equal((await request(lines,{engine:"device"}))[0].translated,"Он приехал.","Fast and checked caches are independent.");
const punctuation=await request(["I'll buy only four.","I'll buy (only four)."],{engine:"device"});
assert.deepEqual(Array.from(punctuation,row=>row.translated),["Я куплю только четыре.","Я куплю (только четыре)."]);

native.length=0;
const adaptive=await request(lines,{engine:"device",localMode:"adaptive"});
assert.deepEqual(Array.from(adaptive,r=>r.translated),["Он приехал. Поезд ушёл.","Уходим."]);
assert.equal(native.length,2,"Adaptive needs no back-translation or check of a sound single sentence.");
assert.deepEqual(native[1].texts,["He arrived.","The train left."]);
assert.equal(online,0);
assert.equal((await request(lines,{engine:"device",localMode:"adaptive"}))[0].translated,expected[0]);
assert.equal(native.length,2,"Adaptive has a separate cache.");
const partial=["He is here.","Only 17 minutes remain."];
for(const engine of ["horde","ai"]){
  cache.clear();native.length=0;
  const horde=vm.runInContext("FerryHorde",env);
  horde.translate=async request=>{
    online++;
    return {primary:{id:"fixture"},texts:request.texts.map(t=>t.includes("17")?"Ещё 71 минута.":"Он здесь.")};
  };
  const result=await request(partial,{engine,finishOffline:true});
  assert.equal(result[0].translated,"Он здесь.");
  assert.equal(result[0].translationProvider,engine==="ai"?"Context AI":"AI Horde");
  assert.equal(result[1].translated,"Осталось 17 минут.");
  assert.equal(result[1].translationProvider,"On-device translation");
  assert.ok(result[1].aiIssue);
  assert.ok(!result[1].translationModel);
  assert.deepEqual(native.map(r=>r.texts),[[partial[1]]]);
  const again=await request([partial[1]],{engine:"device"});
  assert.equal(again[0].translated,result[1].translated);
  assert.equal(again[0].translationProvider,"On-device translation","Cache hits must retain the real phone provider.");
  assert.equal(native.length,1,"Local repair must be readable from phone memory.");
  const strict=await request(partial,{engine});
  assert.ok(strict[1].translationIssue,"A local repair cannot masquerade as an AI response.");
  assert.equal(strict[1].translated,partial[1]);
}
{
  const horde=vm.runInContext("FerryHorde",env),calls=[];
  horde.translate=async r=>{
    calls.push(r);
    return {primary:{id:"test"},texts:r.texts.map(t=>t.includes("17")?null:"Он здесь.")};
  };
  cache.clear();
  const result=await request(partial,{engine:"horde",hordeMode:"fast",finishOffline:true});
  assert.equal(calls.length,2);
  assert.equal(calls[0].repairLimit,16000);
  assert.ok(calls[1].repairLimit>0&&calls[1].repairLimit<=12000);
  assert.deepEqual(Array.from(calls[1].texts),[partial[1]]);
  assert.equal(result[1].translated,"Осталось 17 минут.");
  assert.equal(result[0].translationProvider,"AI Horde");
}
for(const [lang,original] of [["ja","動かないで！"],["ko","움직이지 마!"],["es","¡No te muevas!"],["zh","别动！"]]){
  assert.equal(device.usableDialogue("Move!",original,lang,"en"),false);
  assert.equal(device.usableDialogue("Don't move!",original,lang,"en"),true);
}
assert.equal(device.usableDialogue("Look back!","振り向かないで！","ja","en"),false);
assert.equal(device.usableDialogue("Оглянись!","别回头！","zh","ru"),false);
const tick=ms=>{now+=ms;for(const fn of timers)fn();};
const stalled=device.call("vision",{}),dialog=device.call("account",{});
tick(31000);
assert.equal(timers.size,1,"Hidden chapter work times out while the interactive dialog stays pending.");
const timeout=await stalled;
assert.ok(timeout.timeout);
env.panelDeviceReply({id:timeout.id,lines:[]});
env.panelDeviceReply({id:String(Number(timeout.id)+1),ok:true});
assert.ok((await dialog).ok);
assert.equal(timers.size,0);
session.abort();
await assert.rejects(request(partial,{engine:"horde",finishOffline:true}),/Sign in/);
console.log("Phone double-check, attributed offline repairs, strict mode, signed-out cancellation and background timeouts passed.");
