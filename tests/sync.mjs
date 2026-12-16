import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
const source=fs.readFileSync(new URL("../reader/account.js",import.meta.url),"utf8");
const memory=new Map();
let saved,closed=false,updates=0,conflict=true,removed=false,deleted=false,roles=0,verification=0,headers=[];
function host(kind,req){
  assert.equal(kind,"account");
  if(req.op==="read")return {token:saved};
  if(req.op==="write"){saved=req.token;return {stored:true};}
  if(req.op==="clear"){saved=null;return {stored:true};}
  const url=new URL(req.url),body=req.body&&url.hostname!=="securetoken.googleapis.com"?JSON.parse(req.body):{};
  headers.push({host:url.hostname,bearer:req.bearer,method:req.method});
  const ok=(body,status=200)=>({body:JSON.stringify(body),status});
  if(url.hostname==="securetoken.googleapis.com")return ok({user_id:"reader-a",id_token:"jwt",refresh_token:"refresh",expires_in:3600});
  if(url.pathname.endsWith(":signInWithPassword"))return ok({localId:"reader-a",email:"fixture@example.invalid",idToken:"jwt",refreshToken:"refresh",expiresIn:3600});
  if(url.pathname.endsWith(":lookup"))return ok({users:[{localId:"reader-a",email:"fixture@example.invalid",emailVerified:true}]});
  if(url.pathname.endsWith(":sendOobCode")){verification++;return ok({});}
  if(url.pathname.endsWith(":delete")){assert.ok(closed&&removed);deleted=true;return ok({});}
  if(url.pathname.includes("readerOwners/")){roles++;return ok({fields:{enabled:{booleanValue:true}}});}
  if(url.pathname.endsWith(":commit")){
    assert.equal(body.writes.length,1);
    const {update,currentDocument}=body.writes[0];
    assert.equal(update.name,"projects/test-project/databases/(default)/documents/readerSync/reader-a");
    if(conflict){conflict=false;memory.set("remote",{fields:{data:{stringValue:JSON.stringify({"follow:https://publisher.invalid/series":[Date.now(),true]})},closed:{booleanValue:false}},updateTime:"t1"});return ok({error:{status:"ALREADY_EXISTS"}},409);}
    assert.equal(currentDocument.updateTime,memory.get("remote")?.updateTime);
    closed=update.fields.closed.booleanValue;memory.set("remote",{fields:update.fields,updateTime:"t"+(++updates+1)});return ok({writeResults:[{}]});
  }
  const doc=memory.get("remote");return doc?ok(doc):ok({error:{status:"NOT_FOUND"}},404);
}
const env=vm.createContext({URL,URLSearchParams,Date,TextEncoder,AbortController,document:{hidden:false},setTimeout,clearTimeout,
 FerryFirebase:{projectId:"test-project",apiKey:"AIza"+"a".repeat(35)},FerryDevice:{call:async(...args)=>host(...args)},
 FerryData:{read:async(_,keys)=>keys.map(k=>memory.get(k)),write:async(_,rows)=>rows.forEach(([k,v])=>v==null?memory.delete(k):memory.set(k,JSON.parse(JSON.stringify(v))))}});
const account=vm.runInContext(source+"\nFerryAccount",env);
let rendered=[];
let protect=true,failClose=true,chapterPurge=false;
account.connect({protectDeletion:(token,uid)=>{
  assert.equal(token,"jwt");assert.equal(uid,"reader-a");
  if(protect)throw Error("ADMIN_PROTECTED");
},closeChapters:token=>{
  assert.equal(token,"jwt");assert.equal(protect,false);
  if(failClose)throw Error("CLOUD_UNAVAILABLE");
  chapterPurge=true;
},removeMembership:token=>{
  assert.ok(chapterPurge&&closed);
  assert.equal(token,"jwt");removed=true;
},collect:()=>[["prefs",{target:"en",theme:"paper"}]],apply:entries=>rendered=entries,changed:()=>{}});
await assert.rejects(account.aiSession(),/Sign in/);
await account.enter("fixture@example.invalid","test fixture");
const lifetime=await account.aiSession();
assert.equal(lifetime.aborted,false);
await account.sync();
assert.equal(roles,0);assert.equal(account.profile().owner,undefined);
const profile=account.profile();
assert.equal(profile.email,undefined);
assert.ok(Object.isFrozen(profile));
await account.check();
assert.equal(account.profile(),profile);
assert.ok(rendered.some(([key,val])=>key.startsWith("follow:")&&val));
account.queue("prefs",{target:"ru"});await account.sync();
assert.equal(JSON.parse(memory.get("remote").fields.data.stringValue).prefs[1].target,"ru");
await account.verifyMail();assert.equal(verification,1);
assert.ok(headers.filter(h=>h.host==="firestore.googleapis.com").every(h=>h.bearer==="jwt"));
await assert.rejects(account.removeAccount("test fixture"),/ADMIN_PROTECTED/);
assert.ok(!closed&&!removed&&!deleted&&account.profile());
protect=false;
await assert.rejects(account.removeAccount("test fixture"),/CLOUD_UNAVAILABLE/);
assert.ok(!closed&&!removed&&!deleted&&account.profile());
failClose=false;
await account.removeAccount("test fixture");assert.ok(deleted);assert.equal(account.profile(),null);assert.equal(saved,null);
assert.equal(account.localNamespace(),"");
assert.equal(lifetime.aborted,true);
await assert.rejects(account.aiSession(),/Sign in/);
assert.equal(memory.get("remote").fields.data.stringValue,"");
console.log("Firebase REST plumbing, membership removal, conflicting writes, merge, token clearing and account removal passed with a deterministic service fixture.");
