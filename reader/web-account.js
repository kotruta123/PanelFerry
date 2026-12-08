/* Browser transport for the same Firebase project and account protocol used by mobile. */
const FerryWebAccount=(()=>{
  const storageKey="firebase-browser-refresh";
  function endpoint(payload){
    let url;
    try{url=new URL(payload.url);}catch{return null;}
    if(url.protocol!=="https:"||url.username||url.password||url.port||url.hash)return null;
    const {hostname,pathname,searchParams}=url;
    const project="/v1/projects/"+FerryFirebase.projectId+"/databases/(default)/documents";
    const allowedAuth=hostname==="identitytoolkit.googleapis.com"&&
      /^\/v1\/accounts:(signUp|signInWithPassword|lookup|sendOobCode|delete)$/.test(pathname);
    const refresh=hostname==="securetoken.googleapis.com"&&pathname==="/v1/token";
    if(allowedAuth||refresh){
      if(payload.method!=="POST"||searchParams.size!==1||searchParams.get("key")!==FerryFirebase.apiKey||payload.bearer)return null;
      return {url,type:refresh?"application/x-www-form-urlencoded":"application/json"};
    }
    if(hostname!=="firestore.googleapis.com"||url.search||!payload.bearer)return null;
    const read=payload.method==="GET"&&pathname.startsWith(project+"/")&&
      /^\/(readerSync|readerOwners)\/[^/]+$/.test(pathname.slice(project.length));
    if(!read&&(payload.method!=="POST"||pathname!==project+":commit"))return null;
    return {url,type:"application/json"};
  }
  async function handle(payload){
    if(payload.op==="read")return {token:(await FerryData.read("session",[storageKey]))[0]||""};
    if(payload.op==="write"&&typeof payload.token==="string"&&payload.token.length<8192)
      return {stored:await FerryData.write("session",[[storageKey,payload.token]])};
    if(payload.op==="clear")return {stored:await FerryData.write("session",[[storageKey,null]])};
    if(payload.op!=="request"||typeof payload.body!=="string"||payload.body.length>525000)return {status:0};
    const target=endpoint(payload);
    if(!target)return {status:0};
    const {method,bearer,body}=payload;
    const headers=method==="POST"?{"Content-Type":target.type}:{};
    if(bearer)headers.Authorization="Bearer "+bearer;
    try{
      const result=await fetch(target.url,{method,headers,body:method==="POST"?body:undefined,redirect:"error",
        credentials:"omit",cache:"no-store",signal:AbortSignal.timeout(20000)});
      return {status:result.status,body:await result.text()};
    }catch{return {status:0};}
  }
  return {handle};
})();
