import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import fs from "node:fs";
import {tmpdir} from "node:os";
import path from "node:path";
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

function policySources(html,directive){
  const csp=html.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/)?.[1]||"";
  return csp.split(";").map(value=>value.trim().split(/\s+/)).find(([name])=>name===directive)?.slice(1)||[];
}
function checkFirebasePolicy(html,label){
  const connect=policySources(html,"connect-src");
  for(const endpoint of [auth,refresh,documents]){
    const origin=new URL(endpoint).origin;
    assert.ok(connect.includes(origin),`${label} must explicitly allow ${origin} in connect-src.`);
  }
  return connect;
}
const readerHtml=fs.readFileSync(new URL("../reader/index.html",import.meta.url),"utf8");
checkFirebasePolicy(readerHtml,"Shared reader");
const buildRoot=fs.mkdtempSync(path.join(tmpdir(),"panel-ferry-pages-"));
try{
  for(const folder of ["reader","web","store"]){
    fs.cpSync(new URL(`../${folder}/`,import.meta.url),path.join(buildRoot,folder),{recursive:true});
  }
  // The tester page points to the exact APK version from the Android build.
  fs.mkdirSync(path.join(buildRoot,"android","app"),{recursive:true});
  fs.copyFileSync(new URL("../android/app/build.gradle",import.meta.url),path.join(buildRoot,"android","app","build.gradle"));
  fs.mkdirSync(path.join(buildRoot,"tools"));
  const builder=path.join(buildRoot,"tools","build_pages.mjs");
  fs.copyFileSync(new URL("../tools/build_pages.mjs",import.meta.url),builder);
  execFileSync(process.execPath,[builder]);
  const builtHtml=fs.readFileSync(path.join(buildRoot,"outputs","pages","index.html"),"utf8");
  assert.ok(checkFirebasePolicy(builtHtml,"Pages build").includes("https:"),
    "Pages must allow fetches to CORS-enabled HTTPS sources.");
  assert.ok(policySources(builtHtml,"img-src").includes("https:"),
    "Pages must allow rendering direct HTTPS images.");
  for(const [language,file] of [["en","index.html"],["ru","ru.html"]]){
    const page=folder=>fs.readFileSync(path.join(buildRoot,"outputs","pages",folder,file),"utf8");
    const privacy=page("privacy"),deletion=page("account-deletion"),terms=page("terms");
    const publicPolicy=privacy+deletion;
    assert.doesNotMatch(publicPolicy,/AI Horde|\bHorde\b|Cloudflare|Firebase|Firestore|Supabase|PostgreSQL|MongoDB|DynamoDB|database|база данных|OpenAI|ChatGPT|Anthropic|\bClaude\b|\bGemini\b|Google\s+AI|DeepL|Mistral|Meta\s+AI|Llama|Qwen|DeepSeek|Perplexity|Copilot|Hugging Face|Tesseract|Gemma|OPUS|volunteer|волонт[её]р|добровол/iu,
      "Public privacy pages should describe AI and storage generically without vendor, model, database or volunteer references.");
    assert.match(privacy,language==="en"?/external AI services/:/внешним сервисам ИИ/);
    assert.ok(privacy.includes("90")&&privacy.includes("15-")&&privacy.includes("16"));
    assert.ok(deletion.includes('href="../#account-'+language+'"')&&deletion.includes(language==="en"?"cloud storage":"облачное хранилище"));
    assert.ok(terms.includes("Google Play")&&terms.includes("00:00")&&terms.includes("Panel Ferry Plus"));
    const pages={privacy,"account-deletion":deletion,terms};
    for(const [folder,text] of Object.entries(pages)){
      assert.ok(text.includes('<html lang="'+language+'">')&&text.includes("Panel Ferry"));
      assert.ok(text.includes('href="https://github.com/kotruta123/PanelFerry/issues"'));
      assert.ok(text.includes('href="'+(language==="en"?"ru.html":"index.html")+'"'));
      for(const target of Object.keys(pages)){
        if(target!==folder)assert.ok(text.includes('href="../'+target+'/'+file+'"'),folder+" links to "+target);
      }
      assert.doesNotMatch(text,/\*\*|<script|volunteer|волонт[её]р|TERMS-DRAFT|\[Legal name|\[Date\]/iu);
    }
  }
}finally{
  fs.rmSync(buildRoot,{recursive:true,force:true,maxRetries:5});
}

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
console.log("Shared and deployed CSP, browser account endpoint restrictions, Firebase request formats and session clearing passed.");
