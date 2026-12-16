// Back up the edition, never the publisher session, URLs, image pixels,
// personal dictionary or prompt. Images are matched to a fresh local scan.
const FerryChapters=(()=>{
  const maxBytes=4*1024*1024,maxCompressed=576*1024;
  const messages={
    CONFLICT:"A newer cloud copy exists. Restore it or remove it before saving again.",
    FULL:"Cloud shelf full. Remove a cloud copy to make space.",
    INVALID:"This chapter cannot be synced.",
    SIZE:"Chapter too large for cloud sync. It stays on this device.",
    CHANGED:"The source changed. Kept the current chapter and the cloud copy separate.",
    NOT_FOUND:"No cloud copy for this chapter and language.",
    LIMIT:"Cloud sync limit reached. Try again tomorrow.",
    OFFLINE:"Cloud sync unavailable. Your local chapters are unchanged."
  };
  const fail=code=>{throw Object.assign(Error(messages[code]||messages.OFFLINE),{code});};
  const eligible=()=>typeof FerryCloudAI!=="undefined"&&FerryCloudAI.available()&&!!FerryAccount.localNamespace?.();
  const configKey=()=>"edition-v1:"+FerryAccount.localNamespace();
  function config(){
    if(!eligible())return null;
    try{
      const saved=JSON.parse(localStorage.getItem(configKey()));
      if(/^[a-f0-9]{32}$/.test(saved?.owner))return saved;
    }catch{}
    return null;
  }
  function configure(enabled){
    if(!eligible())fail("OFFLINE");
    const owner=config()?.owner||Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,"0")).join("");
    try{localStorage.setItem(configKey(),JSON.stringify({owner,enabled:!!enabled}));}
    catch{fail("OFFLINE");}
    return owner;
  }
  const enabled=()=>!!config()?.enabled;
  const owner=()=>{const c=config();return c?.enabled?c.owner:"";};
  async function send(input,token){
    if(!eligible())fail("OFFLINE");
    const profile=FerryAccount.profile(),controller=new AbortController(),abort=()=>controller.abort();
    const timer=setTimeout(abort,18000);
    let session;
    try{
      if(!token){
        session=await FerryAccount.aiSession();
        session.addEventListener("abort",abort,{once:true});
        token=await FerryAccount.relayToken();
      }
      if(!token||session?.aborted||profile!==FerryAccount.profile())fail("OFFLINE");
      const url=new URL("/v1/chapters",window.FERRY_WEB_CONFIG.aiOrigin);
      const response=await fetch(url,{method:"POST",cache:"no-store",redirect:"error",credentials:"omit",
        referrerPolicy:"no-referrer",signal:controller.signal,body:JSON.stringify(input),
        headers:{"content-type":"application/json",authorization:"Bearer "+token}});
      const data=await response.json();
      if(session?.aborted||profile!==FerryAccount.profile())fail("OFFLINE");
      if(!response.ok)fail(data?.code||"OFFLINE");
      return data;
    }catch(e){if(Object.hasOwn(messages,e.code))throw e;fail("OFFLINE");}
    finally{clearTimeout(timer);session?.removeEventListener("abort",abort);}
  }
  const str=(s,max=16000)=>{if(typeof s!=="string"||s.length>max)fail("INVALID");return s;};
  const tag=lang=>typeof lang==="string"&&/^[a-z]{2,3}(?:-[a-zA-Z]{4})?$/.test(lang)?lang:"und";
  const validBox=b=>Array.isArray(b)&&b.length===4&&b.every(Number.isFinite)&&b[0]>=0&&b[1]>=0&&
    b[2]>0&&b[3]>0&&b[0]+b[2]<=1.00001&&b[1]+b[3]<=1.00001;
  function line(row,panel){
    const out={text:str(row.text),translated:str(row.translated||""),lang:tag(row.lang)};
    if(panel){
      if(Number.isInteger(row.publisherLine)&&row.publisherLine>=0&&row.publisherLine<100)out.publisherLine=row.publisherLine;
      if(row.unplaced===true&&out.publisherLine!==undefined)out.unplaced=true;
      else if(validBox(row.box))out.box=row.box;
      else fail("INVALID");
      if(row.edited===true)out.edited=true;
      if(row.manual===true)out.manual=true;
      if(row.incomplete===true)out.incomplete=true;
      if(row.effect)out.effect=str(row.effect,40);
    }
    if(row.translationIssue)out.translationIssue="Review needed";
    return out;
  }
  function edition(doc){
    if(!Array.isArray(doc.items)||!doc.items.length||doc.items.length>4000||!Object.hasOwn(FerryTargets,doc.target))fail("INVALID");
    const items=doc.items.map(item=>{
      if(item.type==="text")return {type:"text",...line(item,false)};
      if(item.type!=="image"||!Array.isArray(item.regions)||item.regions.length>500)fail("INVALID");
      const panel={type:"image",digest:str(item.digest||"",128),regions:item.regions.map(r=>line(r,true))};
      if(item.promotion===true&&!panel.regions.length)panel.promotion=true;
      return panel;
    });
    if(!items.some(it=>it.translated||it.regions?.some(r=>r.translated)))fail("INVALID");
    return {target:doc.target,translatedTitle:str(doc.translatedTitle||"",1200),items};
  }
  async function pack(doc){
    const json=new Blob([JSON.stringify(edition(doc))]);
    if(json.size>maxBytes)fail("SIZE");
    const compressed=await new Response(json.stream().pipeThrough(new CompressionStream("gzip"))).arrayBuffer();
    if(compressed.byteLength>maxCompressed)fail("SIZE");
    const bytes=new Uint8Array(compressed);
    let raw="";
    for(let i=0;i<bytes.length;i+=16384)raw+=String.fromCharCode(...bytes.subarray(i,i+16384));
    return btoa(raw);
  }
  async function unpack(data){
    const compressed=Uint8Array.from(atob(str(data,maxCompressed*4/3)),c=>c.charCodeAt(0));
    const reader=new Blob([compressed]).stream().pipeThrough(new DecompressionStream("gzip")).getReader();
    let size=0;
    const chunks=[];
    for(;;){
      const {value,done}=await reader.read();
      if(done)break;
      if((size+=value.length)>maxBytes){await reader.cancel();fail("SIZE");}
      chunks.push(value);
    }
    return edition(JSON.parse(await new Blob(chunks).text()));
  }
  const key=async doc=>FerryAccess.digest(doc.target+":"+await FerryAccess.chapterKey(doc));
  const validId=id=>typeof id==="string"&&/^[a-f0-9]{64}$/.test(id);
  const validRow=row=>validId(row?.id)&&Object.hasOwn(FerryTargets,row.target)&&
    typeof row.title==="string"&&typeof row.revision==="string"&&Number.isSafeInteger(row.updated);
  async function list(){
    const data=await send({op:"list"});
    if(!Array.isArray(data.chapters)||data.chapters.length>50||!data.chapters.every(validRow))fail("INVALID");
    return data.chapters;
  }
  async function get(id){
    if(!validId(id))fail("INVALID");
    const profile=FerryAccount.profile(),row=await send({op:"get",id});
    if(!validRow(row)||row.id!==id)fail("INVALID");
    let doc;
    try{doc=await unpack(row.content);}catch{fail("INVALID");}
    if(profile!==FerryAccount.profile()||doc.target!==row.target)fail("INVALID");
    return {doc,title:row.title,id,revision:row.revision};
  }
  // Capture consent at the start of the translation as well as at completion.
  // Pending writes live on their original IndexedDB record (no duplicate blobs).
  function mark(record,atStart,prior=record){
    if(!atStart||atStart!==owner()||record.inFlight||record.doc.originalOnly)return;
    const old=prior?.cloud;
    record.cloud={owner:atStart,pending:true,revision:old?.owner===atStart?old.revision:""};
  }
  let tail=Promise.resolve();
  function upload(record,save,manual=false){
    const profile=FerryAccount.profile();
    if(manual){
      if(record.inFlight||!eligible())fail("INVALID");
      const local=config()?.owner||configure(false);
      if(record.cloud?.owner!==local)record.cloud={owner:local,revision:""};
    }
    const canWrite=()=>profile===FerryAccount.profile()&&record.cloud?.owner&&
      record.cloud.owner===(manual?config()?.owner:owner())&&(manual||record.cloud.pending);
    if(!canWrite())return Promise.resolve(false);
    const task=tail.then(async()=>{
      if(!canWrite())return false;
      const mark=record.cloud;
      const id=await key(record.doc),content=await pack(record.doc);
      if(!canWrite())return false;
      const title=(record.doc.translatedTitle||record.doc.title||"Chapter").trim().slice(0,200);
      const input={op:"put",id,title,target:record.doc.target,content,expected:mark.revision};
      let result;
      try{result=await send(input);}
      catch(error){
        if(error.code!=="CONFLICT"||!canWrite())throw error;
        // A dropped acknowledgement can leave the identical copy on the server.
        // Never silently replace another device's changes or resurrect a deletion.
        try{result=await send({op:"get",id});}
        catch(readError){
          if(!manual||readError.code!=="NOT_FOUND"||!canWrite())throw readError;
          result=await send({...input,expected:""});
        }
        if(result.content!==undefined&&(result.content!==content||result.title!==title||result.target!==input.target))throw error;
      }
      if(!validRow(result)||result.id!==id||record.cloud?.owner!==mark.owner)fail("INVALID");
      // Another edit during a slow upload still needs to be sent.
      record.cloud.id=id;
      record.cloud.revision=result.revision;
      if(record.cloud===mark)record.cloud.pending=false;
      await save(record);
      return true;
    });
    tail=task.catch(()=>{});
    return task;
  }
  async function restore(doc,target){
    const profile=FerryAccount.profile();
    const id=await key({...doc,target});
    if(profile!==FerryAccount.profile())fail("OFFLINE");
    const saved=await get(id);
    if(saved.doc.target!==target||saved.doc.items.length!==doc.items.length)fail("CHANGED");
    const items=doc.items.map((item,i)=>{
      const cloud=saved.doc.items[i];
      if(item.type!==cloud.type)fail("CHANGED");
      const out={...item,outputTarget:target};
      if(item.type==="text"){
        if(item.text!==cloud.text)fail("CHANGED");
        return {...out,translated:cloud.translated,translationIssue:cloud.translationIssue};
      }
      if(item.promotion&&cloud.promotion&&!cloud.regions.length)return out;
      if(!item.digest||item.digest!==cloud.digest||item.ocr!=="ready")fail("CHANGED");
      // Trust only local image dimensions, masks, seams and rendering data.
      // A newer recognizer may split a region or find additional lettering.
      const remaining=new Set(item.regions.filter(row=>row.unplaced||validBox(row.box)));
      out.regions=cloud.regions.map(r=>{
        if(r.unplaced){
          const local=[...remaining].find(row=>row.publisherLine===r.publisherLine&&(row.text===r.text||r.edited));
          if(local){
            remaining.delete(local);
            return {...local,...r,unplaced:!!local.unplaced,translationProvider:"Cloud chapter"};
          }
          return {...r,translationProvider:"Cloud chapter"};
        }
        const area=box=>box[2]*box[3];
        let best=.58,same;
        for(const local of remaining){
          if(local.unplaced)continue;
          const overlap=FerryDialogue.coverage(r.box,local.box)*Math.min(area(r.box),area(local.box))/Math.max(area(r.box),area(local.box));
          if(overlap>best){best=overlap;same=local;}
        }
        if(same){
          remaining.delete(same);
          return {...same,...r,box:same.box,incomplete:!!r.incomplete,translationProvider:"Cloud chapter"};
        }
        return {...r,uncertainBox:true,translationProvider:"Cloud chapter"};
      });
      for(const row of remaining)if(!out.regions.some(r=>row.unplaced||r.unplaced?
        row.publisherLine!==undefined&&row.publisherLine===r.publisherLine:FerryDialogue.coverage(row.box,r.box)>.4))
        out.regions.push({...row,translationIssue:"Review needed"});
      return out;
    });
    return {doc:{...doc,items,target,translatedTitle:saved.doc.translatedTitle,engine:"Cloud chapter"},
      cloud:{id,owner:config()?.owner||configure(false),revision:saved.revision,pending:false}};
  }
  async function remove(row){
    if(!validRow(row))fail("INVALID");
    if(!(await send({op:"remove",id:row.id,expected:row.revision})).removed)fail("OFFLINE");
  }
  async function close(token){
    if(!eligible())return;
    if(!(await send({op:"close"},token)).closed)fail("OFFLINE");
    try{localStorage.removeItem(configKey());}catch{}
  }
  return {eligible,enabled,owner,configure,list,get,remove,mark,upload,restore,close};
})();
