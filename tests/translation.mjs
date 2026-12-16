// End-to-end numeric fixture for the offline pack reader, tokenizer, decoder, SIMD and scalar kernels.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {fileURLToPath} from "node:url";
import vm from "node:vm";
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"../reader");
const varint=n=>{const b=[];while(n>=128){b.push(128|(n&127));n=Math.floor(n/128);}return Buffer.from([...b,n]);};
const pb=(n,x)=>Buffer.concat([varint(n*8+2),varint(x.length),x]);
const score=Buffer.alloc(5);score[0]=21;score.writeFloatLE(-1,1);
const pieces=["</s>","<unk>","▁Boat","▁Test","▁A","▁Ship","▁Port","<pad>"];
const vocab=Object.fromEntries(pieces.map((a,i)=>[a,i]));
const spm=Buffer.concat(pieces.map((x,i)=>pb(1,Buffer.concat([pb(1,Buffer.from(x)),score,Buffer.from([24,i===0||i===7?3:i===1?2:1])]))));
const config={d_model:8,encoder_layers:1,decoder_layers:1,encoder_attention_heads:2,decoder_attention_heads:2,scale_embedding:true,activation_function:"swish",eos_token_id:0,pad_token_id:7,decoder_start_token_id:7};
let seed=58;
function random(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/2147483648-1;}
const weights=new Map();
function add(name,shape,make){
  const count=shape.reduce((a,b)=>a*b,1);weights.set(name,{shape,data:Float32Array.from({length:count},(_,i)=>make(i))});
}
function linear(name,rows=8,cols=8){
  add(name+".weight",[rows,cols],()=>random()*.3);add(name+".bias",[rows],()=>random()*.05);
}
function norm(name){add(name+".weight",[8],()=>1+random()*.2);add(name+".bias",[8],()=>random()*.08);}
add("model.shared.weight",[8,8],()=>random());
add("final_logits_bias",[1,8],i=>[24,-22,4,-8,-8,-8,-8,-99][i]);
for(const side of ["encoder","decoder"]){
  const base="model."+side+".layers.0";
  for(const attention of side==="decoder"?["self_attn","encoder_attn"]:["self_attn"]){
    for(const p of ["q_proj","k_proj","v_proj","out_proj"])linear(base+"."+attention+"."+p);
    norm(base+"."+attention+"_layer_norm");
  }
  linear(base+".fc1",16,8);linear(base+".fc2",8,16);norm(base+".final_layer_norm");
}
let off=0;const data=[],head={};
for(const [name,{shape,data:v}] of weights){const b=Buffer.from(v.buffer);head[name]={dtype:"F32",shape,data_offsets:[off,off+b.length]};off+=b.length;data.push(b);}
const header=Buffer.from(JSON.stringify(head));const len=Buffer.alloc(8);len.writeUInt32LE(header.length);
const binary=Buffer.concat([len,header,...data]);
const store=new Map(), files={"model.safetensors":binary,"config.json":JSON.stringify(config),"vocab.json":JSON.stringify(vocab),"source.spm":spm};
const context=vm.createContext({console,TextDecoder,TextEncoder,Uint8Array,Int8Array,Float32Array,Int32Array,Uint16Array,Float64Array,DataView,WebAssembly,IDBKeyRange:{bound:(a,b)=>[a,b]},store,
  fetch:async url=>{const n=url.split("/").pop();return new Response(n.endsWith(".wasm")?fs.readFileSync(path.join(root,n)):files[n]);}});
for(const f of ["model-data.js","pieces.js","model-store.js","marian.js"])vm.runInContext(fs.readFileSync(path.join(root,f),"utf8"),context);
vm.runInContext('transaction=async(mode,fn)=>fn({get:k=>({result:store.get(k)}),put:(v,k)=>({result:store.set(k,v)}),delete:([a,b])=>{for(const k of store.keys())if(k>=a&&k<=b)store.delete(k);return {}}}).result;',context);
const out=await vm.runInContext('(async()=>{const m=await downloadPack("ja-en",()=>{}),net=new Marian();await net.load("ja-en",m);const ids=net.encoder.encode("Boat Test");const cross=net.encode([...ids,0]);return {ids,logits:[...net.next(7,0,[],cross).logits],text:net.translate("Boat Test")};})()',context);
assert.deepEqual([...out.ids],[2,3]);assert.equal(out.text,"Boat");
assert.equal(await vm.runInContext('(async()=>{const net=new Marian();await net.load("ja-en",store.get(prefix("ja-en")+"ready"));return net.translate("Boat Test",{quality:"quick"});})()',context),out.text);
assert.ok(out.logits.every(Number.isFinite));
if(process.argv.includes("--fixture"))console.log(JSON.stringify({weights:Object.fromEntries([...weights].map(([k,x])=>[k,{shape:x.shape,v:[...x.data]}])),ids:[2,3,0],logits:out.logits}));
else console.log("Safetensors → quantized cache → SentencePiece → one-layer encoder/decoder → beam search passed.");
for(const kind of ["scalar","simd"]){
  const k=new WebAssembly.Instance(new WebAssembly.Module(fs.readFileSync(path.join(root,"dot-"+kind+".wasm")))).exports;
  const bytes=new Int8Array(k.memory.buffer);
  for(let i=0;i<32*8;i++)bytes[i]=(i*7)%239-119;for(let j=0;j<32;j++)bytes[300+j]=j-11;
  k.dot(8,32,0,300,400);
  assert.deepEqual([...new Int32Array(k.memory.buffer,400,8)],Array.from({length:8},(_,i)=>Array.from({length:32},(_,j)=>bytes[i*32+j]*bytes[300+j]).reduce((a,b)=>a+b)));
}

