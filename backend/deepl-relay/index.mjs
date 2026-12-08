import { createRemoteJWKSet, jwtVerify } from "jose";

const signingKeys=createRemoteJWKSet(new URL("https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com"));
const targetCodes=new Set("EN-US RU RO ES FR DE IT PT-PT UK PL TR AR JA KO ZH-HANS ZH-HANT VI TH ID HI".split(" "));
const freeHost="https://api-free.deepl.com",standardHost="https://api.deepl.com";
const cors={"access-control-allow-origin":"*","access-control-allow-methods":"POST, OPTIONS",
  "access-control-allow-headers":"authorization, content-type","cache-control":"no-store"};
const json=(status,value)=>Response.json(value,{status,headers:cors});

async function user(request,project){
  const token=request.headers.get("authorization");
  if(!project||!token?.startsWith("Bearer ")||token.length>5000)return null;
  try{
    const {payload}=await jwtVerify(token.slice(7),signingKeys,{algorithms:["RS256"],issuer:"https://securetoken.google.com/"+project,
      audience:project,maxTokenAge:"1h",requiredClaims:["exp","iat","sub","auth_time"]});
    if(payload.email_verified===true&&typeof payload.sub==="string"&&payload.sub.length>0&&payload.sub.length<=128&&
        Number.isSafeInteger(payload.auth_time)&&payload.auth_time>0&&payload.auth_time<=Date.now()/1000)return payload.sub;
  }catch{}
  return null;
}

async function load(request){
  const input=request.body?.getReader();
  if(!input)return null;
  const decoder=new TextDecoder();
  let size=0,text="";
  try{
    while(true){
      const {done,value}=await input.read();
      if(done)break;
      size+=value.byteLength;
      if(size>32000){await input.cancel();return null;}
      text+=decoder.decode(value,{stream:true});
    }
    return batch(JSON.parse(text+decoder.decode()));
  }catch{return null;}
}

export function batch(value){
  const {from="",to="",texts,context=""}=value||{};
  if(typeof from!=="string"||typeof to!=="string"||typeof context!=="string"||context.length>3500||!Array.isArray(texts)||
    !texts.length||texts.length>12||texts.some(s=>typeof s!=="string"||!s.trim()||s.length>700))return null;
  const target=to==="en"?"EN-US":to==="pt"?"PT-PT":to.toUpperCase();
  const source=from.toUpperCase().replace(/^ZH-(HANS|HANT)$/,"ZH");
  if(!targetCodes.has(target)||source&&!/^[A-Z]{2,3}$/.test(source))return null;
  const count=texts.reduce((n,s)=>n+Array.from(s).length,0);
  if(count>6000)return null;
  const payload={text:texts,target_lang:target};
  if(source)payload.source_lang=source;
  if(context)payload.context=context;
  return {count,payload};
}

function translationHost(env){
  if(!env.DEEPL_KEY)return "";
  switch(env.DEEPL_HOST||"auto"){
    case "auto":return env.DEEPL_KEY.endsWith(":fx")?freeHost:standardHost;
    case "free":return freeHost;
    case "standard":return standardHost;
    default:return "";
  }
}

export function withinQuota(total,today,count,allLimit,dayLimit){
  return [total,today,count,allLimit,dayLimit].every(n=>Number.isSafeInteger(n)&&n>=0)&&count>0&&total+count<=allLimit&&today+count<=dayLimit;
}

export class TranslationQuota {
  constructor(state,env){
    this.storage=state.storage;this.env=env;
    this.storage.sql.exec("CREATE TABLE IF NOT EXISTS usage (month_day TEXT, reader TEXT, count INTEGER NOT NULL, PRIMARY KEY(month_day, reader))");
  }
  async fetch(request){
    const {uid,count}=await request.json(),day=new Date().toISOString().slice(0,10);
    const sql=this.storage.sql;
    const ok=this.storage.transactionSync(()=>{
      const total=sql.exec("SELECT count FROM usage WHERE month_day='' AND reader=''").toArray()[0]?.count||0;
      const used=sql.exec("SELECT count FROM usage WHERE month_day=? AND reader=?",day,uid).toArray()[0]?.count||0;
      if(!withinQuota(total,used,count,Number(this.env.TOTAL_CHARACTERS),Number(this.env.DAILY_CHARACTERS)))return false;
      sql.exec("DELETE FROM usage WHERE month_day<>'' AND month_day<?",day);
      sql.exec("INSERT INTO usage VALUES ('','',?) ON CONFLICT DO UPDATE SET count=excluded.count",total+count);
      sql.exec("INSERT INTO usage VALUES (?,?,?) ON CONFLICT DO UPDATE SET count=excluded.count",day,uid,used+count);
      return true;
    });
    return new Response(null,{status:ok?204:429});
  }
}

export default { async fetch(request,env){
  if(new URL(request.url).pathname!=="/translate")return json(404,{error:"Unknown endpoint."});
  if(request.method==="OPTIONS")return new Response(null,{status:204,headers:cors});
  if(request.method!=="POST")return json(405,{error:"Use POST."});
  const server=translationHost(env);
  if(!server)return json(503,{error:"Shared DeepL is unavailable."});
  const uid=await user(request,env.FIREBASE_PROJECT);
  if(!uid)return json(401,{error:"Sign in to a verified Panel Ferry account."});
  const entry=await load(request);
  if(!entry)return json(400,{error:"The translation request is invalid."});
  try{
    const quota=env.QUOTA.get(env.QUOTA.idFromName("translation"));
    const reserved=await quota.fetch("https://quota.internal/reserve",{method:"POST",body:JSON.stringify({uid,count:entry.count})});
    if(reserved.status===429)return json(429,{error:"Shared DeepL quota reached. Use Automatic or connect a personal key."});
    if(reserved.status!==204)return json(503,{error:"Shared DeepL is unavailable."});
    if(server===standardHost)entry.payload.model_type="prefer_quality_optimized";
    const submit=()=>fetch(server+"/v2/translate",{method:"POST",redirect:"error",signal:AbortSignal.timeout(18000),
      headers:{"content-type":"application/json",authorization:"DeepL-Auth-Key "+env.DEEPL_KEY},
      body:JSON.stringify(entry.payload)});
    let result=await submit();
    if(result.status===400&&entry.payload.model_type){
      await result.body?.cancel();delete entry.payload.model_type;
      result=await submit();
    }
    if(!result.ok){
      await result.body?.cancel();
      if(result.status===400)return json(422,{error:"Shared DeepL could not translate this language or passage."});
      return json(result.status===456||result.status===429?429:502,{error:"Shared DeepL is temporarily unavailable."});
    }
    const response=(await result.json()).translations;
    if(!Array.isArray(response)||response.length!==entry.payload.text.length||response.some(r=>typeof r?.text!=="string"||!r.text.trim()||r.text.length>9000))
      return json(502,{error:"DeepL returned incomplete translations."});
    return json(200,{texts:response.map(r=>r.text)});
  }catch{
    return json(502,{error:"Shared DeepL could not be reached."});
  }
}};
