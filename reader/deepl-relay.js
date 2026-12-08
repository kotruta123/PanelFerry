/* Set this to the HTTPS origin of the deployed relay. The key stays on the relay. */
const FerryRelay=(()=>{
  const origin="";
  const available=()=>!!origin&&FerryAccount.profile()?.verified===true;
  async function translate(payload){
    if(!available())return {error:"Shared DeepL is unavailable.",status:401};
    let timer;
    try{
      const token=await FerryAccount.relayToken();
      if(!token)return {error:"Sign in again to use shared DeepL.",status:401};
      const controller=new AbortController();
      timer=setTimeout(()=>controller.abort(),42000);
      const response=await fetch(origin+"/translate",{method:"POST",redirect:"error",signal:controller.signal,
        headers:{"content-type":"application/json",authorization:"Bearer "+token},body:JSON.stringify(payload)});
      const result=await response.json().catch(()=>null);
      if(!response.ok)return {error:result?.error||"Shared DeepL is temporarily unavailable.",status:response.status};
      if(Array.isArray(result?.texts))return {texts:result.texts,status:response.status};
      return {error:"Shared DeepL returned an incomplete batch.",status:502};
    }catch{
      return {error:"Shared DeepL could not be reached.",status:0};
    }finally{clearTimeout(timer);}
  }
  return {available,translate};
})();
