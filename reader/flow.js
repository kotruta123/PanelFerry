/* One OCR lane and one translation lane. Each finished section is published and saved independently. */
const FerryFlow=(()=>{
  function preserveCorrections(regions,previous){
    const edits=previous.filter(r=>r.edited&&Array.isArray(r.box));
    if(!edits.length)return regions;
    const updated=[...regions];
    for(const edit of edits){
      const area=edit.box[2]*edit.box[3];
      const matches=updated.map((region,index)=>{
        if(!Array.isArray(region.box))return {index,overlap:0};
        const other=region.box[2]*region.box[3];
        return {index,overlap:FerryDialogue.coverage(edit.box,region.box)*Math.min(area,other)/Math.max(area,other)};
      });
      const match=matches.find(row=>row.overlap>=.75);
      if(match&&!updated[match.index].edited)updated[match.index]={...updated[match.index],
        text:edit.text,lang:edit.lang,translated:edit.translated,edited:true,manual:edit.manual,translationIssue:""};
      else if(edit.manual&&matches.every(row=>row.overlap<.15)&&
        !updated.some(region=>Array.isArray(region.box)&&FerryDialogue.coverage(edit.box,region.box)>=.15))updated.push(edit);
    }
    return updated;
  }
  function statusLabel(status){
    if(status.complete)return status.failed+status.partial>0?"Review needed":"Ready";
    return status.running?"Preparing chapter":"Paused";
  }
  function contextRows(items){
    return items.flatMap(it=>{
      const lettering=it.type==="image";
      return (lettering?it.regions||[]:[it]).filter(r=>!r.incomplete&&r.text?.trim()).map(r=>({lang:r.lang,text:r.text,lettering}));
    });
  }
  async function create(snapshot,scanOptions,events,saved,initialBlobs={}){
    const doc=FerryLanguage.describe(snapshot,scanOptions),token=saved?.token||("chapter-"+Date.now().toString(36)+"-"+Math.random().toString(36).slice(2,9));
    if(saved&&saved.recognition!==doc.recognition)saved={...saved,titleDone:false,translatedTitle:"",engines:[]};
    const keys=doc.items.map((_,i)=>token+"/"+i),dirty=new Map(),engines=new Set(saved?.engines||[]),images=new Map();
    const retryEdits=new Map(),visionAttempts=new Set();
    const artworkEdition=doc.comic||doc.items.length===1&&doc.items[0].type==="image";
    let target=saved?.target||"",options=saved?.options||{},override=saved?.override||"",priority=saved?.priority??0;
    let running=false,pass=0,recognizing=false,translating=false,scanCancel=null,titleDone=!!saved?.titleDone,error="",phase="",complete=false,bytes=0;
    let firstArtwork=false,visionAbort,visionIssue="",visionPausedUntil=0;
    let writes=Promise.resolve(),timer=null,revision=0,disposed=false;
    if(saved){
      if(saved.recognition===doc.recognition){
        const rows=await FerryData.read("session",keys);rows.forEach((v,i)=>{if(v)doc.items[i]=v;});
      }else await FerryData.write("session",keys.map(k=>[k,null]));
      doc.translatedTitle=saved.translatedTitle||"";doc.sourceRevision=saved.sourceRevision||"";
      const providers=[...engines].flatMap(name=>name.split(" · "));
      engines.clear();for(const name of providers)engines.add(name);
      doc.engine=[...engines].join(" · ");doc.target=target;doc.sourceOverride=override;
      firstArtwork=doc.items.some(item=>item.type==="image"&&item.outputTarget===target&&item.regions?.length);
      for(const it of doc.items)if(it.type==="image"&&it.ocr==="ready")for(const r of it.regions){if(r.lang&&r.lang!=="und"&&!doc.languages.includes(r.lang))doc.languages.push(r.lang);}
      doc.items.forEach((it,i)=>{if(it.ocr==="pending")rememberCorrections(i);});
    }
    const needsVision=i=>{
      const item=doc.items[i];
      return artworkEdition&&!!target&&options.cloudVision===true&&item.type==="image"&&!item.promotion&&item.ocr!=="pending"&&
        (item.ocr==="failed"||item.ocrReview||item.regions?.some(region=>region.incomplete))&&
        !visionAttempts.has(i)&&Date.now()>=visionPausedUntil&&typeof FerryCloudAI!=="undefined"&&FerryCloudAI.available();
    };
    const state=i=>{
      const it=doc.items[i];
      if(it.ocr==="failed")return needsVision(i)?"translate":"failed";
      if(it.promotion)return "skipped";
      if(it.ocr==="pending")return "scan";
      if(!target||it.outputTarget!==target)return "translate";
      return it.translationIssue||it.ocrReview||it.placementReview?"partial":"ready";
    };
    function getStatus(){
      let ready=0,scanned=0,failed=0,partial=0,panels=0,skipped=0,issue="",scanIssue="",aiIssue="";
      doc.items.forEach((it,i)=>{
        const status=state(i);
        if(status==="ready")ready++;
        if(status==="skipped")skipped++;
        if(status==="partial"){
          partial++;
          issue||=it.translationIssue||(it.placementReview?"Some translations could not fit safely inside the artwork.":"Some speech bubbles need another scan.");
        }
        aiIssue||=it.aiIssue||"";
        if(it.type==="image"){
          panels++;if(it.ocr!=="pending")scanned++;
          if(status==="failed"){failed++;scanIssue||=it.ocrIssue||"A panel could not be recognized.";}
        }
      });
      return {ready,scanned,panels,failed,partial,issue,scanIssue,aiIssue,visionIssue,total:doc.items.length-skipped,running,error,phase,complete,target,priority};
    }
    function flush(){
      clearTimeout(timer);timer=null;if(dirty.size){const rows=[...dirty];dirty.clear();writes=writes.catch(()=>{}).then(()=>FerryData.write("session",rows));}return writes;
    }
    function saveItem(i){const it=doc.items[i];dirty.set(keys[i],{...it,regions:it.regions?.map(r=>({...r}))});if(!timer)timer=setTimeout(flush,100);}
    function changed(i){saveItem(i);events.item?.(i);events.status?.();}
    function header(){return {stage:"live",token,snapshot,scanOptions,recognition:doc.recognition,target,options,override,priority,titleDone,translatedTitle:doc.translatedTitle||"",sourceRevision:doc.sourceRevision||"",engines:[...engines]};}
    const valid=stamp=>!disposed&&running&&pass===stamp;
    function saveBlob(i,blob){if(blob.size>12*1048576)return;if(images.has(i)){bytes-=images.get(i).size;images.delete(i);}images.set(i,blob);bytes+=blob.size;while(bytes>18*1048576||images.size>6){const k=images.keys().next().value;bytes-=images.get(k).size;images.delete(k);}}
    async function recognize(stamp){
      if(recognizing||!valid(stamp))return;recognizing=true;
      try{await FerryLanguage.analyze(snapshot,()=>{},()=>valid(stamp),FerryDevice,scanOptions,{page:doc,priority:()=>priority,
        onCancel:cb=>scanCancel=cb,localBlob:it=>initialBlobs[it.src],blob:saveBlob,ready:i=>{
          if(!valid(stamp))return;
          const it=doc.items[i],previous=retryEdits.get(i);
          if(previous&&it.ocr==="ready"){
            retryEdits.delete(i);
            if(it.digest&&it.digest===previous.digest)it.regions=preserveCorrections(it.regions,previous.regions);
          }
          changed(i);pump(stamp);
        }});
      }catch(e){if(valid(stamp)){error=e.message;events.status?.();}}
      finally{if(pass===stamp){recognizing=false;scanCancel=null;events.status?.();pump(stamp);}}
    }
    function ordered(){return doc.items.map((_,i)=>i).sort((a,b)=>(a<priority)-(b<priority)||a-b);}
    async function enhance(i,stamp){
      const item=doc.items[i],controller=new AbortController();
      visionAttempts.add(i);visionAbort={controller,i};
      phase="Reading panels with Context AI";events.status?.();
      try{
        const context=contextRows(doc.items.slice(Math.max(0,i-1),i+2).filter(it=>it.type==="image"))
          .map(row=>row.text).join("\n").slice(0,1600);
        const blob=images.get(i)||initialBlobs[item.src]||await events.image?.(item,controller.signal);
        if(!valid(stamp)||!blob)return;
        const showTile=({regions,width,height})=>{
          if(!valid(stamp))return;
          const output=FerryCloudAI.mergePanel(item.regions||[],regions,target);
          if(!output.added)return;
          Object.assign(item,{regions:output.regions,width,height,ocr:"ready"});
          delete item.ocrIssue;
          for(const {lang} of output.regions)if(lang&&lang!=="und"&&doc.artLanguages&&!doc.artLanguages.includes(lang))doc.artLanguages.push(lang);
          changed(i);
        };
        const result=await FerryCloudAI.recover(blob,{from:FerryLanguage.base(scanOptions.artLanguage||item.hint),to:target,
          context,regions:item.regions||[],trim:item.promotionTop||0},controller.signal,showTile);
        if(!valid(stamp))return;
        if(result.error){
          visionIssue||=result.error;
          if(result.status===0||[400,401,403,404,429].includes(result.status)||result.status>=500)
            visionPausedUntil=Date.now()+5*60000;
        }
      }catch{
        if(valid(stamp))visionIssue||="Context AI could not read a panel image.";
      }finally{
        if(visionAbort?.controller===controller){visionAbort=null;phase="";}
      }
    }
    async function pump(stamp){
      if(!valid(stamp)||!target||translating||error||complete)return;translating=true;
      try{
        while(valid(stamp)&&!error){
          const ids=ordered().filter(i=>state(i)==="translate");
          if(!ids.length&&recognizing)break;
          const contextAI=options.engine==="horde"||options.engine==="ai"||options.contextAI;
          const imageAI=ids.find(needsVision);
          const openingPanel=doc.comic&&!firstArtwork?ids.find(i=>doc.items[i].type==="image"&&doc.items[i].regions?.length):undefined;
          if(doc.comic&&!firstArtwork&&recognizing&&openingPanel===undefined&&imageAI===undefined)break;
          const selected=imageAI!==undefined?[imageAI]:openingPanel!==undefined&&!contextAI?[openingPanel]:ids.slice(0,contextAI||titleDone?8:2)
            .filter(i=>i>=priority||ids[0]<priority);
          const first=selected[0]??0,last=selected.at(-1)??0;
          const lookahead=doc.items.slice(last+1,last+(contextAI?5:3));
          if(imageAI===undefined&&contextAI&&recognizing&&lookahead.some(it=>it.ocr==="pending")&&
            contextRows(selected.map(i=>doc.items[i])).length<8)break;
          const fallback=override||doc.lang;
          const includeTitle=imageAI===undefined&&(openingPanel===undefined||contextAI)&&!titleDone&&!!fallback&&fallback!=="und";
          if(imageAI!==undefined){
            await enhance(imageAI,stamp);
            if(!valid(stamp))return;
            if(state(imageAI)==="failed"){changed(imageAI);continue;}
          }
          const emptyImages=selected.filter(i=>doc.items[i].type==="image"&&!doc.items[i].regions.length);
          if(emptyImages.length){emptyImages.forEach(i=>{doc.items[i].outputTarget=target;changed(i);});continue;}
          if(!selected.length&&(!includeTitle||!fallback||fallback==="und")){
            if(recognizing||doc.items.some(it=>it.ocr==="pending"))break;
            titleDone=true;doc.translatedTitle=doc.translatedTitle||doc.title;break;
          }
          const subset={title:includeTitle?doc.title:"",lang:fallback,items:selected.map(i=>doc.items[i])};
          const neighbors={before:contextRows(doc.items.slice(Math.max(0,first-(contextAI?16:2)),first)),
            after:contextRows(lookahead)};
          let chapter="";
          if(options.engine==="horde"){
            const previous=doc.items.slice(0,first).flatMap(it=>it.regions||[])
              .filter(r=>r.translated&&!r.translationIssue&&!r.incomplete&&!r.edited)
              .map(r=>r.text+" → "+r.translated);
            const history=[...new Set([...previous.slice(0,3),...previous.slice(-10)])];
            chapter=[doc.title.slice(0,160),...history].join("\n").slice(0,1050);
          }
          phase="Translating text and dialogue";events.status?.();
          const result=await FerryDevice.translate(subset,target,override,(p,d,t)=>{
            if(valid(stamp)){phase=t&&d?p+" · "+d+" / "+t:p;events.status?.();}
          },events.packs,()=>valid(stamp),{...options,neighbors,chapter});
          if(!valid(stamp))return;
          phase="";
          if(includeTitle){doc.translatedTitle=result.translatedTitle||doc.title;titleDone=true;events.header?.();}
          if(!result.engine.startsWith("Page is already")&&!result.engine.startsWith("Original where")){
            for(const provider of result.engine.split(" · "))engines.add(provider);
          }
          doc.engine=[...engines].join(" · ")||"Original language";doc.target=target;
          selected.forEach((i,j)=>{
            const dest=doc.items[i],out=result.items[j];dest.outputTarget=target;
            if(dest.type==="text"){dest.translated=out.translated;dest.translationIssue=out.translationIssue||"";dest.translationProvider=out.translationProvider;}
            else{
              dest.regions=out.regions.map((r,k)=>dest.regions[k]?.edited?dest.regions[k]:r);
              dest.translationIssue=dest.regions.find(r=>r.translationIssue)?.translationIssue||"";
              firstArtwork||=dest.regions.some(r=>r.translated&&!r.translationIssue);
            }
            dest.aiIssue=dest.type==="text"?out.aiIssue||"":dest.regions.find(r=>r.aiIssue)?.aiIssue||"";
            changed(i);
          });
          await new Promise(ok=>setTimeout(ok,0));
        }
      }catch(e){if(valid(stamp)){error=e.message;events.status?.();}}
      finally{if(pass===stamp){translating=false;phase="";events.status?.();
        if(valid(stamp)&&!error&&titleDone&&!recognizing&&doc.items.every((_,i)=>["ready","failed","partial","skipped"].includes(state(i)))){
          complete=true;doc.aiIssue=getStatus().aiIssue;doc.visionIssue=visionIssue;events.status?.();await flush();if(valid(stamp))await events.finished?.();
        }
      }}
    }
    function start(){
      if(disposed)return;running=true;error="";const stamp=pass;
      if(doc.items.some(it=>it.ocr==="pending"))recognize(stamp);
      pump(stamp);events.status?.();
    }
    function pause(){
      running=false;pass++;recognizing=false;translating=false;phase="";
      scanCancel?.();scanCancel=null;
      if(visionAbort){visionAttempts.delete(visionAbort.i);visionAbort.controller.abort();visionAbort=null;}
      FerryDevice.cancel();flush();events.status?.();
    }
    function select(to,source,settings){
      if(target&&(to!==target||source!==override||JSON.stringify(settings)!==JSON.stringify(options))){
        pause();
        for(const [i,it] of doc.items.entries()){
          delete it.outputTarget;delete it.translated;delete it.translationIssue;delete it.translationProvider;delete it.aiIssue;
          for(const r of it.regions||[]){
            if(r.edited&&target===to)continue;
            delete r.translated;delete r.edited;delete r.translationIssue;delete r.translationProvider;delete r.aiIssue;delete r.visionTarget;
          }
          if(it.ocr==="failed")resetPanel(i);else changed(i);
        }
        titleDone=false;firstArtwork=false;engines.clear();visionAttempts.clear();visionIssue="";visionPausedUntil=0;
        doc.translatedTitle="";doc.aiIssue="";doc.visionIssue="";
      }
      target=to;doc.target=to;doc.sourceOverride=source;options=settings;override=source;complete=false;start();
    }
    function rememberCorrections(i){
      const it=doc.items[i];
      if(it.digest&&it.regions?.some(r=>r.edited)&&!retryEdits.has(i))retryEdits.set(i,{digest:it.digest,regions:it.regions});
    }
    function resetPanel(i){
      const it=doc.items[i];
      rememberCorrections(i);
      visionAttempts.delete(i);
      if(it.placementReview)it.ocrReview=true;
      it.ocr="pending";delete it.outputTarget;delete it.ocrIssue;delete it.placementReview;changed(i);
    }
    function resetStrips(i){
      let first=i,last=i;
      while(first>0&&doc.items[first-1].regions?.some(r=>r.seam))first--;
      while(last+1<doc.items.length&&doc.items[last].regions?.some(r=>r.seam))last++;
      for(let index=first;index<=last;index++)if(doc.items[index].ocr!=="pending")resetPanel(index);
      return first;
    }
    function retry(i){
      if(doc.items[i]?.type!=="image")return;
      pause();
      if(complete)doc.items.forEach((_,index)=>saveItem(index));
      priority=resetStrips(i);complete=false;start();
    }
    function retryRemaining(){
      if(disposed)return;
      pause();
      for(const [i,it] of doc.items.entries()){
        if(it.ocr==="failed"||it.ocrReview||it.placementReview)resetStrips(i);
        else if(it.translationIssue){delete it.outputTarget;changed(i);}
        else if(complete)saveItem(i);
      }
      priority=doc.items.findIndex(it=>it.ocr==="pending");
      if(priority<0)priority=0;
      complete=false;start();
    }
    function advance(i){if(Number.isInteger(i)&&i>=0&&i<doc.items.length){priority=i;events.status?.();pump(pass);}}
    return {doc,token,keys,initialBlobs,offline:Object.keys(initialBlobs).length>0,header,status:getStatus,state,select,start,pause,retry,retryRemaining,advance,flush,saveItem,getBlob:i=>images.get(i),
      dispose(){pause();disposed=true;images.clear();}, async forget(){await flush();await FerryData.write("session",[...keys,token+"/position"].map(k=>[k,null]));}};
  }
  return {create,preserveCorrections,statusLabel};
})();