// Proto generated for a normal SentencePiece model with an explicitly disabled pad_id.
const disabledPad=Buffer.from([0xd8,0x02,...Array(9).fill(0xff),0x01]);
const realWire=Buffer.concat([spm,pb(2,Buffer.concat([Buffer.from([24,1]),disabledPad])),Buffer.from([0xf8,0x03,...Array(9).fill(255),1])]);
context.wire=realWire;context.voc=vocab;
assert.deepEqual([...vm.runInContext("new Pieces(wire,voc).encode('Boat Test')",context)],[2,3]);
for(const malformed of [Buffer.from([0x80]),Buffer.from([0x18,...Array(9).fill(0x80),0x02]),Buffer.from([0x12,128,1,0])]){
  context.bad=Buffer.concat([spm,malformed]);assert.throws(()=>vm.runInContext("new Pieces(bad,voc)",context));
}
context.bpe=Buffer.concat([spm,pb(2,Buffer.from([24,2])),...["▁","B","o","a","t","▁B","▁Bo","▁Boa"].map(t=>pb(1,pb(1,Buffer.from(t))))]);
assert.deepEqual([...vm.runInContext("new Pieces(bpe,voc).encode('Boat')",context)],[2]);
assert.deepEqual([...vm.runInContext("Object.keys(FerryTargets)",context)],["en","ru","ro","es","fr","de","it","pt","uk","pl","tr","ar","ja","ko","zh-Hans","zh-Hant","vi","th","id","hi"]);
for(const [short,long] of Object.entries({fr:"fra",ro:"ron",it:"ita",pt:"por",es:"spa"})){
  context.code=short;context.tags={ [">>"+long+"<<"]:9 };
  assert.equal(vm.runInContext('targetTag("en-ROMANCE",code,tags)',context),9);
  assert.deepEqual([...vm.runInContext('packRoute("ko",code)',context)],["ko-en","en-ROMANCE"]);
}
const prefixKey=vm.runInContext('prefix("ja-en")',context),existing=store.get(prefixKey+"ready");
let requests=[];context.fetch=async(url,options)=>{requests.push([url,options]);return new Response(files[url.split("/").at(-1)]);};
await vm.runInContext('checkedTokenizer("ja-en",{...store.get(prefix("ja-en")+"ready"),spm:wire})',context);
assert.equal(requests.length,0,"A valid installed legacy tokenizer is never redownloaded");
await vm.runInContext('checkedTokenizer("ja-en",{...store.get(prefix("ja-en")+"ready"),spm:new Uint8Array([255])})',context);
assert.deepEqual(requests.map(x=>x[0].split("/").at(-1)),["source.spm"]);
assert.deepEqual([...store.get(prefixKey+"model.shared.weight").weights].length,64);
for(const server of ["range","whole","wrong-range"]){
  store.clear();requests=[];let fail=true;
  const stop=8+header.length+data[0].length+4;
  context.fetch=async(url,options={})=>{
    const name=url.split("/").at(-1),range=options.headers?.Range;requests.push({name,range});
    if(name!=="model.safetensors")return new Response(files[name]);
    if(fail){fail=false;return new Response(binary.subarray(0,stop));}
    if(range && server!=="whole"){
      const from=Number(range.match(/\d+/)[0]);
      return new Response(binary.subarray(from),{status:206,headers:{"Content-Range":"bytes "+(server==="wrong-range"?1:from)+"-"+(binary.length-1)+"/"+binary.length}});
    }return new Response(binary);
  };
  await assert.rejects(vm.runInContext('downloadPack("ja-en",()=>{})',context),/ended early/);
  assert.equal(store.get(prefixKey+"next"),1);assert.ok(!store.get(prefixKey+"ready"));const completed=store.get(prefixKey+"model.shared.weight");
  const resumed=await vm.runInContext('downloadPack("ja-en",()=>{})',context);
  assert.deepEqual([...resumed.names],[...existing.names]);assert.equal(store.get(prefixKey+"model.shared.weight"),completed,"completed tensor was converted again");
  assert.ok(requests.some(r=>r.range==="bytes="+(8+header.length+data[0].length)+"-"));
  assert.equal(requests.filter(r=>r.name==="source.spm").length,1);
}
if(!process.argv.includes("--fixture"))console.log("10-byte protobuf fields, malformed fields, BPE, twenty destination options, installed tokenizer repair and three interrupted-download recovery paths passed.");

