import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";
import {fixtureServer} from "./fixture-server.mjs";
import {openChromium} from "./chromium.mjs";

// Use a real browser database and a small set of deterministic weights.
const server=await fixtureServer();
let browser;
try{
  browser=await openChromium(server.url);
  await browser.until("typeof packTensors==='function'");
  const result=await browser.evaluate("("+async function check(){
    const id=prefix("ko-en"),names=["model.shared.weight",
      ...Array.from({length:25},(_,n)=>"model.encoder.layers."+n+".fc1.weight")];
    let reads=0,writes=0;
    const original=transaction;
    transaction=(mode,fn)=>{if(mode==="readonly")reads++;else writes++;return original(mode,fn);};
    for(let i=0;i<names.length;i++)await savePackStep(id,names[i],new Int8Array([i]),i+1);
    const weights=[];
    for await(const [name,value] of packTensors(id,names))weights.push([names.indexOf(name),value[0]]);
    transaction=original;
    const cursor=await readPack(id+"next");
    const mistakes=[];
    async function rejects(work){
      try{await work();mistakes.push("unexpected success");}catch(e){mistakes.push(e.message);}
    }
    const bytes=data=>new Bytes(new Response(data).body,()=>{});
    const header=table=>{
      const json=new TextEncoder().encode(JSON.stringify(table));
      const raw=new Uint8Array(json.length+8);
      new DataView(raw.buffer).setUint32(0,json.length,true);raw.set(json,8);
      return readHeader(bytes(raw));
    };
    const tensor={shape:[2,2],dtype:"F32",data_offsets:[0,16]};
    await rejects(()=>header({"model.shared.weight":{...tensor,data_offsets:[0,12]}}));
    await rejects(()=>header({"model.shared.weight":{...tensor,shape:[10000,10000],data_offsets:[0,400000000]}}));
    await rejects(()=>quantizeTensor(bytes(new Float32Array([1,NaN,0,1])),tensor));
    const before=window.fetch;let privacy;
    try{
      window.fetch=async(url,options)=>{
        privacy=[options.credentials,options.referrerPolicy];
        return new Response(new Uint8Array(256*1024+1));
      };
      await rejects(()=>packMetadata("ko-en","config.json"));
    }finally{window.fetch=before;}
    return {cursor,writes,reads,weights,mistakes,privacy};
  }+")()");
  assert.equal(result.cursor,26);
  assert.equal(result.writes,26);
  assert.equal(result.reads,5);
  assert.deepEqual(result.weights,Array.from({length:26},(_,i)=>[i,i]));
  assert.deepEqual(result.privacy,["omit","no-referrer"]);
  assert.deepEqual(result.mistakes,["Unsupported language-pack tensor.","A model tensor is too large for this reader.",
    "Invalid language-pack weights.","Language-pack metadata is too large."]);
}finally{await browser?.close();await server.close();}

for(const [deviceMemory,mobile,loads] of [[8,false,2],[4,false,4],[8,true,4],[undefined,false,4]]){
  const opened=[],ctx=vm.createContext({
    navigator:{deviceMemory,userAgentData:{mobile}},importScripts(){},postMessage(m){assert.ifError(m.error);},
    downloadPack:async pair=>pair,deletePack:async()=>{},
    Marian:class{async load(pair){opened.push(pair);} translate(text){return text;}}
  });
  ctx.self=ctx;
  vm.runInContext(readFileSync(new URL("../reader/translator-worker.js",import.meta.url),"utf8"),ctx);
  const run=(pair,op)=>ctx.onmessage({data:{id:1,pair,texts:["Hello"],op}});
  for(const pair of ["ko-en","en-ru","ko-en","en-ru"])await run(pair);
  assert.equal(opened.length,loads);
  await run("en-ru","delete");await run("en-ru");
  assert.equal(opened.length,loads+1,"Removal must evict the decoder");
}
console.log("Offline packs: 26 atomic checkpoints, five batched reads, four data checks and four pivot memory profiles passed.");
