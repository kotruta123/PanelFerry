importScripts("model-data.js","pieces.js","model-store.js","marian.js");
// Pivot translations alternate e.g. ko-en and en-ru for every batch. Keep
// both decoders warm on large desktops only. A worker is retired on idle;
// phones and devices without a memory hint retain the single-model limit.
const resident=new Map();
const hardware=self.navigator;
const limit=hardware?.deviceMemory>=8&&!hardware.userAgentData?.mobile&&
  !/Android|Mobile/i.test(hardware.userAgent||"")?2:1;
self.onmessage=async({data})=>{
  const {op,pair,id,texts}=data;
  try{
    if(op==="status"){postMessage({id,installed:!!await readPack(prefix(pair)+"ready")});return;}
    if(op==="delete"){resident.delete(pair);await deletePack(pair);postMessage({id,removed:true});return;}
    let model=resident.get(pair);
    if(model)resident.delete(pair);
    else{
      if(resident.size>=limit)resident.delete(resident.keys().next().value);
      const manifest=await downloadPack(pair,(done,total)=>postMessage({id,phase:"Downloading "+pair+" language pack",done,total,bytes:true}));
      postMessage({id,phase:"Opening "+pair+" language pack"});
      model=new Marian();await model.load(pair,manifest);
    }
    resident.set(pair,model);
    const out=[];for(const s of texts){const text=model.translate(s,{pair,target:data.target,quality:data.quality});out.push(text);postMessage({id,part:out.length-1,text,phase:"Translating on this device",done:out.length,total:texts.length});}
    postMessage({id,texts:out});
  }catch(err){postMessage({id,error:err.message||"The offline pack could not be opened."});}
};
