import test from "node:test";
import assert from "node:assert/strict";
import relay,{batch,withinQuota} from "./index.mjs";

test("Translation inputs are bounded and mapped to DeepL codes",()=>{
  const entry=batch({from:"ko",to:"en",texts:["넣었다.","뺐다."]});
  assert.equal(entry.payload.target_lang,"EN-US");
  assert.equal(entry.payload.source_lang,"KO");
  assert.equal(entry.count,7);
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
