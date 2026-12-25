/* Context AI accepts text or, with separate consent, a cropped panel image. */
const FerryCloudAI=(()=>{
  function origin(){
    try{
      const url=new URL(window.FERRY_WEB_CONFIG?.aiOrigin);
      return url.protocol==="https:"&&!url.username&&!url.password&&url.pathname==="/"&&!url.search&&!url.hash?url.origin:"";
    }catch{return "";}
  }
  const configured=()=>!!origin();
  const available=()=>configured()&&FerryAccount.profile()?.verified===true;
  let quota,translation;
  const limited=()=>quota?.until>Date.now()&&!quota.session.aborted;
  async function request(input,signal,chapterKey,automatic=false){
    if(!available())return {status:401,error:"Sign in to a verified account to use Context AI."};
    if(globalThis.navigator?.onLine===false)return {status:0,error:"Context AI could not be reached."};
    if(limited())return quota.result;
    const controller=new AbortController(),abort=()=>controller.abort();
    // Vision and parallel drafts already have a caller-owned signal.
    if(!signal&&!input.image)translation=controller;
    signal?.addEventListener("abort",abort,{once:true});
    let timer,session;
    try{
      session=await FerryAccount.aiSession();
      if(session.aborted||signal?.aborted||controller.signal.aborted)return {status:0};
      session.addEventListener("abort",abort,{once:true});
      const token=await FerryAccount.relayToken();
      if(controller.signal.aborted)return {status:0};
      if(!token)return {status:401,error:"Sign in again to use Context AI."};
      // Automatic mode has an on-device fallback. A stalled request there
      // should not hold the first readable panel for the full cloud timeout.
      const wait=automatic?15000:35000;
      if(typeof FerryDevice!=="undefined"&&FerryDevice.deadline)timer=FerryDevice.deadline(abort,wait);
      else{
        const handle=setTimeout(abort,wait);
        timer=()=>clearTimeout(handle);
      }
      const response=await fetch(origin()+"/v1/translate",{method:"POST",redirect:"error",signal:controller.signal,
        credentials:"omit",referrerPolicy:"no-referrer",cache:"no-store",
        headers:{"content-type":"application/json",authorization:"Bearer "+token,...(chapterKey?{"X-Panel-Chapter":chapterKey}:{})},
        body:JSON.stringify(input)});
      const result=await response.json().catch(()=>null);
      if(response.ok)return {status:response.status,result};
      const failure={status:response.status,error:result?.error||"Context AI is unavailable."};
      if(failure.status===429)quota={until:Date.now()+5*60000,result:failure,session};
      return failure;
    }catch{
      return {status:0,error:"Context AI could not be reached."};
    }finally{
      if(translation===controller)translation=null;
      timer?.();signal?.removeEventListener("abort",abort);session?.removeEventListener("abort",abort);
    }
  }
  async function translate({from,to,texts,context,dialogue,chapterKey,positions,automatic},signal){
    const {result,...reply}=await request({from,to,texts,context,dialogue,positions,partial:true},signal,chapterKey,automatic);
    if(reply.error)return reply;
    if(!Array.isArray(result?.texts)||result.texts.length!==texts.length||result.texts.some(value=>value!==null&&typeof value!=="string"))
      return {status:422,error:"Context AI returned an incomplete translation."};
    return {...reply,texts:result.texts};
  }
  function validBox(box){
    return Array.isArray(box)&&box.length===4&&box.every(value=>Number.isFinite(value)&&value>=0&&value<=1)&&
      box[2]>0&&box[3]>0&&box[0]+box[2]<=1.000001&&box[1]+box[3]<=1.000001;
  }
  async function vision({from,to,context,image},signal,chapterKey){
    const {result,...reply}=await request({from,to,context,image},signal,chapterKey);
    if(reply.error||reply.status!==200)return reply;
    if(!Array.isArray(result?.regions)||result.regions.length>12)return {status:422,error:"Context AI returned incomplete image results."};
    return {...reply,regions:result.regions.filter(row=>validBox(row?.box)&&
      typeof row.text==="string"&&row.text.trim()&&row.text.length<=680&&
      (row.translated==null||typeof row.translated==="string"&&row.translated.length<=2500)&&
      typeof row.lang==="string"&&/^[a-z]{2,3}(?:-[A-Za-z]{4})?$/.test(row.lang)&&
      Number.isFinite(row.confidence)&&row.confidence>=0&&row.confidence<=1&&
      (row.translated?.trim()||row.confidence>=.9&&FerryDialogue.isEffect({text:row.text,confidence:row.confidence})))};
  }
  function tiles(width,height,regions,trim){
    const top=Math.floor(height*trim),length=height-top;
    const size=Math.min(length,Math.floor(width*1.6));
    if(size===length)return [{top,height:size}];
    const count=Math.min(10,1+Math.ceil((length-size)/(size*.82)));
    // Cover the whole strip even when the request cap requires larger crops.
    const cropHeight=Math.max(size,Math.ceil(length/(1+(count-1)*.82)));
    const step=(length-cropHeight)/(count-1);
    const needingReview=regions.filter(row=>row.incomplete&&validBox(row.box));
    return Array.from({length:count},(_,i)=>{
      const y=Math.round(top+i*step);
      const coversMissing=needingReview.some(({box})=>box[1]*height>=y&&(box[1]+box[3])*height<=y+cropHeight);
      return {top:y,height:cropHeight,coversMissing};
    }).sort((a,b)=>Number(b.coversMissing)-Number(a.coversMissing));
  }
  const maxVisionBytes=384*1024;
  function encodedBytes(data){
    if(typeof data!=="string"||!data.length)return Infinity;
    const padding=data.endsWith("==")?2:data.endsWith("=")?1:0;
    return Math.max(0,Math.floor(data.length*3/4)-padding);
  }
  function encode(img,tile){
    const width=img.naturalWidth,scale=Math.min(1,1280/Math.max(width,tile.height));
    const canvas=document.createElement("canvas"),prefix="data:image/jpeg;base64,";
    // Keep every vision request comfortably below the provider and gateway
    // limits. Complex manga panels can remain over the cap even at JPEG .45,
    // so reduce the raster as a last resort instead of returning an oversized
    // image or silently skipping the cloud retry.
    const sizes=[1,.88,.76,.64,.52].map(f=>Math.max(.25,scale*f));
    try{
      for(const rasterScale of sizes){
        canvas.width=Math.max(1,Math.round(width*rasterScale));
        canvas.height=Math.max(1,Math.round(tile.height*rasterScale));
        const ctx=canvas.getContext("2d",{alpha:false});
        ctx.fillStyle="white";ctx.fillRect(0,0,canvas.width,canvas.height);
        ctx.drawImage(img,0,tile.top,width,tile.height,0,0,canvas.width,canvas.height);
        for(const quality of [.82,.66,.50,.36,.24]){
          const url=canvas.toDataURL("image/jpeg",quality);
          if(url.startsWith(prefix)){
            const data=url.slice(prefix.length);
            if(encodedBytes(data)<=maxVisionBytes)return {mime:"image/jpeg",data};
          }
        }
      }
      return null;
    }finally{canvas.width=canvas.height=1;}
  }
  async function recover(blob,{from,to,context,chapterKey,regions,trim=0},signal,onTile){
    if(!blob||signal.aborted)return {};
    const src=URL.createObjectURL(blob),img=new Image();
    let rejected,accepted=false;
    try{
      img.src=src;await img.decode();
      const width=img.naturalWidth,height=img.naturalHeight;
      if(width<68||height<38)return {};
      trim=Math.max(0,Math.min(.47,trim));
      for(const tile of tiles(width,height,regions,trim)){
        if(signal.aborted)break;
        const image=encode(img,tile);
        if(!image)continue;
        const reply=await vision({from,to,context,image},signal,chapterKey);
        if(!reply.regions){
          if(reply.status!==422)return reply;
          rejected=reply;continue;
        }
        accepted=true;
        const rows=[];
        for(const row of reply.regions){
          const [x,y,w,h]=row.box;
          if(tile.top>0&&tile.top>trim*height+1&&y<.015||tile.top+tile.height<height&&y+h>.985)continue;
          rows.push({...row,box:[x,(tile.top+y*tile.height)/height,w,h*tile.height/height]});
        }
        if(rows.length&&!signal.aborted)onTile({regions:rows,width,height});
      }
    }catch{
      return {error:"Context AI could not prepare a panel image."};
    }finally{URL.revokeObjectURL(src);}
    return accepted?{}:rejected||{};
  }
  const imageProvider="Context AI image recognition";
  function mergePanel(previous,found,to){
    const regions=[...previous];
    let added=0;
    const area=box=>box[2]*box[3];
    for(const row of found){
      if(!validBox(row?.box)||!Number.isFinite(row.confidence)||row.confidence>1||typeof row.text!=="string"||
        row.translated!=null&&typeof row.translated!=="string")continue;
      const text=FerryDialogue.normalize(row.text),lang=FerryLanguage.detect(text,row.lang);
      let translated=row.translated?.trim()||"";
      const short=(text.match(/\p{L}/gu)||[]).length<4;
      if(row.confidence<.45||!FerryDialogue.sensible(text,short?row.confidence:.95,true))continue;
      const copied=FerryLanguage.base(lang)!==FerryLanguage.base(to)&&FerryDialogue.equivalent(text,translated);
      if(!translated||copied||!FerryDevice.usableDialogue(translated,text,lang,to)){
        // Keep a strong localization when the model omitted or copied a
        // known sound, or returned the exact question without punctuation. Never
        // invent a location, reinterpret free prose or rescue a weak reading.
        if(row.confidence<.9)continue;
        const intent=FerryDialogue.directQuestion(text,lang);
        const fixed=FerryDialogue.isEffect({text,confidence:row.confidence})&&typeof FerryHorde!=="undefined"?
          FerryHorde.soundEffect(text,to,true):
          intent&&(copied||intent===FerryDialogue.directQuestion(translated,to))&&FerryDialogue.localReply(text,lang,to);
        if(!fixed||FerryDialogue.equivalent(text,fixed)||!FerryDevice.usableDialogue(fixed,text,lang,to))continue;
        translated=fixed;
      }
      const matches=regions.filter(prior=>validBox(prior.box)&&FerryDialogue.coverage(prior.box,row.box)>=.65&&
        Math.min(area(prior.box),area(row.box))/Math.max(area(prior.box),area(row.box))>=.4);
      if(matches.some(prior=>prior.edited||prior.manual||prior.chapterTerm||prior.translationProvider==="Saved translation"||prior.seam||prior.visionTarget===to))continue;
      const exact=matches.filter(prior=>FerryDialogue.equivalent(prior.text,text));
      if(matches.length>1&&exact.length!==1)continue;
      if(!exact.length){
        const unplaced=regions.findIndex(r=>r.unplaced&&r.visionTarget!==to&&FerryDialogue.equivalent(r.text,text));
        if(unplaced>=0){
          const entry=regions[unplaced];
          if(!entry.edited&&!entry.manual&&!entry.chapterTerm&&entry.translationProvider!=="Saved translation"){
            // A rough model rectangle on a bottle or sign cannot safely erase
            // painted details. Retain the transcript line and its own order.
            regions[unplaced]={...entry,translated,visionTarget:to,translationProvider:imageProvider};
            added++;
          }
          continue;
        }
      }
      const prior=exact[0]||matches[0];
      if(prior?.publisherLine!==undefined&&!exact.length)continue;
      // Reject a small, weak crop that would replace an entire strong
      // paragraph. A missing line can be added only outside existing ink.
      if(!prior&&regions.some(r=>validBox(r.box)&&FerryDialogue.coverage(r.box,row.box)>.4))continue;
      if(prior&&!prior.incomplete&&!exact.length&&prior.confidence>=.9&&
        (row.confidence<.8||text.length<prior.text.length*.55))continue;
      const stable=prior&&!prior.incomplete&&prior.confidence>=.59&&prior.ink?.length;
      const region={text,lang,translated,box:stable?prior.box:row.box,cropped:true,
        confidence:stable?prior.confidence:row.confidence,uncertainBox:!stable,visionTarget:to,translationProvider:imageProvider};
      if(prior?.publisherLine!==undefined){
        region.text=prior.text;region.publisherLine=prior.publisherLine;region.effect=prior.effect;
      }
      if(stable){
        region.ink=prior.ink;
        if(exact.length&&prior.graphic){region.graphic=prior.graphic;region.effect=prior.effect;}
        if(prior.display)region.display=true;
        if(prior.paddle)region.paddle=true;
        if(prior.outlined)region.outlined=true;
        if(prior.leftAligned)region.leftAligned=true;
        if(prior.field)region.field=true;
        if(prior.glowing)region.glowing=true;
      }
      if(prior)regions[regions.indexOf(prior)]=region;
      else regions.push(region);
      added++;
    }
    return added?{added,regions:regions.sort((a,b)=>(a.publisherLine??Infinity)-(b.publisherLine??Infinity)||
      (a.box?.[1]??1)-(b.box?.[1]??1)||(a.box?.[0]??1)-(b.box?.[0]??1))}:
      {added,regions:previous};
  }
  return {configured,available,limited,translate,recover,mergePanel,cancel:()=>translation?.abort()};
})();
