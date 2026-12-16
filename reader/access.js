/* An online AI chapter is reserved once per account and UTC day, atomically at the service.
   Changing the OCR settings, edition or translation language reuses its reservation. */
const FerryAccess=(()=>{
  const product="panel_ferry_plus_monthly";
  const endpoint=()=>window.FERRY_WEB_CONFIG?.membershipOrigin+"/v1/membership";
  const account=()=>FerryAccount.profile();
  const watchers=new Set();
  const claims=new Map(),localKeys=new WeakMap();
  let current=null,identity=null,generation=0,sequence=0,applied=0;
  let checking=null,restoring=null,checkout=false,nextRestore=0,lastSync=0;
  const changed=()=>watchers.forEach(fn=>fn());
  const error=code=>Object.assign(Error(code),{code});
  const android=()=>typeof window.PanelHost?.billing==="function";
  const billing=(op,plan)=>FerryDevice.call("billing",{op,product,accountId:plan.accountId});
  function reset(){
    generation++;
    current=null;
    nextRestore=lastSync=0;
    checking=restoring=null;
    checkout=false;
    claims.clear();
    changed();
  }
  function sessionChanged(){
    const profile=account();
    if(profile===identity)return false;
    identity=profile;
    reset();
    if(profile)refresh().catch(()=>{});
    return true;
  }
  async function digest(value){
    const bytes=typeof value==="string"?new TextEncoder().encode(value):value;
    // WKWebView versions that restrict Web Crypto on custom URL schemes can
    // use CryptoKit in the app instead. Each message contains at most one page.
    if(!crypto.subtle&&window.webkit?.messageHandlers?.panel){
      const base64=await new Promise((resolve,reject)=>{
        const reader=new FileReader();
        reader.onload=()=>resolve(reader.result.split(",")[1]);
        reader.onerror=()=>reject(error("MISSING_IMAGE"));
        reader.readAsDataURL(new Blob([bytes]));
      });
      const result=await FerryDevice.call("digest",{base64});
      if(!/^[a-f0-9]{64}$/.test(result?.digest))throw error("UNAVAILABLE");
      return result.digest;
    }
    const hash=await crypto.subtle.digest("SHA-256",bytes);
    return Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,"0")).join("");
  }
  async function chapterKey(doc){
    if(doc.local){
      if(localKeys.has(doc))return localKeys.get(doc);
      // The import's random storage name changes on reimport. Hash one image at
      // a time to keep large CBZ files out of memory and the artwork on device.
      const pages=[];
      for(const row of doc.items){
        if(!row.localImage)continue;
        const blob=await FerryImports.blob(row.localImage);
        if(!blob?.size)throw error("MISSING_IMAGE");
        pages.push(await digest(await blob.arrayBuffer()));
      }
      if(!pages.length)throw error("MISSING_IMAGE");
      const key=await digest("images/"+pages.join("/"));
      localKeys.set(doc,key);
      return key;
    }
    const url=new URL(doc.url);
    for(const key of [...url.searchParams.keys()]){
      if(/^(utm_.+|fbclid|gclid|msclkid)$/i.test(key))url.searchParams.delete(key);
    }
    url.searchParams.sort();
    if(!/^#(?:!|\/)/.test(url.hash))url.hash="";
    return digest(url.href);
  }

  async function send(body,token,signal){
    const url=endpoint();
    if(!/^https:\/\/[a-z0-9.-]+\/v1\/membership$/i.test(url))throw error("UNAVAILABLE");
    const controller=new AbortController();
    const stop=()=>controller.abort();
    signal?.addEventListener("abort",stop,{once:true});
    const timer=setTimeout(stop,body.op==="verify"?45000:18000);
    try{
      const response=await fetch(url,{
        method:"POST",cache:"no-store",credentials:"omit",redirect:"error",referrerPolicy:"no-referrer",
        headers:{"content-type":"application/json",authorization:"Bearer "+token},
        body:JSON.stringify(body),signal:controller.signal
      });
      const result=await response.json();
      if(!response.ok)throw error(result.code||"UNAVAILABLE");
      return result;
    }catch(e){
      if(signal?.aborted)throw error("SIGN_IN");
      if(typeof e.code==="string")throw e;
      throw error("UNAVAILABLE");
    }finally{
      clearTimeout(timer);
      signal?.removeEventListener("abort",stop);
    }
  }
  async function request(body){
    if(!account())throw error("SIGN_IN");
    const epoch=generation,order=++sequence;
    const {token,uid,signal}=await FerryAccount.membershipSession();
    if(!token||signal.aborted||epoch!==generation)throw error("SIGN_IN");
    let response;
    try{response=await send(body,token,signal);}
    catch(e){
      if(epoch===generation&&order>=applied&&e.code==="BLOCKED"){
        applied=order;
        if(current)current={...current,blocked:true,plus:false,billingReady:false,remaining:0};
        changed();
        if(body.op!=="status")refresh(true).catch(()=>{});
      }
      throw e;
    }
    if(response.accountId!==await digest(uid)||typeof response.plus!=="boolean"||typeof response.admin!=="boolean"||
       !Number.isInteger(response.remaining)||response.remaining<0||response.remaining>2||
       response.limit!==2||!Number.isFinite(response.resetsAt))throw error("UNAVAILABLE");
    if(epoch!==generation||signal.aborted)throw error("SIGN_IN");
    if(order>=applied){
      applied=order;
      // The full gift key is only returned to the issuing dialog.
      const {codes,stats,code,allowed,readers,...plan}=response;
      current=plan;
      lastSync=Date.now();
      changed();
    }
    return response;
  }
  function offline(options){
    return (options?.engine==="device"||options?.engine==="portable")&&!options.contextAI&&!options.cloudVision;
  }
  async function claim(doc){
    if(!account())throw error("SIGN_IN");
    const epoch=generation;
    const chapter=await chapterKey(doc);
    if(epoch!==generation)throw error("SIGN_IN");
    if(claims.has(chapter))return claims.get(chapter);
    const task=request({op:"claim",chapter}).then(result=>{
      if(!result.allowed)throw error("DAILY_LIMIT");
      return chapter;
    });
    claims.set(chapter,task);
    try{return await task;}
    finally{if(claims.get(chapter)===task)claims.delete(chapter);}
  }
  async function payment(op){
    const plan=current,epoch=generation;
    if(!plan||(!account()?.verified&&op!=="manage"))throw error("VERIFY_EMAIL");
    if(!android()||(!plan.billingReady&&op!=="manage"))throw error("PLAY_UNAVAILABLE");
    const response=await billing(op,plan);
    if(generation!==epoch)throw error("SIGN_IN");
    if(!response?.ok)throw error(response?.code||"PLAY_UNAVAILABLE");
    if(op==="products"||op==="manage")return response;
    if(!response.purchaseToken)throw error("PLAY_UNAVAILABLE");
    return request({op:"verify",token:response.purchaseToken});
  }
  async function restore(silent=false){
    if(checkout)return;
    if(restoring)return restoring;
    if(silent&&(current?.plus||Date.now()<nextRestore))return;
    if(!android()||!current?.billingReady||!account()?.verified)return;
    nextRestore=Date.now()+60000;
    const task=payment("restore");
    restoring=task;
    try{return await task;}finally{if(restoring===task)restoring=null;}
  }
  async function purchase(){
    if(checkout||restoring)throw error("busy");
    checkout=true;
    const epoch=generation;
    try{
      const plan=await request({op:"status"});
      if(plan.plus)return plan;
      return await payment("purchase");
    }finally{if(generation===epoch)checkout=false;}
  }
  async function refresh(force=false){
    if(!account())return;
    if(checking)return checking;
    if(!force&&current&&lastSync>Date.now()-60000&&Date.now()<current.resetsAt&&
       (!current.expiresAt||Date.now()<current.expiresAt))return current;
    const epoch=generation,previous=current;
    const task=request({op:"status"});
    checking=task;
    try{
      await task;
      if(epoch===generation)restore(true).catch(()=>{});
      return current;
    }catch(e){
      if(epoch===generation&&previous===current){current=null;changed();}
      throw e;
    }finally{if(checking===task)checking=null;}
  }
  window.panelPlayChanged=()=>{nextRestore=0;restore(true).catch(()=>{});};
  return {claim,offline,request,sessionChanged,refresh,restore,purchase,android,chapterKey,digest,
    plan:()=>current,subscribe:fn=>watchers.add(fn),
    async product(){
      if(restoring)await restoring.catch(()=>{});
      return payment("products");
    },
    manage:()=>payment("manage"),
    async protectDeletion(token,uid){
      const result=await send({op:"protectDeletion"},token);
      if(result.canDelete!==true||result.accountId!==await digest(uid))throw error("UNAVAILABLE");
    },
    async remove(token){
      const response=await send({op:"delete"},token);
      if(!response.deleted)throw error("UNAVAILABLE");
      reset();
    }};
})();