// Force a deterministic greedy cycle. A legitimate chant has the same
// repeated source and must survive the guard without losing a beat.
const runCycle=vm.runInContext(String.raw`(tokens,source)=>{
  const net=new Marian();net.c={pad_token_id:3};net.decoderTokens=["","▁Go",",","<pad>"];
  net.encoder={encode:()=>[1,2]};net.vocab={};net.encode=()=>[];
  let steps=0;
  net.next=(_,pos)=>{
    steps++;const logits=new Float32Array([1,-3,-3,-3]);
    if(pos<tokens.length)logits[tokens[pos]]=4;
    return {logits,cache:[]};
  };
  return [net.translate(source,{quality:"quick"}),steps];
}`,context);
const repeatingTokens=Array(8).fill([1,2]).flat();
assert.deepEqual([...runCycle(repeatingTokens,"문을 열어.")],["Go, Go, Go,",7]);
assert.equal(runCycle(repeatingTokens,"가, 가, 가, 가!")[1],17);
assert.deepEqual([...runCycle([1,1,1,1,1,1],"Stop!")],["Go Go Go",4]);
assert.equal(runCycle([1,2,2,2,2,2],"Stop!")[1],7,"Punctuation alone does not count as a repeated word.");

// Opt in only: fetch the app's pinned, data-only OPUS packs into RAM. No
// text leaves the process. Use the real worker, SIMD decoder and two-stage
// portable route; replace only browser messaging and IndexedDB.
if(process.argv.includes("--portable")||process.argv.includes("--portable-all")){
  const cases={ko:"문이 닫혔다.",en:"The door was closed.",ja:"ドアが閉まりました。",zh:"门关上了。",es:"Se cerró la puerta."};
  store.clear();
  const phrases=new Map(),outputs=[];
  context.self=context;
  context.importScripts=()=>{};
  vm.runInContext(fs.readFileSync(path.join(root,"translator-worker.js"),"utf8"),context);
  const app=vm.createContext({console,AbortController,URL,clearTimeout,setTimeout:(fn,delay)=>setTimeout(fn,delay).unref(),
    FerryData:{read:async(_,keys)=>keys.map(k=>phrases.get(k)),write:async(_,pairs)=>pairs.forEach(([k,v])=>phrases.set(k,v))},
    Worker:class {
      postMessage(data){
        context.postMessage=reply=>{
          if(reply.texts)outputs.push({pair:data.pair,source:[...data.texts],texts:[...reply.texts]});
          this.onmessage({data:reply});
        };
        context.onmessage({data});
      }
      terminate(){}
    }});
  app.window=app;
  for(const name of ["model-data","effects","dialogue","linguistics","horde","device"])
    vm.runInContext(fs.readFileSync(path.join(root,name+".js"),"utf8"),app);
  for(const [lang,text] of Object.entries(cases)){
    if(lang!=="ko"&&lang!=="en"&&!process.argv.includes("--portable-all"))continue;
    const route=vm.runInContext("packRoute('"+lang+"','ru')",context);
    for(const pair of route){
      context.fetch=async(url,options)=>{
        assert.ok(/^https:\/\/huggingface\.co\/Helsinki-NLP\/opus-mt-[a-zA-Z-]+\/resolve\/[0-9a-f]{40}\/[\w.]+$/u.test(url),url);
        assert.ok(!options?.body);
        return fetch(url,options);
      };
      context.pairId=pair;
      await vm.runInContext("downloadPack(pairId,()=>{})",context);
    }
    context.fetch=async name=>{
      assert.match(name,/^dot-(?:simd|scalar)\.wasm$/u,"The loaded pack must work without network access.");
      return new Response(fs.readFileSync(path.join(root,name)));
    };
    const input={comic:true,lang,items:[{type:"image",regions:[{lang,text},{lang,text}]}]};
    const run=()=>app.FerryDevice.translate(input,"ru","",()=>{},()=>true,()=>true,{engine:"portable",quality:"quick"});
    outputs.length=0;phrases.clear();
    const start=performance.now(),doc=await run(),translated=doc.items[0].regions[0];
    assert.ok(!translated.translationIssue,translated.translationIssue);
    assert.match(translated.translated,/двер[а-яё]*/iu,JSON.stringify(outputs));
    assert.match(translated.translated,/закр[а-яё]*/iu,JSON.stringify(outputs));
    assert.equal(doc.items[0].regions[1].translated,translated.translated);
    assert.deepEqual(outputs.map(x=>x.pair),[...route]);
    assert.ok(outputs.every(x=>x.texts.length===1),"Decode identical passages once per stage.");
    const elapsed=performance.now()-start;
    await run();
    assert.equal(outputs.length,route.length,"A repeated read must work entirely from cache.");
    console.log("OPUS "+route.join(" → ")+": "+translated.translated+" ("+Math.round(elapsed)+" ms incl. model load; cached reread: zero decodes)");
    if(lang!=="en")for(const key of store.keys())if(key.startsWith(lang+"-en@"))store.delete(key);
  }
}
