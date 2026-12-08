/* Context AI sends recognized text and its neighboring dialogue after the reader opts in. */
const FerryCloudAI=(()=>{
  function origin(){
    try{
      const url=new URL(window.FERRY_WEB_CONFIG?.aiOrigin);
      return url.protocol==="https:"&&!url.username&&!url.password&&url.pathname==="/"&&!url.search&&!url.hash?url.origin:"";
    }catch{return "";}
  }
  const configured=()=>!!origin();
  const available=()=>configured()&&FerryAccount.profile()?.verified===true;
  async function translate({from,to,texts,context,dialogue}){
    if(!available())return {status:401,error:"Sign in to a verified account to use Context AI."};
    let timer;
    try{
      const token=await FerryAccount.relayToken();
      if(!token)return {status:401,error:"Sign in again to use Context AI."};
      const controller=new AbortController();
      timer=setTimeout(()=>controller.abort(),35000);
      const response=await fetch(origin()+"/v1/translate",{method:"POST",redirect:"error",signal:controller.signal,
        headers:{"content-type":"application/json",authorization:"Bearer "+token},
        body:JSON.stringify({from,to,texts,context,dialogue})});
      const result=await response.json().catch(()=>null);
      if(!response.ok)return {status:response.status,error:result?.error||"Context AI is unavailable."};
      if(!Array.isArray(result?.texts)||result.texts.length!==texts.length||result.texts.some(value=>typeof value!=="string"))
        return {status:422,error:"Context AI returned an incomplete translation."};
      return {status:response.status,texts:result.texts};
    }catch{
      return {status:0,error:"Context AI could not be reached."};
    }finally{clearTimeout(timer);}
  }
  return {configured,available,translate};
})();
