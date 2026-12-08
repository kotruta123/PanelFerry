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
  const r=await fetch(packURL(pair,name),{credentials:"omit",referrerPolicy:"no-referrer",...options});
  if(!r.ok)throw Error("Could not download "+pair+" ("+r.status+"). Check your connection, then tap Resume.");
  return r;
}
async function checkedTokenizer(pair,manifest){
  try{return new Pieces(manifest.spm,manifest.vocab);}
  catch(original){
    // Previously saved weights can be reused even if their small tokenizer file needs repair.
    let fresh;
    try{fresh=await (await packResponse(pair,"source.spm")).arrayBuffer();}catch{throw Error("This language pack needs a small tokenizer repair. Reconnect and tap Resume.");}
    const parsed=new Pieces(fresh,manifest.vocab);manifest.spm=fresh;await putPack(prefix(pair)+"ready",manifest);return parsed;
  }
}
async function readHeader(bytes){
  const first=await bytes.take(8),header=new DataView(first.buffer);
  if(header.getUint32(4,true)!==0)throw Error("Invalid language-pack header.");
  const h=JSON.parse(new TextDecoder().decode(await bytes.take(header.getUint32(0,true))));
  const rows=Object.entries(h).filter(([n])=>n!=="__metadata__").sort((a,b)=>a[1].data_offsets[0]-b[1].data_offsets[0]);
  if(!rows.length)throw Error("Empty language pack.");
  let offset=0;
  for(const [,t] of rows){
    const size=t.dtype==="F32"?4:t.dtype==="F16"?2:0,[start,end]=t.data_offsets;
    if(!size||start!==offset||!t.shape.length||t.shape.length>2||t.shape.some(d=>!Number.isSafeInteger(d)||d<=0)||end-start!==t.shape.reduce((a,v)=>a*v,1)*size)throw Error("Unsupported language-pack tensor.");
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
    if(!matrix){weights.set(f,row*nc);continue;}
    for(let r=0;r<n;r++){
      const i=r*nc,o=(row+r)*nc;let max=0;
      for(let j=0;j<nc;j++)max=Math.max(max,Math.abs(f[i+j]));
      const scale=max?max/127:1;scales[row+r]=scale;
      for(let j=0;j<nc;j++)weights[o+j]=Math.round(f[i+j]/scale);
    }
  }
  return {shape,weights,scales};
}
async function downloadPack(pair,onprogress){
  if(!FerryPacks[pair])throw Error("No offline model for this pair.");
  const id=prefix(pair);const ready=await readPack(id+"ready");if(ready)return ready;
  let metadata=await readPack(id+"input");
  if(!metadata){
    const [config,vocab,spm]=await Promise.all([packResponse(pair,"config.json").then(r=>r.json()),packResponse(pair,"vocab.json").then(r=>r.json()),packResponse(pair,"source.spm").then(r=>r.arrayBuffer())]);
    if(!config.d_model||vocab["<unk>"]===undefined)throw Error("Unexpected language-pack format.");
    new Pieces(spm,vocab);
    const targetVocab=config.separate_vocabs?await packResponse(pair,"target_vocab.json").then(r=>r.json()):null;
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
      const fresh=await readHeader(body);
      if(!plan||JSON.stringify(plan)!==JSON.stringify(fresh)){plan=fresh;next=0;await putPack(id+"next",0);await putPack(id+"plan",plan);}
      // Servers that ignore Range can still reuse all completed local tensor conversions.
      let skip=next>0?plan.rows[next-1][1].data_offsets[1]:0;
      while(skip){const n=Math.min(skip,1048576);await body.take(n);skip-=n;}
    }
    try{
      for(let i=next;i<plan.rows.length;i++){
        const [name,t]=plan.rows[i];const value=await quantizeTensor(body,t);
        await putPack(id+name,value);await putPack(id+"next",i+1);
      }
    }catch(err){await body.input.cancel().catch(()=>{});throw err;}
  }
  const manifest={...metadata,names:plan.rows.map(a=>a[0]),aliases:plan.aliases};
  await putPack(id+"ready",manifest);onprogress(plan.total,plan.total);return manifest;
}

