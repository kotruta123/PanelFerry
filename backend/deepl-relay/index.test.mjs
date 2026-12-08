import test from "node:test";
import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
import { exportJWK, generateKeyPair, SignJWT } from "jose";
import relay,{batch,withinQuota} from "./index.mjs";

test("Translation inputs are bounded and mapped to DeepL codes",()=>{
  const entry=batch({from:"ko",to:"en",texts:["넣었다.","뺐다."]});
  assert.equal(entry.payload.target_lang,"EN-US");
  assert.equal(entry.payload.source_lang,"KO");
  assert.equal(entry.count,7);
  assert.equal(batch({from:"zh-Hant",to:"ru",texts:["你好"],context:"對話"}).payload.source_lang,"ZH");
  assert.equal(batch({to:"ru",texts:["😀𠮷"]}).count,2);
  assert.equal(batch({to:"en",texts:Array(12).fill("a".repeat(501))}),null);
  for(const bad of [{to:"ES?"},{to:"ru",from:"https://example.com"},{to:"en",texts:[""]},{to:"en",context:"a".repeat(3501)}])
    assert.equal(batch({texts:["Test"],...bad}),null);
});

test("A reserved batch cannot exceed the lifetime or reader limit",()=>{
  assert.equal(withinQuota(899999,5999,1,900000,6000),true);
  assert.equal(withinQuota(899999,0,2,900000,6000),false);
  assert.equal(withinQuota(0,5999,2,900000,6000),false);
});

test("The public route denies unauthenticated quota use",async()=>{
  const env={FIREBASE_PROJECT:"panel-ferry",DEEPL_KEY:"a-test-placeholder",get QUOTA(){throw Error("Quota must not be reached");}};
  const request=new Request("https://example.workers.dev/translate",{method:"POST",body:'{"to":"en","texts":["a"]}'});
  const result=await relay.fetch(request,env);
  assert.equal(result.status,401);
  assert.ok(!(await result.text()).includes(env.DEEPL_KEY));
});

test("Verified reader requests enforce the quota and preserve source and context on model retry",async t=>{
  if(!globalThis.crypto)globalThis.crypto=webcrypto;
  const {privateKey,publicKey}=await generateKeyPair("RS256"),key={...(await exportJWK(publicKey)),kid:"test"};
  const project="panel-ferry",now=Math.floor(Date.now()/1000);
  const token=verified=>new SignJWT({email_verified:verified,auth_time:now})
    .setProtectedHeader({alg:"RS256",kid:"test"}).setIssuedAt(now).setExpirationTime(now+60)
    .setSubject("reader-a").setAudience(project).setIssuer("https://securetoken.google.com/"+project).sign(privateKey);
  const verified=await token(true),unverified=await token(false);
  const request=authorization=>new Request("https://example.workers.dev/translate",{method:"POST",
    headers:{authorization:"Bearer "+authorization,"content-type":"application/json"},
    body:JSON.stringify({from:"ko",to:"ru",texts:["어디에 갔어요?"],context:"대화"})});
  const calls=[],reservations=[];
  let denied=false,upstream=[];
  t.mock.method(globalThis,"fetch",async(url,options)=>{
    if(new URL(url).hostname==="www.googleapis.com")return Response.json({keys:[key]});
    calls.push({url,options,payload:JSON.parse(options.body)});
    return upstream.shift();
  });
  const env={FIREBASE_PROJECT:project,DEEPL_KEY:"relay-test-key",DEEPL_HOST:"free",QUOTA:{idFromName:name=>name,
    get:()=>({fetch:async(_url,options)=>{
      reservations.push(JSON.parse(options.body));
      return new Response(null,{status:denied?429:204});
    }})}};
  assert.equal((await relay.fetch(request(unverified),env)).status,401);
  assert.deepEqual(reservations,[]);
  denied=true;
  assert.equal((await relay.fetch(request(verified),env)).status,429);
  assert.deepEqual(calls,[]);
  denied=false;
  upstream=[Response.json({translations:[{text:"Куда вы пошли?"}]})];
  let response=await relay.fetch(request(verified),env);
  assert.equal(response.status,200);
  assert.deepEqual(await response.json(),{texts:["Куда вы пошли?"]});
  assert.equal(calls[0].url,"https://api-free.deepl.com/v2/translate");
  assert.deepEqual(calls[0].payload,{text:["어디에 갔어요?"],target_lang:"RU",source_lang:"KO",context:"대화"});
  assert.deepEqual(reservations.at(-1),{uid:"reader-a",count:8});
  const reservationCount=reservations.length;
  upstream=[new Response(null,{status:400}),Response.json({translations:[{text:"  "}]})];
  response=await relay.fetch(request(verified),{...env,DEEPL_HOST:"standard"});
  assert.equal(response.status,502);
  assert.equal(reservations.length,reservationCount+1);
  assert.equal(calls[1].url,"https://api.deepl.com/v2/translate");
  assert.equal(calls[1].options.redirect,"error");
  assert.equal(calls[1].payload.model_type,"prefer_quality_optimized");
  assert.deepEqual(calls[2].payload,calls[0].payload);
  upstream=[new Response(null,{status:400})];
  assert.equal((await relay.fetch(request(verified),env)).status,422);
  upstream=[new Response(null,{status:456})];
  assert.equal((await relay.fetch(request(verified),env)).status,429);
});
