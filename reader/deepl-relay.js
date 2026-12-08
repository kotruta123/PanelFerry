/* Set this to the HTTPS origin of the deployed relay. The key stays on the relay. */
const FerryRelay=(()=>{
  const origin="";
  const available=()=>!!origin&&FerryAccount.profile()?.verified===true;
  async function translate(payload){
    if(!available())return {error:"Shared DeepL is unavailable.",status:401};
    try{
      const token=await FerryAccount.relayToken();
      if(!token)return {error:"Sign in again to use shared DeepL.",status:401};
      const response=await fetch(origin+"/translate",{method:"POST",redirect:"error",signal:AbortSignal.timeout(24000),
        headers:{"content-type":"application/json",authorization:"Bearer "+token},body:JSON.stringify(payload)});
      const result=await response.json();
      return {...result,status:response.status};
    }catch{
      return {error:"Shared DeepL could not be reached."};
    }
  }
  return {available,translate};
})();
