/* One OCR lane and one translation lane. Each finished section is published and saved independently. */
const FerryFlow=(()=>{
  const schedule=(callback,ms)=>{
    if(FerryDevice.deadline&&globalThis.PanelHost?.chapterDeadline)return FerryDevice.deadline(callback,ms);
    const timer=setTimeout(callback,ms);
    return ()=>clearTimeout(timer);
  };
  function preserveCorrections(regions,previous){
    const edits=previous.filter(r=>r.edited&&(Array.isArray(r.box)||r.unplaced&&Number.isInteger(r.publisherLine)));
    if(!edits.length)return regions;
    const updated=[...regions];
    // OCR retries can briefly publish two nearly identical boxes for one
    // bubble. Applying an old correction to the first overlap causes the
    // correction and its translated text to jump to the wrong line. Pick a
    // clearly best geometric match and leave ambiguous candidates untouched.
    function bestMatch(edit){
      const area=edit.box[2]*edit.box[3];
      const ranked=updated.map((region,index)=>{
        if(!Array.isArray(region.box))return {index,score:0};
        const other=region.box[2]*region.box[3];
        const score=FerryDialogue.coverage(edit.box,region.box)*Math.min(area,other)/Math.max(area,other);
        return {index,score};
      }).filter(row=>row.score>=.75).sort((a,b)=>b.score-a.score);
      if(!ranked.length||ranked[0].score<.78)return null;
      if(ranked[1]&&ranked[1].score>=ranked[0].score*.93)return null;
      return ranked[0];
    }
    for(const edit of edits){
      if(edit.unplaced){
        const index=updated.findIndex(r=>r.publisherLine===edit.publisherLine);
        if(index>=0&&!updated[index].edited)updated[index]={...updated[index],text:edit.text,lang:edit.lang,
          translated:edit.translated,edited:true,incomplete:false,translationIssue:""};
        continue;
      }
      const match=bestMatch(edit);
      if(match&&!updated[match.index].edited)updated[match.index]={...updated[match.index],
        text:edit.text,lang:edit.lang,translated:edit.translated,edited:true,manual:edit.manual,incomplete:false,translationIssue:""};
      else if(edit.manual&&updated.every(region=>!Array.isArray(region.box)||FerryDialogue.coverage(edit.box,region.box)<.15)&&
        !updated.some(region=>Array.isArray(region.box)&&FerryDialogue.coverage(edit.box,region.box)>=.15))updated.push(edit);
    }
    return updated;
  }
  // Providers normally preserve the OCR array order, but a retry, a cloud
  // vision merge, or a model that groups repeated lines can return the same
  // bubbles in another order. Committing those rows by index moves words and
  // their lettering mask to a different bubble. Match by source text and
  // geometry first, and leave an ambiguous row unchanged until it is safe.
  function mergeTranslations(original,translated){
    // A malformed partial result must never shorten or reorder the visible
    // source list. The caller can retry the panel while the original artwork
    // and transcript remain intact.
    if(!Array.isArray(original)||!Array.isArray(translated)||original.length!==translated.length)
      return Array.isArray(original)?original:translated;
    const used=new Set(),out=[];
    const area=box=>Array.isArray(box)?Math.max(0,box[2])*Math.max(0,box[3]):0;
    const center=(box,axis)=>Array.isArray(box)?box[axis]+box[axis+2]/2:Infinity;
    const same=(a,b)=>{
      if(typeof a!=="string"||typeof b!=="string")return false;
      try{return FerryDialogue.equivalent(a,b)||FerryDialogue.normalize(a)===FerryDialogue.normalize(b);}catch{return a.trim()===b.trim();}
    };
    for(let index=0;index<original.length;index++){
      const source=original[index];
      // Identical transcript-only reactions have no geometry. Preserve
      // their distinct publisher IDs even when a provider reorders them.
      if(Number.isInteger(source?.publisherLine)){
        const matches=translated.flatMap((row,i)=>!used.has(i)&&row?.publisherLine===source.publisherLine&&
          same(source.text,row.text)?[i]:[]);
        if(matches.length===1)used.add(matches[0]);
        out.push(source.edited||matches.length!==1?source:translated[matches[0]]);
        continue;
      }
      const ranked=translated.map((row,candidate)=>{
        if(used.has(candidate)||!row||Number.isInteger(row.publisherLine))return {candidate,score:-Infinity};
        const text=same(source?.text,row.text),overlap=Array.isArray(source?.box)&&Array.isArray(row.box)?
          FerryDialogue.coverage(source.box,row.box):0;
        const sizes=area(source?.box)&&area(row.box)?Math.min(area(source.box),area(row.box))/Math.max(area(source.box),area(row.box)):0;
        const distance=Array.isArray(source?.box)&&Array.isArray(row.box)?
          Math.abs(center(source.box,0)-center(row.box,0))+Math.abs(center(source.box,1)-center(row.box,1)):1;
        // Source text is the identity. Geometry disambiguates repeated words.
        // Index is only a small tie breaker when both signatures agree.
        const score=(text?4:0)+overlap*3+sizes-distance*.25+(candidate===index?.15:0);
        return {candidate,score,text,overlap};
      }).filter(row=>Number.isFinite(row.score)).sort((a,b)=>b.score-a.score);
      const best=ranked[0],next=ranked[1];
      if(source?.edited){
        // Reserve the provider row belonging to a manual edit so a repeated
        // source line later in the same panel cannot consume it.
        if(best?.text&&(best.overlap>=.18||best.candidate===index))used.add(best.candidate);
        out.push(source);continue;
      }
      const textMatches=ranked.filter(row=>row.text);
      const uniqueText=textMatches.length===1;
      const reliable=best&&best.text&&(uniqueText||best.overlap>=.18||next&&!next.text&&best.candidate===index||best.candidate===index&&best.overlap>=.08);
      // Two identical source rows with equally plausible boxes are unsafe to
      // assign. Keeping the original row avoids a visible word swap.
      const ambiguous=!uniqueText&&best&&next&&next.text&&Math.abs(best.score-next.score)<.35;
      if(!reliable||ambiguous){out.push(source);continue;}
      used.add(best.candidate);out.push(translated[best.candidate]);
    }
    return out;
  }
  function statusLabel(status){
    if(status.complete)return status.failed+status.partial>0?"Review needed":"Ready";
    return status.running?"Preparing chapter":"Paused";
  }
  function needsReview(item){
    return !!(item.ocr==="failed"||item.ocrReview||item.placementReview||item.translationIssue||
      item.regions?.some(r=>r.incomplete||r.translationIssue));
  }
  function canRetry(item){
    if(item.ocr==="failed")return true;
    if(item.type==="text")return !!item.translationIssue;
    if(item.regions?.some(r=>!r.incomplete&&r.translationIssue))return true;
    return !item.detailedRetry&&needsReview(item);
  }
  const knownSound=region=>typeof FerryHorde!=="undefined"&&FerryHorde.soundEffect(region.text,"en",FerryDialogue.isEffect(region),region.graphic);
  const personal=(row,lookup)=>row.edited||row.manual||row.chapterTerm||row.translationProvider==="Saved translation"||
    row.translationProvider==="Manual correction"||lookup?.has(row.text);
  function contextRows(items,lookup){
    return items.flatMap(it=>{
      const lettering=it.type==="image";
      return (lettering?it.regions||[]:[it]).filter(r=>!r.incomplete&&!personal(r,lookup)&&r.text?.trim()&&!knownSound(r))
        .map(r=>({lang:r.lang,text:r.text,lettering,caption:lettering&&FerryDialogue.caption(r)}));
    });
  }
  function effectHistory(items){
    return items.flatMap(item=>item.regions||[]).filter(r=>FerryDialogue.isEffect(r)&&!r.incomplete).map(r=>r.text).slice(-5);
  }
  // Keep the original bilingual line as the evidence for a name. Never
  // manufacture a word alignment or apply substring substitutions to prose.
  const term=word=>word.replace(/^([가-힣]{2,5})(?:에게|한테|이|가|을|를|의|아|야|은|는|도|만|와|과|잖아)$/u,"$1").toLowerCase();
  const nameIntro=/(?:^|\s)(?:me llamo|mi nombre es|soy|my name is|call me|i am|i['’]m|je m['’]appelle|mon nom est|ich hei(?:ße|sse)|mi chiamo|me chamo|meu nome é|mă numesc|меня зовут|мене звати|nazywam się|benim adım|اسمي|tôi tên là|nama saya)\s+([\p{L}\p{M}]{2,})(?![\p{L}\p{M}])/iu;
  const introductionsCJK=/(?:^|[、。！？「，,\s])(?:(?:私|僕|俺)(?:の名前)?は|(?:我的名字(?:叫|是)|我叫))\s*([\p{Script=Han}\p{Script=Katakana}ー]{2,10})(?=です|だ|と(?:言|い)い|[.。！!？?、，…」,\s]|$)/u;
  const memoryTerms=new WeakMap();
  function termsFor(row){
    const text=row.text;
    const prior=memoryTerms.get(row);
    if(prior?.text===text&&prior.lang===row.lang)return prior;
    const words=(text.match(/[\p{L}\p{M}]{2,}/gu)||[]).map(term);
    // Let online scenes remember the same explicit introductions as the
    // offline vocabulary, even after a switch to an honorific or a particle.
    const lang=row.lang?.split("-")[0];
    const introduced=lang&&FerryDialogue.introduced?.(text,lang);
    const name=introduced||nameIntro.exec(text)?.[1];
    const cjk=introduced&&["ko","zh","ja"].includes(lang)?introduced:introductionsCJK.exec(text)?.[1];
    const info={text,lang:row.lang,words,name:name&&term(name),cjk};
    memoryTerms.set(row,info);
    return info;
  }
  // Walk Unicode code points. A rare ideograph may occupy two UTF-16
  // units, but just one character in a recurring name or place.
  function glyphPairs(text,visit){
    for(const run of text.match(/[\p{Script=Han}\p{Script=Katakana}ー]{2,}/gu)||[]){
      let prev="";
      for(const glyph of run){if(prev)visit(prev+glyph);prev=glyph;}
    }
  }
  function chapterContext(doc,first,target,scene,limit=1050,lookup){
    const title=doc.privateTitle||lookup?.has(doc.title)?"":(doc.title||"").slice(0,160);
    const heading=title&&doc.translatedTitle&&doc.translatedTitle!==doc.title?
      title+" → "+doc.translatedTitle.slice(0,160):title;
    // Keep website paragraphs in the same voice, without mixing publisher
    // navigation into a comic's dialogue or vice versa.
    const prose=!doc.comic&&scene.every(it=>it.type==="text");
    const previous=doc.items.slice(0,first).filter(it=>it.outputTarget===target)
      .flatMap(it=>prose?(it.type==="text"?[it]:[]):it.regions||[])
      .filter(r=>r.text&&r.translated&&!r.translationIssue&&!r.aiIssue&&!r.incomplete&&!personal(r,lookup)&&r.text!==r.translated&&
        (!FerryDialogue.isEffect(r)||r.graphic?.print&&!knownSound(r)));
    // Keep an earlier translation of a recurring name or term even when it
    // last appeared many panels ago. Korean particles vary with a name's role.
    const dialogue=contextRows(scene,lookup);
    const current=dialogue.map(row=>row.text.replace(/\s/gu,"")).join("\n");
    const words=dialogue.flatMap(row=>row.text.match(/[\p{L}\p{M}]{2,}/gu)||[]);
    const terms=new Set(words.filter(word=>/^[가-힣]{2,8}$|^\p{Lu}\p{L}{2,}$/u.test(word)).map(term));
    const names=new Set(words.map(term));
    const references=[],named=[];
    for(let i=0;i<previous.length;i++){
      const row=previous[i],entry=termsFor(row);
      if(i<previous.length-10&&entry.words.some(word=>terms.has(word)))references.push(row);
      // Prioritize an actual introduction over coincidental common bigrams.
      if(entry.name&&names.has(entry.name)||entry.cjk&&current.includes(entry.cjk))named.push(row);
    }
    // A one-syllable noun with a particle or an unspaced possessive
    // can recur after a long scene change. Prefer its earlier complete usage.
    const shortNouns=text=>Array.from(text.matchAll(/(?:^|\s|의)([가-힣])[을를만](?![가-힣])/gu),m=>m[1]);
    const nouns=new Set(dialogue.flatMap(row=>shortNouns(row.text)));
    const phrases=new Set(dialogue.flatMap(row=>row.text.match(/[가-힣]+의\s*[가-힣]/gu)||[])
      .map(phrase=>phrase.replace(/\s/gu,"")));
    const earlier=[];
    for(const row of previous){
      if(!phrases.size&&!nouns.size)break;
      if(nouns.size)for(const noun of shortNouns(row.text)){
        if(nouns.delete(noun))earlier.push(row);
      }
      const source=row.text.replace(/\s/gu,"");
      for(const phrase of phrases){
        if(!source.includes(phrase))continue;
        earlier.push(row);
        phrases.delete(phrase);
      }
    }
    // A name can recur inside a compound long after the introduction.
    // Keep the original exchange even when OCR omitted spaces or a title
    // or a school name now follows the name instead of a particle.
    // Japanese and Chinese frequently have no space on either side of a
    // name. Keep the first earlier use of a recurring two-glyph
    // term even when it appeared well before the current exchange.
    const characters=/[\p{Script=Han}\p{Script=Katakana}]/u;
    const recurring=[];
    if(characters.test(current)){
      const terms=new Set();
      glyphPairs(current,pair=>terms.add(pair));
      for(const row of previous){
        if(!terms.size)break;
        if(!characters.test(row.text))continue;
        const before=terms.size;
        glyphPairs(row.text,pair=>terms.delete(pair));
        if(before===terms.size)continue;
        recurring.push(row);
        if(recurring.length===3)break;
      }
    }
    const addressed=dialogue.flatMap(row=>Array.from(row.text.matchAll(/([가-힣]{2,5})\s+(?:[가-힣]{1,4})?님/gu),m=>m[1]));
    const introductions=[],namedReferences=new Map();
    if(/[가-힣]/u.test(current))for(const row of previous){
      const name=row.text.match(/(?:^|\s)(?:나는|저는|난|전)\s*([가-힣]{2,4})(?:이다|입니다|이네|이라네|올시다)\s*[.!…]*$/u)?.[1]||
        row.text.match(/(?:^|[^가-힣])([가-힣]{2,5}?)이?라고\s*소개/u)?.[1]||
        row.text.match(/(?:내|제)\s*이름은\s*([가-힣]{2,5}?)(?:이다|입니다)?[.!…]*$/u)?.[1]||
        row.text.match(/^([가-힣]{2,4})[.!…]*$/u)?.[1];
      if(name&&current.includes(name))introductions.push(row);
      for(const person of addressed){
        if(!namedReferences.has(person)&&row.text.includes(person))namedReferences.set(person,row);
      }
      // The title can disappear when a speaker switches from addressing
      // a character to describing their possessions much later.
      for(const [,name] of row.text.matchAll(/(?:^|[^가-힣])([가-힣]{2,5})\s*님/gu)){
        if(terms.has(name))namedReferences.set(name,row);
      }
      // Save one relevant example per matching stem. Otherwise several
      // common words in the recent scene can displace an earlier character.
      for(const match of row.text.matchAll(/(?:^|\s)([가-힣]{2,4})(?:와|과|야|아|에게|한테)(?![가-힣])/gu)){
        if(terms.has(match[1]))namedReferences.set(match[1],row);
      }
    }
    const history=new Map();
    let remaining=limit-heading.length;
    for(const row of [...previous.slice(-2).reverse(),...named.slice(-2).reverse(),...introductions.slice(0,3),...namedReferences.values(),...recurring,...previous.slice(-10,-2).reverse(),
      ...earlier,...references.slice(-5).reverse(),...previous.slice(0,2).reverse()]){
      const pair=row.text+" → "+row.translated;
      if(history.has(pair)||pair.length+1>remaining)continue;
      history.set(pair,row);
      remaining-=pair.length+1;
    }
    // Choose by relevance but always replay previous turns in reading order.
    const timeline=previous.filter(row=>history.get(row.text+" → "+row.translated)===row);
    if(prose&&!timeline.length&&previous.length){
      // If even one full paragraph exceeds the budget, keep its final
      // translated sentence as a style cue, never a guessed alignment.
      const ending=previous.at(-1).translated.slice(-(remaining+1)).match(/[^。！？.!?\n]+[。！？.!?]+[”’»」』"']*\s*$/u)?.[0].trim();
      const cue="Prior style (reference only): "+ending;
      if(ending&&cue.length+1<=remaining)return [heading,cue].filter(Boolean).join("\n");
    }
    return [heading,...timeline.map(row=>row.text+" → "+row.translated)].filter(Boolean).join("\n");
  }
  function lineContext(doc,index,region,savedPhrases){
    const lookup=FerryDialogue.savedLookup(savedPhrases,doc.target);
    const lines=doc.items[index].regions||[];
    const j=lines.indexOf(region);
    const split=j>=0?j:lines.filter(r=>r.box?.[1]<region.box?.[1]).length;
    const before={type:"image",regions:lines.slice(0,split)};
    const after={type:"image",regions:lines.slice(split+Number(j>=0))};
    return {
      chapter:chapterContext(doc,index,doc.target,[{type:"image",regions:[region]}],1050,lookup),
      neighbors:{
        effects:effectHistory([...doc.items.slice(Math.max(0,index-5),index),before]),
        before:contextRows([...doc.items.slice(Math.max(0,index-4),index),before],lookup),
        after:contextRows([after,...doc.items.slice(index+1,index+5)],lookup)
      }
    };
  }
  async function create(snapshot,scanOptions,events,saved,initialBlobs={}){
    const doc=FerryLanguage.describe(snapshot,scanOptions),token=saved?.token||("chapter-"+Date.now().toString(36)+"-"+Math.random().toString(36).slice(2,9));
    if(saved&&saved.recognition!==doc.recognition)saved={...saved,titleDone:false,translatedTitle:"",engines:[]};
    const keys=doc.items.map((_,i)=>token+"/"+i),dirty=new Map(),engines=new Set(saved?.engines||[]),images=new Map();
    const retryEdits=new Map(),visionAttempts=new Set(),beforeRetry=new Map();
    let retryTimer=null,retryPhase="",restartCount=0;
    const artworkEdition=doc.comic||doc.items.length===1&&doc.items[0].type==="image";
    let target=saved?.target||"",options=saved?.options||{},override=saved?.override||"",priority=saved?.priority??0;
    let lookup=FerryDialogue.savedLookup(options.savedPhrases,target);
    let running=false,manualPause=false,resumeOnVisible=false,pass=0,recognizing=false,translating=false,scanCancel=null,titleDone=!!saved?.titleDone,error="",phase="",complete=false,bytes=0;
    let firstArtwork=false,visionAbort,visionIssue="",visionPausedUntil=0,scanPhase="";
    let writes=Promise.resolve(),timer=null,revision=0,disposed=false,sceneWait;
    if(saved){
      doc.translationNotes=options.translationNotes;
      const rows=await FerryData.read("session",keys);
      if(saved.recognition===doc.recognition){
        rows.forEach((v,i)=>{if(v)doc.items[i]=v;});
      }else{
        rows.forEach((row,i)=>rememberCorrections(i,row));
        await FerryData.write("session",keys.map(k=>[k,null]));
      }
      for(const [i,row] of saved.pendingEdits||[]){
        if(doc.items[i]?.ocr==="pending")rememberCorrections(i,row,row.target);
      }
      doc.translatedTitle=saved.translatedTitle||"";doc.sourceRevision=saved.sourceRevision||"";
      if(saved.privateTitle)doc.privateTitle=true;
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
        (item.ocr==="failed"||item.ocrReview||item.regions?.some(region=>region.incomplete||region.unplaced&&!region.edited))&&
        !visionAttempts.has(i)&&Date.now()>=visionPausedUntil&&typeof FerryCloudAI!=="undefined"&&FerryCloudAI.available();
    };
    const state=i=>{
      const it=doc.items[i];
      if(it.ocr==="failed")return needsVision(i)?"translate":"failed";
      if(it.promotion)return "skipped";
      if(it.ocr==="pending")return "scan";
      if(!target||it.outputTarget!==target)return "translate";
      return needsReview(it)?"partial":"ready";
    };
    function getStatus(){
      let ready=0,scanned=0,failed=0,partial=0,panels=0,skipped=0,issue="",scanIssue="",aiIssue=options.cloudFallback||"";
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
      return {ready,scanned,panels,failed,partial,issue,scanIssue,aiIssue,visionIssue,total:doc.items.length-skipped,running,error,phase:retryPhase||phase||scanPhase,complete,target,priority,
        retryable:complete&&doc.items.some(canRetry)};
    }
    function flush(){
      clearTimeout(timer);timer=null;if(dirty.size){const rows=[...dirty];dirty.clear();writes=writes.catch(()=>{}).then(()=>FerryData.write("session",rows));}return writes;
    }
    // Let the native shell protect only the active translation. A retry or a
    // restored chapter has its own run so a delayed Pause cannot stop it.
    let run="",lastProgress="",lastDetail="",lastReportAt=0;
    function sendWork(data){
      const message={token,run,...data};
      try{
        if(globalThis.PanelHost?.translationWork)PanelHost.translationWork(JSON.stringify(message));
        else globalThis.webkit?.messageHandlers?.panel?.postMessage({kind:"translationWork",...message});
      }catch{} // The chapter is still usable if the host is detaching.
    }
    function reportWork(detail=""){
      if(!run)return;
      // Some language packs take much longer than a single panel. Renew
      // Android's CPU protection on real progress even when the counters
      // have not advanced. Never send text, URLs or phase labels to the host.
      if(detail&&(!globalThis.PanelHost?.translationWork||!globalThis.document?.hidden||
        detail===lastDetail||Date.now()-lastReportAt<15000))return;
      const {scanned,panels,ready,partial,failed,total}=getStatus();
      const processed=ready+partial+failed,scanning=!target,progress=[scanning,scanned,processed,total].join("/");
      if(!detail&&progress===lastProgress)return;
      lastProgress=progress;lastReportAt=Date.now();
      if(detail)lastDetail=detail;
      sendWork({running:true,scanning,scanned,panels,processed,total});
    }
    function pauseFromNotification(request){
      if(!run||request?.run!==run||complete)return;
      // Older hosts sent no manual flag; treat those callbacks as an explicit
      // notification pause. Newer hosts mark service interruptions so the
      // foreground return can restart the saved run.
      const manual=request?.manual!==false;
      pause(manual);
      resumeOnVisible=!manual;
      events.header?.();
    }
    function saveHidden(){
      if(globalThis.document?.hidden&&!complete){flush();events.header?.();}
    }
    function startWork(){
      if(complete||!(globalThis.PanelHost?.translationWork||globalThis.webkit?.messageHandlers?.panel))return;
      // On Android the user may switch apps before picking a target.
      // Keep the same foreground service through the scan → translation handoff.
      if(!target&&(!globalThis.PanelHost?.translationWork||!doc.items.some(it=>it.ocr==="pending")))return;
      if(run){reportWork();return;}
      run=token+"-"+pass+"-"+Math.random().toString(36).slice(2);
      globalThis.panelPauseTranslation=pauseFromNotification;
      globalThis.document?.addEventListener?.("visibilitychange",saveHidden);
      reportWork();
    }
    function stopWork(){
      if(!run)return;
      sendWork({running:false});
      run=lastProgress=lastDetail="";lastReportAt=0;
      if(globalThis.panelPauseTranslation===pauseFromNotification)delete globalThis.panelPauseTranslation;
      globalThis.document?.removeEventListener?.("visibilitychange",saveHidden);
    }
    function saveItem(i){
      const it=doc.items[i];dirty.set(keys[i],{...it,regions:it.regions?.map(r=>({...r}))});
      if(run&&globalThis.document?.hidden){
        if(dirty.size===1)Promise.resolve().then(flush);
      }
      else if(!timer)timer=setTimeout(flush,100);
    }
    function changed(i){saveItem(i);reportWork();events.item?.(i);events.status?.();}
    // Let the reader see recognized sounds and validated first drafts
    // immediately. Only the final translation sets outputTarget.
    function showDraft(i,rows){
      const item=doc.items[i];
      if(!item.regions||!rows)return;
      let updated=false;
      item.regions=item.regions.map((r,j)=>{
        const draft=rows[j];
        if(r.edited||draft?.text!==r.text||!draft.translated||draft.translated===r.translated)return r;
        updated=true;
        const copy={...r,translated:draft.translated};
        if(draft.translationProvider==="On-device preview")copy.translationProvider=draft.translationProvider;
        else if(copy.translationProvider==="On-device preview")delete copy.translationProvider;
        return copy;
      });
      if(updated)events.item?.(i);
    }
    function showSounds(i){
      const item=doc.items[i];
      if(!target||!item.regions?.length||typeof FerryHorde==="undefined")return;
      const recent=effectHistory(doc.items.slice(Math.max(0,i-5),i));
      for(const row of item.regions){
        if(row.incomplete||row.edited||!FerryDialogue.isEffect(row))continue;
        const text=lookup?.(row.text,row.lang)||FerryHorde.soundEffect(row.text,target,true,row.graphic,recent);
        recent.push(row.text);
        if(text)row.translated=text;
      }
    }
    function header(){return {stage:"live",token,snapshot,scanOptions,recognition:doc.recognition,target,options,override,priority,titleDone,translatedTitle:doc.translatedTitle||"",sourceRevision:doc.sourceRevision||"",engines:[...engines],
      privateTitle:doc.privateTitle,pendingEdits:retryEdits.size?[...retryEdits]:undefined};}
    const valid=stamp=>!disposed&&running&&pass===stamp;
    function saveBlob(i,blob){
      events.blob?.(i,blob);
      if(blob.size>12*1048576)return;
      if(images.has(i)){bytes-=images.get(i).size;images.delete(i);}
      images.set(i,blob);bytes+=blob.size;
      while(bytes>18*1048576||images.size>6){const k=images.keys().next().value;bytes-=images.get(k).size;images.delete(k);}
    }
    async function recognize(stamp){
      if(recognizing||!valid(stamp))return;recognizing=true;
      let scanning="";
      try{await FerryLanguage.analyze(snapshot,()=>{},()=>valid(stamp),FerryDevice,scanOptions,{page:doc,priority:()=>priority,
        start:i=>{
          scanning="Scanning section "+(i+1);
          scanPhase=scanning;events.status?.();
        },
        tile:percent=>{
          if(!valid(stamp))return;
          if(percent>0)reportWork("scan/"+scanning+"/"+percent);
          scanPhase=scanning+" · "+percent+"%";events.status?.();
        },
        onCancel:cb=>scanCancel=cb,localBlob:(it,i)=>initialBlobs[it.src]||images.get(i),blob:saveBlob,ready:i=>{
          if(!valid(stamp))return;
          const it=doc.items[i],previous=retryEdits.get(i),old=beforeRetry.get(i);
          if(old){
            beforeRetry.delete(i);
            // A second pass must not discard a good line, its edit, or
            // a safe page-text fallback just to remove a warning.
            const missing=old.regions?.filter(r=>!r.incomplete&&r.text&&
              !it.regions?.some(next=>!next.incomplete&&(
                Number.isInteger(r.publisherLine)?next.publisherLine===r.publisherLine:
                r.box&&next.box?FerryDialogue.coverage(r.box,next.box)>.65:next.text===r.text)));
            // Keep genuinely new, disjoint finds even when a later pass
            // skipped an earlier bubble. Never cross image boundaries or
            // combine overlapping masks from two different segmentations.
            if(it.ocr==="ready"&&it.digest&&it.digest===old.digest&&missing?.length&&it.regions?.length&&
               missing.every(r=>r.box&&!r.seam&&!r.unplaced&&it.regions.every(next=>next.box&&!next.seam&&
                 !next.unplaced&&FerryDialogue.coverage(r.box,next.box)===0))){
              it.regions=[...it.regions,...missing].sort((a,b)=>a.box[1]-b.box[1]||a.box[0]-b.box[0]);
              it.ocrReview=true;
            }else if(it.ocr==="failed"||it.digest===old.digest&&(missing?.length||!it.regions?.length)){
              doc.items[i]={...old,detailedRetry:true};
              retryEdits.delete(i);changed(i);pump(stamp);return;
            }
          }
          if(previous&&it.ocr==="ready"){
            retryEdits.delete(i);
            if(target===previous.target&&it.digest===previous.digest)it.regions=preserveCorrections(it.regions,previous.regions);
          }
          showSounds(i);changed(i);pump(stamp);
        }});
      }catch(e){if(valid(stamp))recoverException(e,stamp);}
      finally{if(pass===stamp){
        recognizing=false;scanCancel=null;scanPhase="";events.status?.();
        if(!target&&planRecovery(stamp))return;
        if(!target&&run){
          try{await flush();}catch(e){if(valid(stamp)){error=e.message;pause();}}
          if(pass===stamp&&!target)stopWork();
        }
        pump(stamp);
      }}
    }
    function ordered(){return doc.items.map((_,i)=>(i+priority)%doc.items.length);}
    function clearSceneWait(){
      if(sceneWait)sceneWait.timer();
      sceneWait=null;
    }
    // Wait briefly for the next turn, not for the entire next scan. Keep
    // the same deadline when intervening empty panels finish or OCR stalls.
    function waitForScene(first,stamp){
      if(sceneWait?.first===first)return !sceneWait.expired;
      clearSceneWait();
      const wait={first,expired:false};
      sceneWait=wait;
      wait.timer=schedule(()=>{
        if(!valid(stamp)||sceneWait!==wait)return;
        wait.expired=true;
        pump(stamp);
      },options.hordeMode==="fast"?(firstArtwork?850:300):firstArtwork?2400:750);
      return true;
    }
    async function enhance(i,stamp){
      const item=doc.items[i],controller=new AbortController();
      visionAttempts.add(i);visionAbort={controller,i};
      phase="Reading panels with Context AI";events.status?.();
      try{
        const context=contextRows(doc.items.slice(Math.max(0,i-1),i+2).filter(it=>it.type==="image"),lookup)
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
          context,chapterKey:options.chapterKey,regions:item.regions||[],trim:item.promotionTop||0},controller.signal,showTile);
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
    // Keep one foreground run through recovery. Retry only failed work,
    // respect provider cooldowns, and stop on account or permission errors.
    const permanent=message=>/quota|allowance|daily limit|sign in|verif(?:y|ied)|permission|denied|paused|cancelled|no translation model|unsupported|not supported|API key|billing/i.test(message);
    const transient=message=>!permanent(message)&&/timed? ?out|too long|offline|network|connection|fetch|busy|unavailable|could not (?:reach|accept|produce)|incomplete|did not respond|retry remaining|temporar|server error/i.test(message);
    function cancelWait(){
      if(retryTimer!==null)retryTimer();
      retryTimer=null;retryPhase="";
      globalThis.removeEventListener?.("online",wakeRecovery);
    }
    function wakeRecovery(){
      if(retryTimer===null)return;
      cancelWait();
      if(!running||disposed||complete)return;
      if(doc.items.some(it=>it.ocr==="pending"))recognize(pass);
      pump(pass);events.status?.();
    }
    function waitForRecovery(delay,scanning){
      retryPhase=scanning?"Rescanning missed text":"Retrying unfinished translations";
      const offline=delay>0&&globalThis.navigator?.onLine===false;
      retryTimer=schedule(wakeRecovery,offline?Math.max(15000,delay):delay);
      if(offline)globalThis.addEventListener?.("online",wakeRecovery);
      events.status?.();
    }
    function recoverException(e,stamp){
      const message=e?.message||"Translation was unavailable for this passage.";
      if(valid(stamp)&&transient(message)&&restartCount<2){
        if(retryTimer===null)waitForRecovery(++restartCount===1?500:2500,doc.items.some(it=>it.ocr==="pending"));
        return;
      }
      error=message;pause();
    }
    function planRecovery(stamp){
      if(!valid(stamp)||recognizing||translating||complete)return false;
      if(retryTimer!==null)return true;
      let scanning=false,delay=-1;
      for(const [i,it] of doc.items.entries()){
        if(it.promotion||it.ocr==="pending")continue;
        const failed=it.ocr==="failed";
        const problem=it.translationIssue||it.regions?.find(r=>r.translationIssue)?.translationIssue||"";
        const review=it.ocrReview||it.placementReview||it.regions?.some(r=>r.incomplete)||
          /clearer source|source language uncertain/i.test(problem);
        const attempts=it.scanRetries||0;
        if(it.type==="image"&&typeof FerryLanguage.analyze==="function"&&(failed&&attempts<2&&!permanent(it.ocrIssue)||
          !failed&&review&&!it.detailedRetry&&(!it.scanRefined||it.placementReview)&&scanOptions.ocrDetail!=="detailed"&&
          !it.regions?.some(r=>r.seam||r.visionTarget||r.edited&&!it.digest)&&!doc.items[i-1]?.regions?.some(r=>r.seam))){
          if(!failed)beforeRetry.set(i,{...it,regions:it.regions?.map(r=>({...r}))});
          it.scanRetries=attempts+1;
          it.ocrReview=true;
          // A local reread never renews consent or spends a second image allowance.
          const tried=visionAttempts.has(i);
          resetPanel(i);
          if(tried)visionAttempts.add(i);
          scanning=true;delay=Math.max(delay,failed?(attempts?1800:350):0);
        }else if(target&&!failed&&problem&&transient(problem)&&(it.translationRetries||0)<2){
          const cooldown=options.engine==="horde"&&typeof FerryHorde!=="undefined"?
            FerryHorde.retryDelay?.():FerryDevice.retryDelay?.(options.engine);
          if(cooldown>90000)continue;
          it.translationRetries=(it.translationRetries||0)+1;
          delete it.outputTarget;changed(i);
          delay=Math.max(delay,cooldown||0,it.translationRetries===1?500:2500);
        }
      }
      if(delay<0)return false;
      waitForRecovery(delay,scanning);return true;
    }
    async function pump(stamp){
      if(!valid(stamp)||!target||translating||error||complete||retryTimer!==null)return;translating=true;
      try{
        while(valid(stamp)&&!error){
          const ids=ordered().filter(i=>state(i)==="translate");
          const horde=options.engine==="horde"&&typeof FerryHorde!=="undefined"?FerryHorde:null;
          const fallback=override||doc.lang;
          // Headings have their own translation context. Start that request
          // while the first images are still being scanned, without pulling
          // in a footer on the far side of the pending artwork.
          const intro=horde&&recognizing&&doc.comic&&!firstArtwork&&!titleDone&&!priority&&
            doc.title&&fallback&&fallback!=="und";
          if(!intro&&!ids.length&&recognizing)break;
          const contextAI=options.engine==="horde"||options.engine==="ai"||
            options.contextAI&&FerryDevice.contextReady?.()!==false;
          // A later image retry can involve several slow network crops.
          // Publish the readable part of the current scene before starting it.
          const vision=ids.findIndex(needsVision);
          const hasDialogue=vision>0&&ids.slice(0,vision).some(i=>doc.items[i].regions?.some(r=>!r.incomplete&&r.text));
          const imageAI=vision>=0&&!hasDialogue?ids[vision]:undefined;
          const openingPanel=doc.comic&&!firstArtwork?ids.find(i=>doc.items[i].type==="image"&&doc.items[i].regions?.length):undefined;
          if(!intro&&doc.comic&&!firstArtwork&&recognizing&&openingPanel===undefined&&imageAI===undefined)break;
          const cloudDraft=options.hordeMode==="all"&&typeof FerryCloudAI!=="undefined"&&FerryCloudAI.available();
          const limit=cloudDraft?8:horde?.maxLines||8;
          let selected,heldFragment=false;
          if(imageAI!==undefined)selected=[imageAI];
          else if(intro){
            const firstImage=doc.items.findIndex(it=>it.type==="image");
            selected=ids.slice(0,limit-1).filter(i=>i<firstImage);
          }else if(openingPanel!==undefined&&!contextAI)selected=[openingPanel];
          else{
            const heading=contextAI&&!horde&&!doc.comic&&!titleDone&&doc.title&&fallback&&fallback!=="und"&&
              fallback!==target&&doc.items[ids[0]]?.type==="text";
            const available=contextAI||titleDone?limit-Number(!!heading):2;
            selected=ids.slice(0,hasDialogue?Math.min(vision,available):available).filter(i=>i>=priority||ids[0]<priority);
          }
          if(contextAI){
            // A footer or a later retry can sit beyond unscanned panels or
            // a finished scene. Neither should shorten the current exchange.
            const gap=selected.findIndex((i,n)=>{
              if(!n||i<=selected[n-1]+1)return false;
              const between=doc.items.slice(selected[n-1]+1,i);
              return between.some(it=>it.ocr==="pending")||contextRows(between).length;
            });
            if(gap>0)selected.length=gap;
            // Finish a scene before constructing the next prompt so its
            // translated names are available, even when OCR runs far ahead.
            let lines=0,characters=0;
            for(const [index,id] of selected.entries()){
              for(const region of doc.items[id].regions||[]){
                if(region.incomplete||!region.text?.trim()||personal(region,lookup)||knownSound(region))continue;
                lines++;characters+=region.text.length;
              }
              if(index&&(lines>limit||horde&&characters>horde.maxCharacters(lines))){
                selected.length=index;break;
              }
            }
            // Avoid cutting a sentence between requests when it spans panels.
            // Only defer a trailing fragment if the next panel has dialogue.
            const following=ids[selected.length];
            const lastSelected=selected.at(-1);
            const nextPending=recognizing&&doc.items[lastSelected+1]?.ocr==="pending";
            if(selected.length>1&&(doc.items[following]?.regions?.length||nextPending)){
              const boundary=selected.findLastIndex(i=>{
                const text=doc.items[i].regions?.findLast(r=>!knownSound(r))?.text||"";
                // A period after a Korean topic can mark a dramatic pause.
                // Keep its following action in the same request.
                return /[.!?。！？…][”’»"']*$/u.test(text)&&!/[가-힣][은는]\.$/u.test(text);
              });
              if(boundary>=0&&boundary<selected.length-1){
                const complete=contextRows(selected.map(i=>doc.items[i])).length>=8;
                selected.length=boundary+1;
                heldFragment=complete;
              }
            }
          }
          const first=selected[0]??0,last=selected.at(-1)??0;
          const lookahead=doc.items.slice(last+1,last+5);
          if(imageAI===undefined){
            const blanks=selected.filter(i=>doc.items[i].type==="image"&&!doc.items[i].regions.length);
            if(blanks.length){
              blanks.forEach(i=>{doc.items[i].outputTarget=target;changed(i);});
              continue;
            }
          }
          if(!contextAI&&recognizing&&lookahead.some(it=>it.ocr==="pending")&&
            selected.some(i=>doc.items[i].regions?.some(r=>/^끊지\s*마(?:세요)?[.!…]*$/u.test(r.text)))&&
            ![...selected.map(i=>doc.items[i]),...lookahead].some(it=>it.regions?.some(r=>r.text==="말")))break;
          // Use spare capacity when scanning is ahead, but never hold a
          // full eight-line scene waiting for extra panels.
          if(!intro&&!heldFragment&&vision<0&&contextAI&&recognizing&&lookahead.some(it=>it.ocr==="pending")){
            const count=contextRows(selected.map(i=>doc.items[i]),lookup).length;
            if(count&&count<(firstArtwork?8:4)&&waitForScene(first,stamp))break;
          }
          clearSceneWait();
          const includeTitle=imageAI===undefined&&(openingPanel===undefined||contextAI)&&!titleDone&&!!fallback&&fallback!=="und";
          if(imageAI!==undefined){
            await enhance(imageAI,stamp);
            if(!valid(stamp))return;
            if(state(imageAI)==="failed"){changed(imageAI);continue;}
          }
          if(imageAI!==undefined&&!doc.items[imageAI].regions?.length){
            doc.items[imageAI].outputTarget=target;changed(imageAI);continue;
          }
          if(!selected.length&&(!includeTitle||!fallback||fallback==="und")){
            if(recognizing||doc.items.some(it=>it.ocr==="pending"))break;
            titleDone=true;doc.translatedTitle=doc.translatedTitle||doc.title;break;
          }
          const subset={title:includeTitle?doc.title:"",lang:fallback,items:selected.map(i=>doc.items[i])};
          // A subjectless conditional can resume the previous first-person
          // narrator after several art-only panels. Bound the extended local
          // lookback to this construction instead of enlarging every scene.
          const resumeNarrator=!contextAI&&subset.items.some(item=>item.regions?.some(row=>/라면|기꺼이/u.test(row.text)));
          const neighbors={before:contextRows(doc.items.slice(Math.max(0,first-(contextAI?16:resumeNarrator?12:6)),first),lookup),
            effects:effectHistory(doc.items.slice(Math.max(0,first-5),first)),
            after:contextRows(lookahead,lookup)};
          // Keep the title and relevant introductions in the cloud budget,
          // instead of letting the transport trim away older turns blindly.
          const chapter=contextAI?chapterContext(doc,first,target,subset.items,horde?1050:550,lookup):"";
          const retrying=subset.items.some(it=>it.translationIssue||it.detailedRetry);
          const vocabulary=!options.fresh&&!retrying&&FerryDialogue.chapterVocabulary(doc.items,first,subset.items,target,lookup);
          phase="Translating text and dialogue";events.status?.();
          const result=await FerryDevice.translate(subset,target,override,(p,d,t)=>{
            if(valid(stamp)){
              if(t>0&&d>0)reportWork("translate/"+p+"/"+d+"/"+t);
              phase=t&&d?p+" · "+d+" / "+t:p;events.status?.();
            }
          },events.packs,()=>valid(stamp),{...options,neighbors,chapter,vocabulary,prose:!doc.comic,retrying,
            retryBeforeOffline:!retrying&&selected.length>0,preview:items=>{
            if(valid(stamp))selected.forEach((i,j)=>showDraft(i,items[j].regions));
          }});
          if(!valid(stamp))return;
          phase="";
          if(includeTitle){
            doc.translatedTitle=result.translatedTitle||doc.title;
            if(result.privateTitle)doc.privateTitle=true;else delete doc.privateTitle;
            titleDone=true;events.header?.();
          }
          if(!result.engine.startsWith("Page is already")&&!result.engine.startsWith("Original where")){
            for(const provider of result.engine.split(" · "))engines.add(provider);
          }
          doc.engine=[...engines].join(" · ")||"Original language";doc.target=target;
          selected.forEach((i,j)=>{
            const dest=doc.items[i],out=result.items[j]||dest;dest.outputTarget=target;
            if(dest.type==="text"){dest.translated=out.translated;dest.translationIssue=out.translationIssue||"";dest.translationProvider=out.translationProvider;dest.translationModel=out.translationModel;}
            else{
              dest.regions=mergeTranslations(dest.regions||[],out.regions);
              dest.translationIssue=dest.regions.find(r=>r.translationIssue)?.translationIssue||"";
              firstArtwork||=dest.regions.some(r=>r.translated&&!r.translationIssue);
            }
            dest.aiIssue=dest.type==="text"?out.aiIssue||"":dest.regions.find(r=>r.aiIssue)?.aiIssue||"";
            changed(i);
          });
          // Hidden WebViews throttle timers. The next native/network request
          // already yields to the event loop while the reader is off screen.
          if(!globalThis.document?.hidden)await new Promise(ok=>setTimeout(ok,0));
        }
      }catch(e){if(valid(stamp))recoverException(e,stamp);}
      finally{if(pass===stamp){translating=false;phase="";events.status?.();
        if(valid(stamp)&&!error&&titleDone&&!recognizing&&doc.items.every((_,i)=>["ready","failed","partial","skipped"].includes(state(i)))){
          if(planRecovery(stamp))return;
          complete=true;doc.aiIssue=getStatus().aiIssue;doc.visionIssue=visionIssue;events.status?.();
          try{await flush();if(valid(stamp))await events.finished?.();}
          catch(e){if(valid(stamp)){complete=false;error=e.message;pause();}}
          finally{if(pass===stamp)stopWork();}
        }
      }}
    }
    function start(){
      if(disposed)return;manualPause=false;resumeOnVisible=false;running=true;error="";const stamp=pass;
      startWork();
      if(retryTimer!==null)return;
      if(doc.items.some(it=>it.ocr==="pending"))recognize(stamp);
      pump(stamp);events.status?.();
    }
    function pause(manual=false){
      running=false;manualPause=manual||manualPause;resumeOnVisible=false;pass++;recognizing=false;translating=false;phase="";scanPhase="";
      clearSceneWait();cancelWait();
      stopWork();
      scanCancel?.();scanCancel=null;
      if(visionAbort){visionAttempts.delete(visionAbort.i);visionAbort.controller.abort();visionAbort=null;}
      FerryDevice.cancel();flush();events.status?.();
    }
    // A foreground return can safely restart only a paused run. The manual
    // notification action remains authoritative and requires an explicit
    // start/select from the reader instead of unexpectedly resuming.
    function resume(){
      if(disposed||complete||running||manualPause||!resumeOnVisible)return false;
      start();
      return true;
    }
    // Resuming with an updated reservation, or with a local-only permit,
    // must keep already translated panels and manual corrections intact.
    function applyPermit(permit){options={...options,...permit};}
    function select(to,source,settings){
      // Attaching a reservation to an older draft must preserve its completed panels.
      const {chapterKey,...previous}=options;
      const {chapterKey:nextKey,...next}=settings;
      if(target&&(to!==target||source!==override||JSON.stringify(next)!==JSON.stringify(previous))){
        pause();beforeRetry.clear();restartCount=0;
        for(const [i,it] of doc.items.entries()){
          delete it.outputTarget;delete it.translated;delete it.translationIssue;delete it.translationProvider;delete it.aiIssue;
          delete it.detailedRetry;delete it.scanRetries;delete it.translationRetries;
          for(const r of it.regions||[]){
            if(r.edited&&target===to)continue;
            delete r.translated;delete r.edited;delete r.translationIssue;delete r.translationProvider;delete r.translationModel;delete r.aiIssue;delete r.visionTarget;delete r.chapterTerm;
          }
          if(it.ocr==="failed")resetPanel(i);else changed(i);
        }
        titleDone=false;firstArtwork=false;engines.clear();visionAttempts.clear();visionIssue="";visionPausedUntil=0;
        doc.translatedTitle="";delete doc.privateTitle;doc.aiIssue="";doc.visionIssue="";
      }
      target=to;doc.target=to;doc.sourceOverride=source;options=settings;override=source;complete=false;
      lookup=FerryDialogue.savedLookup(options.savedPhrases,target);
      doc.translationNotes=settings.translationNotes;
      doc.items.forEach((item,i)=>{
        if(item.ocr==="ready"&&!item.outputTarget&&item.regions?.some(FerryDialogue.isEffect)){showSounds(i);events.item?.(i);}
      });
      start();
    }
    // A repair rebuilds the snapshot, which can change its chapter ID even
    // for the same artwork. Keep edits aside until OCR verifies the bytes.
    function restoreEdits(previous){
      if(previous.url===doc.url)previous.items.forEach((it,i)=>rememberCorrections(i,it,previous.target));
    }
    function rememberCorrections(i,it=doc.items[i],language=target){
      if(!it?.digest||!language||retryEdits.has(i))return;
      if(it!==doc.items[i]&&(!it.originalURL||it.originalURL!==doc.items[i]?.originalURL))return;
      const regions=it.regions?.filter(r=>r.edited);
      if(regions?.length)retryEdits.set(i,{digest:it.digest,originalURL:it.originalURL,target:language,regions});
    }
    function resetPanel(i){
      const it=doc.items[i];
      rememberCorrections(i);
      visionAttempts.delete(i);
      if(it.placementReview||it.ocrReview||it.regions?.some(r=>r.incomplete)){
        it.ocrReview=true;
        it.detailedRetry=true;
      }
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
      if(disposed||!doc.items.some(canRetry))return;
      pause();
      for(const [i,it] of doc.items.entries()){
        if(it.ocr==="failed"||!it.detailedRetry&&(it.ocrReview||it.placementReview||it.regions?.some(r=>r.incomplete)))resetStrips(i);
        else if(canRetry(it)){delete it.outputTarget;changed(i);}
        else if(complete)saveItem(i);
      }
      priority=doc.items.findIndex(it=>it.ocr==="pending");
      if(priority<0)priority=0;
      complete=false;start();
    }
    function advance(i){if(Number.isInteger(i)&&i>=0&&i<doc.items.length){priority=i;events.status?.();pump(pass);}}
    return {doc,token,keys,initialBlobs,offline:Object.keys(initialBlobs).length>0,header,status:getStatus,state,select,applyPermit,start,resume,pause,retry,retryRemaining,advance,flush,restoreEdits,saveItem,getBlob:i=>images.get(i),
      dispose(){pause();disposed=true;images.clear();}, async forget(){await flush();await FerryData.write("session",[...keys,token+"/position"].map(k=>[k,null]));}};
  }
  return {create,preserveCorrections,mergeTranslations,statusLabel,needsReview,lineContext};
})();
