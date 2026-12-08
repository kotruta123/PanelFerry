import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const requests=[],session=new Map();
const env=vm.createContext({
  URL,AbortSignal,FerryFirebase:{projectId:"panel-ferry",apiKey:"public-test-key"},
  FerryData:{
    async read(store,keys){assert.equal(store,"session");return keys.map(key=>session.get(key));},
    async write(store,rows){assert.equal(store,"session");for(const [key,value] of rows)value?session.set(key,value):session.delete(key);return true;}
  },
  async fetch(url,options){requests.push({url,options});return new Response("{}",{status:200});}
});
const source=fs.readFileSync(new URL("../reader/web-account.js",import.meta.url),"utf8");
const account=vm.runInContext(source+"\nFerryWebAccount",env);
const send=(url,method="POST",bearer="")=>account.handle({op:"request",url,method,bearer,body:method==="POST"?"{}":""});
const auth="https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=public-test-key";
const refresh="https://securetoken.googleapis.com/v1/token?key=public-test-key";
const documents="https://firestore.googleapis.com/v1/projects/panel-ferry/databases/(default)/documents";
assert.equal((await send(auth)).status,200);
assert.equal((await send(refresh)).status,200);
assert.equal(requests[1].options.headers["Content-Type"],"application/x-www-form-urlencoded");
assert.equal((await send(documents+"/readerSync/fixture","GET","id-token")).status,200);
assert.equal((await send(documents+":commit","POST","id-token")).status,200);
assert.ok(requests.every(({options})=>options.redirect==="error"&&options.credentials==="omit"));
assert.equal((await send(auth.replace("identitytoolkit.googleapis.com","fixture.invalid"))).status,0);
assert.equal((await send(auth+"&key=other")).status,0);
assert.equal((await send(documents+"/readerSync/fixture","GET")).status,0);
assert.equal((await send(documents.replace("panel-ferry","other-project")+":commit","POST","id-token")).status,0);
assert.equal((await send(auth,"POST","id-token")).status,0);
assert.equal(requests.length,4,"Disallowed calls never reach fetch.");
assert.equal((await account.handle({op:"write",token:"refresh-token"})).stored,true);
assert.equal((await account.handle({op:"read"})).token,"refresh-token");
assert.equal((await account.handle({op:"clear"})).stored,true);
assert.equal((await account.handle({op:"read"})).token,"");
console.log("Browser account endpoint restrictions, Firebase request formats and session clearing passed.");
