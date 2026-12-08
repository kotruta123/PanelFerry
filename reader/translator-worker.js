importScripts("model-data.js","pieces.js","model-store.js","marian.js");
let current="",model=null;
self.onmessage=async({data})=>{
  const {op,pair,id,texts}=data;
  try{
    if(op==="status"){postMessage({id,installed:!!await readPack(prefix(pair)+"ready")});return;}
    if(op==="delete"){if(current===pair){current="";model=null;}await deletePack(pair);postMessage({id,removed:true});return;}
    if(current!==pair||!model){
      model=null;current="";
      const manifest=await downloadPack(pair,(done,total)=>postMessage({id,phase:"Downloading "+pair+" language pack",done,total,bytes:true}));
      postMessage({id,phase:"Opening "+pair+" language pack"});
      const next=new Marian();await next.load(pair,manifest);model=next;current=pair;
    }
    const out=[];for(const s of texts){const text=model.translate(s,{pair,target:data.target,quality:data.quality});out.push(text);postMessage({id,part:out.length-1,text,phase:"Translating on this device",done:out.length,total:texts.length});}
    postMessage({id,texts:out});
  }catch(err){postMessage({id,error:err.message||"The offline pack could not be opened."});}
};
