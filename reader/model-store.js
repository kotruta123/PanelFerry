/* Stream safetensors into a row-quantized cache. A completion record is committed last. */
let database;
function openModels(){
  if(!database)database=new Promise((ok,no)=>{
    const req=indexedDB.open("FerryTranslation2",1);
    req.onupgradeneeded=()=>req.result.createObjectStore("data");
    req.onsuccess=()=>ok(req.result);req.onerror=()=>no(req.error);
  });
  return database;
}
async function transaction(mode,cb){
  const d=await openModels();return new Promise((ok,no)=>{
    const tx=d.transaction("data",mode),req=cb(tx.objectStore("data"));
    tx.oncomplete=()=>ok(req?.result);tx.onerror=()=>no(tx.error);tx.onabort=()=>no(tx.error);
  });
}
const readPack=(k)=>transaction("readonly",s=>s.get(k));
const putPack=(k,v)=>transaction("readwrite",s=>s.put(v,k));
// A resume cursor and its tensor must survive (or roll back) together. One
// transaction per pair also halves disk commits on the first installation.
function savePackStep(id,name,value,next){
  return transaction("readwrite",s=>{
    s.put(value,id+name);
    return s.put(next,id+"next");
  });
}
// Batch small weights without retaining a second in-memory copy of the full
// model. Large embedding matrices are fetched and consumed individually.
async function* packTensors(id,names){
  const large=name=>/embed_tokens|shared|lm_head/.test(name);
  for(let i=0;i<names.length;){
    const start=i++;
    if(!large(names[start]))while(i<names.length&&i-start<8&&!large(names[i]))i++;
    let requests;
    await transaction("readonly",s=>{
      requests=names.slice(start,i).map(name=>s.get(id+name));
      return requests.at(-1);
    });
    for(let n=start;n<i;n++)yield [names[n],requests[n-start].result];
  }
}
const prefix=p=>p+"@"+FerryPacks[p]+"/";
async function deletePack(p){
  const a=prefix(p);return transaction("readwrite",s=>s.delete(IDBKeyRange.bound(a,a+"\uffff")));
}
class Bytes {
  constructor(stream,update){this.input=stream.getReader();this.chunk=new Uint8Array();this.pos=0;this.update=update;this.n=0;}
  async take(count){
    if(!Number.isSafeInteger(count)||count<0||count>7000000)throw Error("Invalid model chunk.");
    const out=new Uint8Array(count);let used=0;
    while(used<count){
      if(this.pos===this.chunk.length){const r=await this.input.read();if(r.done)throw Error("The download ended early. Try downloading the pack again.");this.chunk=r.value;this.pos=0;}
      const n=Math.min(count-used,this.chunk.length-this.pos);
      out.set(this.chunk.subarray(this.pos,this.pos+n),used);used+=n;this.pos+=n;this.n+=n;
    }
    this.update(this.n);return out;
  }
}
const halfTable=new Float32Array(65536);
for(let i=0;i<65536;i++){const e=(i>>10)&31,m=i&1023;halfTable[i]=(i&32768?-1:1)*(e===0?m*Math.pow(2,-24):e===31?(m?NaN:Infinity):(1+m/1024)*Math.pow(2,e-15));}
function packURL(pair,name){return "https://huggingface.co/Helsinki-NLP/opus-mt-"+pair+"/resolve/"+(pinnedRevisions[pair]||FerryPacks[pair])+"/"+name;}
async function packResponse(pair,name,options={}){
  const r=await fetch(packURL(pair,name),{...options,credentials:"omit",referrerPolicy:"no-referrer"});
  if(!r.ok)throw Error("Could not download "+pair+" ("+r.status+"). Check your connection, then tap Resume.");
  return r;
}
async function packMetadata(pair,name){
  const r=await packResponse(pair,name),reader=r.body?.getReader();
  if(!reader)throw Error("Missing language-pack data.");
  const limit=name==="config.json"?256*1024:20*1024*1024;
  const chunks=[];let used=0;
  for(;;){
    const {value,done}=await reader.read();if(done)break;
    used+=value.byteLength;
    if(used>limit){await reader.cancel().catch(()=>{});throw Error("Language-pack metadata is too large.");}
    chunks.push(value);
  }
  const bytes=new Uint8Array(used);let offset=0;
  for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}
  return name==="source.spm"?bytes.buffer:JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes));
}
async function checkedTokenizer(pair,manifest){
  try{return new Pieces(manifest.spm,manifest.vocab);}
  catch(original){
    // Previously saved weights can be reused even if their small tokenizer file needs repair.
    let fresh;
    try{fresh=await packMetadata(pair,"source.spm");}catch{throw Error("This language pack needs a small tokenizer repair. Reconnect and tap Resume.");}
    const parsed=new Pieces(fresh,manifest.vocab);manifest.spm=fresh;await putPack(prefix(pair)+"ready",manifest);return parsed;
  }
}
async function readHeader(bytes){
  const first=await bytes.take(8),header=new DataView(first.buffer);
  if(header.getUint32(4,true)!==0)throw Error("Invalid language-pack header.");
  const h=JSON.parse(new TextDecoder().decode(await bytes.take(header.getUint32(0,true))));
  const rows=Object.entries(h).filter(([n])=>n!=="__metadata__");
  if(!rows.length)throw Error("Empty language pack.");
  if(rows.length>2048||rows.some(([name,t])=>!/^(?:model\.|lm_head\.|final_logits_bias$)[a-zA-Z0-9_.]*$/.test(name)||
      !Array.isArray(t?.data_offsets)||t.data_offsets.length!==2||!t.data_offsets.every(Number.isSafeInteger)||
      !Array.isArray(t.shape)))throw Error("Invalid language-pack layout.");
  rows.sort((a,b)=>a[1].data_offsets[0]-b[1].data_offsets[0]);
  let offset=0;
  for(const [,t] of rows){
    const size=t.dtype==="F32"?4:t.dtype==="F16"?2:0,[start,end]=t.data_offsets;
    if(!size||start!==offset||!t.shape.length||t.shape.length>2||t.shape.some(d=>!Number.isSafeInteger(d)||d<=0)||end-start!==t.shape.reduce((a,v)=>a*v,1)*size)throw Error("Unsupported language-pack tensor.");
    if(end>768*1024*1024||t.shape.some(d=>d>262144)||end-start>90000000*size)
      throw Error("A model tensor is too large for this reader.");
    offset=end;
  }
  return {rows,aliases:h.__metadata__||{},header:bytes.n,total:bytes.n+offset};
}
async function quantizeTensor(b,t){
  const shape=t.shape,nr=shape.length===2?shape[0]:1,nc=shape.at(-1),matrix=shape.length===2&&nr>1,bytes=t.dtype==="F32"?4:2;
  if(nr*nc>90000000)throw Error("A model tensor is too large for this reader.");
  const weights=matrix?new Int8Array(nr*nc):new Float32Array(nr*nc),scales=matrix?new Float32Array(nr):null;
  const block=Math.max(1,Math.floor(1048576/(nc*bytes)));
  for(let row=0;row<nr;row+=block){
    const n=Math.min(nr-row,block),raw=await b.take(n*nc*bytes);
    const f=bytes===4?new Float32Array(raw.buffer):Float32Array.from(new Uint16Array(raw.buffer),i=>halfTable[i]);
    if(!matrix){
      for(let j=0;j<f.length;j++)if(!Number.isFinite(f[j]))throw Error("Invalid language-pack weights.");
      weights.set(f,row*nc);continue;
    }
    for(let r=0;r<n;r++){
      const i=r*nc,o=(row+r)*nc;let max=0;
      for(let j=0;j<nc;j++)max=Math.max(max,Math.abs(f[i+j]));
      if(!Number.isFinite(max))throw Error("Invalid language-pack weights.");
      const scale=max?max/127:1;scales[row+r]=scale;
      for(let j=0;j<nc;j++)weights[o+j]=Math.round(f[i+j]/scale);
    }
  }
  return {shape,weights,scales};
}
async function downloadPack(pair,onprogress){
  if(!Object.hasOwn(FerryPacks,pair))throw Error("No offline model for this pair.");
  const id=prefix(pair);const ready=await readPack(id+"ready");if(ready)return ready;
  let metadata=await readPack(id+"input");
  if(!metadata){
    const [config,vocab,spm]=await Promise.all(["config.json","vocab.json","source.spm"].map(name=>packMetadata(pair,name)));
    if(!Number.isInteger(config.d_model)||config.d_model<1||config.d_model>4096||vocab["<unk>"]===undefined)throw Error("Unexpected language-pack format.");
    new Pieces(spm,vocab);
    const targetVocab=config.separate_vocabs?await packMetadata(pair,"target_vocab.json"):null;
    metadata={config,vocab,spm,targetVocab};await putPack(id+"input",metadata);
  }
  let plan=await readPack(id+"plan"),next=await readPack(id+"next")||0;
  let start=plan&&next>0&&next<plan.rows.length?plan.header+plan.rows[next][1].data_offsets[0]:0;
  let body,last=0;
  const show=n=>{if(n-last>=1048576){onprogress(n,plan?.total||0);last=n;}};
  if(!plan||next<plan.rows.length){
    let file;
    if(start){
      try{file=await packResponse(pair,"model.safetensors",{headers:{Range:"bytes="+start+"-"}});}catch{}
      if(file?.status===206){
        const range=file.headers.get("content-range");
        if(range!=="bytes "+start+"-"+(plan.total-1)+"/"+plan.total){await file.body?.cancel();file=null;}
      }
    }
    if(!file)file=await packResponse(pair,"model.safetensors");
    if(!file.body)throw Error("Update your system WebView to download language packs.");
    body=new Bytes(file.body,show);
    if(start&&file.status===206){body.n=start;onprogress(start,plan.total);}
    else{
      let fresh;
      try{fresh=await readHeader(body);}catch(err){await body.input.cancel().catch(()=>{});throw err;}
      if(!plan||JSON.stringify(plan)!==JSON.stringify(fresh)){plan=fresh;next=0;await savePackStep(id,"plan",plan,0);}
      // Servers that ignore Range can still reuse all completed local tensor conversions.
      let skip=next>0?plan.rows[next-1][1].data_offsets[1]:0;
      while(skip){const n=Math.min(skip,1048576);await body.take(n);skip-=n;}
    }
    try{
      for(let i=next;i<plan.rows.length;i++){
        const [name,t]=plan.rows[i];const value=await quantizeTensor(body,t);
        await savePackStep(id,name,value,i+1);
      }
    }catch(err){await body.input.cancel().catch(()=>{});throw err;}
  }
  const manifest={...metadata,names:plan.rows.map(a=>a[0]),aliases:plan.aliases};
  await putPack(id+"ready",manifest);onprogress(plan.total,plan.total);return manifest;
}

