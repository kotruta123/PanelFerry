import {test} from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {gzipSync} from "node:zlib";
import {AIQuota,translateRequest,parseTranslations} from "./index.mjs";
import {chapterLimit,shelfOp} from "./chapters.mjs";

const origin="https://reader.example",url="https://test.example/v1/chapters";
const content=gzipSync(JSON.stringify({version:1,items:[{text:"Hi!",translated:"Привет!"}]})).toString("base64");
const put={op:"put",id:"a".repeat(64),title:"Test",target:"ru",content,expected:""};
function storage(){
  const db=new DatabaseSync(":memory:");
  let alarm=null;
  return {
    sql:{exec(q,...params){const rows=db.prepare(q).all(...params);return {toArray:()=>rows};}},
    transactionSync(fn){db.exec("BEGIN");try{const result=fn();db.exec("COMMIT");return result;}catch(e){db.exec("ROLLBACK");throw e;}},
    async setAlarm(t){alarm=t;},async getAlarm(){return alarm;}
  };
}
function fixture(){
  const users=new Map();
  const env={CORS_ORIGINS:origin,READER_ACCESS:{fetch:async()=>Response.json({canDelete:true})},
    AI_QUOTA:{idFromName:s=>s,get(key){
      if(!users.has(key))users.set(key,new AIQuota({storage:storage()},{}));
      return {fetch:(path,opts)=>users.get(key).fetch(new Request(path,opts))};
    }}};
  const call=(op,reader="one",site=origin)=>translateRequest(new Request(url,{method:"POST",
    headers:{"content-type":"application/json",origin:site},body:JSON.stringify(op)}),env,async()=>reader);
  return {call,users,env};
}
test("Private chapters: scoped to verified owner; list omits content; conflicts preserve newer edits",async()=>{
  const {call,users,env}=fixture();
  assert.equal((await call(put,"")).status,401);
  assert.equal((await call(put,"one","https://wrong.example")).status,403);
  assert.equal(users.size,0);
  const saved=await call(put),row=await saved.json();
  assert.equal(saved.headers.get("cache-control"),"no-store");
  assert.equal(saved.headers.get("access-control-allow-origin"),origin);
  assert.ok(row.revision);assert.equal(row.content,undefined);
  assert.ok(await users.get("chapters-v1:one").storage.getAlarm()>Date.now());
  assert.deepEqual((await (await call({op:"list"})).json()).chapters,[row]);
  const get={op:"get",id:put.id,reader:"one"};
  assert.equal((await call(get,"two")).status,404);
  assert.equal((await (await call(get)).json()).content,content);
  assert.equal((await call(put)).status,409);
  const updated=await (await call({...put,expected:row.revision,title:"Edit"})).json();
  assert.notEqual(updated.revision,row.revision);
  assert.equal((await call({...get,op:"remove",expected:row.revision})).status,409);
  assert.equal((await call({...get,op:"remove",expected:updated.revision})).status,200);
  assert.equal((await call(get)).status,404);
  assert.equal((await call(put)).status,200);
  assert.equal((await call(put,"two")).status,200);
  env.READER_ACCESS.fetch=async()=>Response.json({canDelete:false});
  assert.equal((await call({op:"close"})).status,403);
  env.READER_ACCESS.fetch=async()=>Response.json({canDelete:true});
  assert.equal((await call({op:"close"})).status,200);
  assert.equal((await call({op:"close"})).status,200);
  assert.equal((await call(put)).status,410);
  assert.equal((await call(get)).status,410);
  assert.equal((await call(get,"two")).status,200);
});
test("Shelf caps, expiry and malformed writes",async()=>{
  const {call}=fixture();
  for(const payload of [{id:"bad"},{title:12},{target:"../"},{content:"not gzip"},{content:"X".repeat(chapterLimit+4096)}]){
    assert.equal((await call({...put,...payload})).status,400);
  }
  const s=storage(),now=Date.now();
  for(let i=0;i<50;i++)assert.equal(shelfOp(s,{...put,id:i.toString().padStart(64,"0")},now).status,200);
  assert.equal(shelfOp(s,put,now).status,413);
  const later=now+91*86400000;
  assert.deepEqual((await shelfOp(s,{op:"list"},later).json()).chapters,[]);
  assert.equal(shelfOp(s,put,later).status,200);
  assert.equal(s.sql.exec("SELECT count(*) AS n FROM shelf").toArray()[0].n,1);
});
test("Parallel mixed reader traffic keeps 40 private shelves independent and accepts a single revision",async()=>{
  const {call}=fixture();
  await Promise.all(Array.from({length:40},async(_,i)=>{
    const reader="reader-"+i,title="Series "+i;
    const first=await (await call({...put,title},reader)).json();
    const results=await Promise.all(Array.from({length:4},()=>call({...put,title,expected:first.revision},reader)));
    assert.deepEqual(results.map(r=>r.status).sort(),[200,409,409,409]);
    const {chapters}=await (await call({op:"list"},reader)).json();
    assert.deepEqual(chapters.map(c=>c.title),[title]);
  }));
});
test("Unwrap a sound's emphasis and retry only untranslated lines",()=>{
  const output={translations:[{id:0,text:"*Глоть*"}, {id:1,text:"Wait here!"}]};
  const lines=[{id:0,text:"Gulp."},{id:1,text:"Wait here!"}];
  assert.deepEqual(parseTranslations(output,lines,true,"ru"),["Глоть",null]);
  assert.equal(parseTranslations(output,lines,false,"ru"),null);
});
