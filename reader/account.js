/* Firebase Authentication and private, versioned reading metadata synchronization. */
const FerryAccount=(()=>{
  const {projectId,apiKey}=FerryFirebase;
  const configured=/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(projectId)&&/^AIza[A-Za-z0-9_-]{25,}$/.test(apiKey);
  const firestore="https://firestore.googleapis.com/v1/projects/"+projectId+"/databases/(default)/documents";
  const documentRoot="projects/"+projectId+"/databases/(default)/documents/readerSync/";
  let user=null,active=null,storeId="",pending=0,sameReader=true,inflight=null,renewing=null,timer,storage=Promise.resolve(),epoch=0;
  let status="Guest",prefsStore=Object.create(null),events=null;
  const statusText={
    INVALID_LOGIN_CREDENTIALS:"The email or password was not accepted.",
    INVALID_PASSWORD:"The email or password was not accepted.",
    EMAIL_NOT_FOUND:"The email or password was not accepted.",
    EMAIL_EXISTS:"This email is already registered. Sign in or reset your password.",
    INVALID_EMAIL:"Enter a valid email address.",
    WEAK_PASSWORD:"Choose a stronger password.",
    TOO_MANY_ATTEMPTS_TRY_LATER:"Please wait before trying again.",
    RESET_PASSWORD_EXCEED_LIMIT:"Password reset is temporarily limited. Try again later.",
    USER_DISABLED:"This account has been disabled."
  };
  function show(message){status=message;events?.changed();}
  // Keep the address inside the sign-in module. The reader only needs to
  // distinguish changes to the signed-in account and its verification state.
  const profile=()=>user?.profile||null;
  // Keep the ID token in memory. An outstanding request belongs to one login.
  async function membershipSession(){
    const signal=await aiSession();
    return {signal,token:active?.token,uid:user?.uid};
  }
  let aiLifetime;
  // AI Horde is a public service. Authorize the reader locally and give
  // the request a cancellation signal, never the reader's Firebase token.
  async function aiSession(){
    const stamp=epoch;
    if(!user||!active)throw Error("Sign in to Panel Ferry to use online AI.");
    try{await refresh();}
    catch(error){
      if(stamp===epoch&&["TOKEN_EXPIRED","INVALID_REFRESH_TOKEN","USER_NOT_FOUND","USER_DISABLED"].includes(error.code)){
        await signOut().catch(()=>{});
      }
      throw error;
    }
    if(stamp!==epoch||!user||!active||active.until<=clock())throw Error("Sign in again to use online AI.");
    aiLifetime??=new AbortController();
    return aiLifetime.signal;
  }
  async function send(url,method,body="",bearer=""){
    const r=await FerryDevice.call("account",{op:"request",url,method,bearer,body});
    if(!r.status)throw Object.assign(Error("Firebase is unreachable. Your progress is saved on this device."),{code:"OFFLINE"});
    let data;try{data=JSON.parse(r.body||"{}");}catch{throw Error("Firebase returned an unreadable response.");}
    if(r.status>=200&&r.status<300)return data;
    const code=String(data.error?.message||"").split(" : ")[0],type=data.error?.status||code;
    const err=statusText[code]||(r.status===429?"The cloud quota is temporarily full. Try again later.":
      r.status===403?"Firebase denied this request. Check that your account is verified.":"The cloud request could not be completed.");
    throw Object.assign(Error(err),{code,type,status:r.status});
  }
  const auth=(op,data)=>send("https://identitytoolkit.googleapis.com/v1/accounts:"+op+"?key="+apiKey,"POST",JSON.stringify(data));
  const store=(op,token="")=>FerryDevice.call("account",{op,token});
  const clock=()=>Date.now();
  function readState(raw){
    if(!raw||typeof raw!=="object")return Object.create(null);
    const out=Object.create(null);
    for(const [key,entry] of Object.entries(raw)){
      if(key.length>740||!/^(prefs|follow:|read:)/.test(key)||!Array.isArray(entry)||entry.length!==2||
        !Number.isSafeInteger(entry[0])||entry[0]<0||entry[0]>clock()+24*3600000)continue;
      out[key]=entry;
    }
    return out;
  }
  function merge(remote,local){
    const merged=readState(remote);
    for(const [key,value] of Object.entries(readState(local)))if(!merged[key]||value[0]>merged[key][0])merged[key]=value;
    const saved=Object.entries(merged).sort((a,b)=>b[1][0]-a[1][0]),result=Object.create(null);
    let marks=0,series=0;
    for(const [key,value] of saved){
      if(key==="prefs"||(key.startsWith("read:")&&marks++<100)||(key.startsWith("follow:")&&series++<125))result[key]=value;
    }
    return result;
  }
  const entries=()=>Object.entries(prefsStore).map(([k,v])=>[k,v[1]]);
  function preserve(){
    const key=storeId,value=merge({},prefsStore);if(!key)return Promise.resolve();
    storage=storage.catch(()=>{}).then(()=>FerryData.write("session",[[key,value]]));return storage;
  }
  function queue(key,value){
    if(!user?.verified||!storeId)return;
    if(JSON.stringify(prefsStore[key]?.[1])===JSON.stringify(value))return;
    prefsStore=merge(prefsStore,{[key]:[Math.max(clock(),(prefsStore[key]?.[0]||0)+1),value]});
    pending++;preserve();clearTimeout(timer);timer=setTimeout(sync,4500);
  }
  async function assign(response,stamp){
    if(stamp!==epoch)return;
    const uid=response.localId||response.user_id,refresh=response.refreshToken||response.refresh_token;
    const token=response.idToken||response.id_token;
    if(!uid||!token||!refresh)throw Error("Firebase did not return a session.");
    const lookup=await auth("lookup",{idToken:token});
    if(stamp!==epoch)return;
    const row=lookup.users?.[0];if(!row||row.localId!==uid)throw Error("Firebase could not confirm this account.");
    if(user&&user.uid!==uid){aiLifetime?.abort();aiLifetime=null;}
    active={token,refresh,until:clock()+1000*Number(response.expiresIn||response.expires_in||3600)};
    const verified=row.emailVerified===true;
    const same=user?.uid===uid&&user.email===row.email&&user.verified===verified;
    user={uid,email:row.email,verified,profile:same?user.profile:Object.freeze({verified})};
    await store("write",refresh);if(stamp!==epoch)return;
    if(user.verified&&storeId!=="cloud-sync:"+uid){
      storeId="cloud-sync:"+uid;
      const [cache,prior]=await FerryData.read("session",[storeId,"cloud-bound-account"]);
      if(stamp!==epoch)return;
      sameReader=!prior||prior===uid;
      await FerryData.write("session",[["cloud-bound-account",uid]]);
      prefsStore=merge({},cache);
    }
    show(user.verified?"Ready to sync":"Verify your email to enable sync");
  }
  async function refresh(force=false){
    if(active&&!force&&active.until>clock()+90000)return;
    if(renewing)return renewing;
    const stamp=epoch;
    const task=(async()=>{
      const token=active?.refresh||(await store("read")).token;
      if(stamp!==epoch||!token)return;
      const result=await send("https://securetoken.googleapis.com/v1/token?key="+apiKey,"POST",new URLSearchParams({grant_type:"refresh_token",refresh_token:token}).toString());
      await assign(result,stamp);
    })();
    renewing=task;
    try{await task;}finally{if(renewing===task)renewing=null;}
  }
  async function remote(uid,token){
    try{const d=await send(firestore+"/readerSync/"+encodeURIComponent(uid),"GET","",token);
      if(d.fields?.closed?.booleanValue===true)return {closed:true,time:d.updateTime};
      let state;try{state=JSON.parse(d.fields?.data?.stringValue||"{}");}catch{throw Error("Saved cloud reading data could not be parsed.");}
      return {state:readState(state),time:d.updateTime};
    }catch(e){if(e.status===404)return {state:Object.create(null)};throw e;}
  }
  async function commit(uid,token,before,state,closed=false){
    const json=closed?"":JSON.stringify(state);
    if(json.length>170000||new TextEncoder().encode(json).length>500000)throw Error("This reading library exceeds the cloud sync size limit.");
    const data={writes:[{
      update:{name:documentRoot+uid,fields:{version:{integerValue:"1"},closed:{booleanValue:closed},data:{stringValue:json}}},
      currentDocument:before.time?{updateTime:before.time}:{exists:false}
    }]};
    return send(firestore+":commit","POST",JSON.stringify(data),token);
  }
  async function sync(){
    if(!configured||!user?.verified||inflight)return inflight;
    clearTimeout(timer);
    const stamp=epoch,uid=user.uid;let more=false,success=false;
    const task=(async()=>{
      try{
        await refresh();if(stamp!==epoch)return;
        for(let attempt=0;attempt<3;attempt++){
          const token=active.token,before=await remote(uid,token);
          if(stamp!==epoch)return;
          if(before.closed){show("This cloud account is being deleted. Sign in again to finish deletion.");return;}
          const revision=pending,local=merge({},prefsStore);
          if(!before.time&&!Object.keys(local).length&&sameReader){
            for(const [key,value] of events?.collect()||[])local[key]=[clock(),value];
          }
          const next=merge(before.state,local);
          try{if(!before.time||Object.keys(next).some(key=>JSON.stringify(next[key])!==JSON.stringify(before.state[key])))await commit(uid,token,before,next);}
          catch(e){if(["FAILED_PRECONDITION","ABORTED","ALREADY_EXISTS"].includes(e.type)||e.status===409||e.status===412)continue;throw e;}
          if(stamp!==epoch)return;
          prefsStore=merge(next,prefsStore);more=revision!==pending;await preserve();if(stamp!==epoch)return;
          events?.apply(entries());success=true;show("Synced just now");return;
        }
        show("Another device updated this library. Sync will retry.");
      }catch(e){if(stamp===epoch)show(e.message);}
    })();
    inflight=task;
    try{await task;}finally{
      if(inflight===task)inflight=null;
      if(stamp===epoch&&success&&more){clearTimeout(timer);timer=setTimeout(sync,4500);}
    }
  }
  async function enter(email,password,create=false){
    const stamp=++epoch;const result=await auth(create?"signUp":"signInWithPassword",{email:email.trim(),password,returnSecureToken:true});
    await assign(result,stamp);if(stamp!==epoch)return;
    if(create){await verifyMail();return;}
    if(user.verified)sync();
  }
  async function verifyMail(){
    await refresh();if(!active)throw Error("Sign in first to send a verification email.");
    await auth("sendOobCode",{requestType:"VERIFY_EMAIL",idToken:active.token});show("Verification email sent");
  }
  async function reset(email){
    try{await auth("sendOobCode",{requestType:"PASSWORD_RESET",email:email.trim()});}
    catch(e){if(e.code!=="EMAIL_NOT_FOUND")throw e;}
  }
  async function signOut(){
    ++epoch;clearTimeout(timer);user=null;active=null;renewing=null;inflight=null;storeId="";prefsStore=Object.create(null);
    aiLifetime?.abort();aiLifetime=null;
    const r=await store("clear");events?.apply([]);show("Guest");
    if(!r.stored)throw Error("This device could not clear its saved Firebase session.");
  }
  async function removeAccount(password){
    if(!user)throw Error("Sign in before deleting your account.");
    const email=user.email,uid=user.uid;const stamp=++epoch;clearTimeout(timer);
    const r=await auth("signInWithPassword",{email,password,returnSecureToken:true});
    if(r.localId!==uid||stamp!==epoch)throw Error("The reauthentication session ended.");
    // Prove the account is deletable before closing sync or removing any data.
    await events.protectDeletion(r.idToken,uid);
    if(stamp!==epoch)throw Error("The reauthentication session ended.");
    if(user.verified){
      await events.closeChapters?.(r.idToken);
      if(stamp!==epoch)throw Error("The reauthentication session ended.");
      let closed=false;
      for(let n=0;n<3;n++){
        const doc=await remote(uid,r.idToken);
        if(doc.closed){closed=true;break;}
        try{await commit(uid,r.idToken,doc,{},true);closed=true;break;}
        catch(e){if(!["FAILED_PRECONDITION","ABORTED","ALREADY_EXISTS"].includes(e.type)&&e.status!==409&&e.status!==412)throw e;}
      }
      if(!closed)throw Error("Couldn’t close sync. Please retry.");
    }
    if(stamp!==epoch)throw Error("The reauthentication session ended.");
    await events.removeMembership(r.idToken);
    if(stamp!==epoch)throw Error("The reauthentication session ended.");
    await auth("delete",{idToken:r.idToken});
    const key=storeId;await storage;if(key)await FerryData.write("session",[[key,null]]);
    await signOut();
  }
  async function boot(){
    if(!configured)return;
    try{await refresh(true);if(user?.verified)await sync();}
    catch(e){if(["TOKEN_EXPIRED","INVALID_REFRESH_TOKEN","USER_NOT_FOUND","USER_DISABLED"].includes(e.code))await signOut().catch(()=>{});else show(e.message);}
  }
  let lastForeground=0;
  async function foreground(){
    if(document.hidden||!configured||clock()-lastForeground<60000)return;
    lastForeground=clock();if(user?.verified)await sync();else if(!user)await boot();
  }
  return {configured,profile,aiSession,membershipSession,status:()=>status,connect:hooks=>{events=hooks;boot();},queue,sync,enter,verifyMail,reset,signOut,removeAccount,foreground,
    localNamespace:()=>user?.verified?storeId:"",
    async relayToken(){const stamp=epoch;if(!user?.verified)return "";await refresh();return stamp===epoch&&user?.verified?active?.token||"":"";},
    async check(){await refresh(true);if(user?.verified)await sync();else show("Verify your email to enable sync");}};
})();
