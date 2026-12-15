(() => {
  "use strict";
  const ios=window.webkit?.messageHandlers?.panel,pending=new Map(),unavailable=new Map(),readyPairs=new Set();
  let serial=0,worker=null,workerTask=null,idle;const id=()=>String(++serial);
  window.panelDeviceReply=r=>{const p=pending.get(r.id);if(p){clearInterval(p.timer);pending.delete(r.id);p.resolve(r);}};
  const browser=typeof FerryWeb!=="undefined"&&FerryWeb.web?FerryWeb:null;
  let browserPair;
  function prepareBrowser(from,to){
    if(!browser||!window.Translator||!from||from==="und"||from===to)return;
    const key=from+":"+to;
    if(browserPair?.key===key)return browserPair.ready;
    const options={sourceLanguage:from,targetLanguage:to};
    const previous=browserPair;
    const ready=(async()=>{
      try{
        const status=await window.Translator.availability(options);
        if(status==="unavailable"||status!=="available"&&!navigator.userActivation?.isActive)return null;
        return await window.Translator.create(options);
      }catch{return null;}
    })();
    browserPair={key,ready};
    previous?.ready.then(model=>model?.destroy());
    ready.then(model=>{if(!model&&browserPair?.ready===ready)browserPair=null;});
    return ready;
  }
  function call(kind,payload) {
    if(browser&&kind==="catalog")return browser.catalog(payload);
    if(browser&&kind==="account"&&typeof FerryWebAccount!=="undefined")return FerryWebAccount.handle(payload);
    const key=id(),wait=kind==="catalog"?35000:kind==="account"?38000:kind==="ocr"?150000:kind==="compact"?210000:kind==="vision"?30000:kind==="cloud"?120000:
      ios||kind==="billing"||kind==="ads"||kind==="notifications"&&payload.op==="request"?180000:20000;
    return new Promise(resolve=>{
      let left=wait,at=Date.now();
      const timer=setInterval(()=>{const now=Date.now(),delta=now-at;at=now;
        if(!document.hidden && delta<5000 && !(kind==="cloud"&&payload.op==="configure"))left-=delta;
        if(left<=0)window.panelDeviceReply({id:key,timeout:true});
      },1000);
      pending.set(key,{resolve,timer});const message={...payload,id:key};
      try{if(ios)ios.postMessage({kind,...message});else if(window.PanelHost?.[kind])window.PanelHost[kind](JSON.stringify(message));else window.panelDeviceReply({id:key});}
      catch{window.panelDeviceReply({id:key});}
    });
  }
  function open(url,token,blockAds=true){
    if(ios){ios.postMessage({kind:"open",url,token,blockAds});return true;}
    if(window.PanelHost){PanelHost.open(url,token,blockAds);return true;}
    return browser?.open(url,token,blockAds)||false;
  }
  function stopWorker(){clearTimeout(idle);worker?.terminate();worker=null;}
  let communityRequest;
  function cancel(){
    communityRequest?.abort();
    if(workerTask){const task=workerTask;workerTask=null;stopWorker();task.reject(Error("Paused."));}
  }
  function run(payload,progress,onPart){
    clearTimeout(idle);if(!worker)worker=new Worker("translator-worker.js");
    return new Promise((resolve,reject)=>{
      const key=id();workerTask={reject};
      worker.onmessage=({data:r})=>{
        if(r.id!==key)return;
        if(Number.isInteger(r.part)&&typeof r.text==="string"&&r.text.trim())onPart(r.part,r.text);
        if(r.phase){if(r.bytes)progress(r.phase+" (MB)",Math.floor(r.done/1048576),Math.ceil((r.total||0)/1048576));else progress(r.phase,r.done||0,r.total||0);return;}
        workerTask=null;idle=setTimeout(stopWorker,90000);if(r.error)reject(Error(r.error));else resolve(r);
      };
      worker.onerror=e=>{stopWorker();workerTask=null;reject(Error(e.message||"The translation engine could not start."));};
      worker.postMessage({...payload,id:key});
    });
  }
  async function installed(pair){try{const d=await openModels();return await new Promise((ok,no)=>{const r=d.transaction("data").objectStore("data").count(prefix(pair)+"ready");r.onsuccess=()=>ok(r.result>0);r.onerror=()=>no(r.error);});}catch{return false;}}
  function split(text){
    const list=String(text).match(/[^。！？.!?\n]+(?:[。！？.!?]+[”」’"]*)?|[。！？.!?]+|\n+/gu)||[text],chunks=[];let buf="";
    for(const t of list){
      if((buf+t).length>480&&buf.trim()){chunks.push(buf.trim());buf="";}
      if(t.length>640){if(buf.trim()){chunks.push(buf.trim());buf="";}
        for(let pos=0;pos<t.length;){let end=Math.min(t.length,pos+470),cut=t.lastIndexOf(" ",end);if(end<t.length&&cut>pos+220)end=cut;chunks.push(t.slice(pos,end).trim());pos=end;}}
      else buf+=t;
    }if(buf.trim())chunks.push(buf.trim());return chunks.filter(Boolean);
  }
  const valid=(values,n)=>Array.isArray(values)&&values.length===n;
  const compactLanguages=new Set(("af ar be bg bn ca cs cy da de el en eo es et fa fi fr ga gl gu "+
    "he hi hr ht hu id is it ja ka kn ko lt lv mk mr ms mt nl no pl pt ro ru sk sl sq sv sw ta te th tl tr uk ur vi zh").split(" "));
  const deeplWait=new Map();
  let contextAIWait=null;
  function smoothDialogue(value,target){
    if(target!=="en")return value;
    return value.replace(/^(Do|Does|Did) not (I|you|he|she|we|they) (.+\?)$/iu,(_,verb,pronoun,rest)=>
      verb[0].toUpperCase()+verb.slice(1).toLowerCase()+"n’t "+(pronoun.toLowerCase()==="i"?"I":pronoun.toLowerCase())+" "+rest);
  }
  const finalQuestion=/[?？؟][!?！？؟.…\s"'’”»」』】）)\]]*$/u;
  const targetScripts={
    ar:/\p{Script=Arabic}/gu,hi:/\p{Script=Devanagari}/gu,
    ja:/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/gu,ko:/\p{Script=Hangul}/gu,
    ru:/\p{Script=Cyrillic}/gu,uk:/\p{Script=Cyrillic}/gu,th:/\p{Script=Thai}/gu,zh:/\p{Script=Han}/gu,
  };
  const scriptLetters=(text,target)=>(text.match(targetScripts[target.split("-")[0]]||/\p{Script=Latin}/gu)||[]).length;
  function translatedText(value,job,target){
    if(typeof value!=="string"||!["en","ru"].includes(target))return value;
    // A pickup can come back as a mix of two Russian constructions,
    // «заехать за ней» and «забрать её». Keep the person and verb together.
    if(target==="ru"&&job.dialogue&&/데리러|迎えに|去接|\b(?:pick .+ up|buscar(?:la|lo))\b/iu.test(job.text)){
      value=value.replace(/(^|\s)за\s+(ней|ним|ними)\s+заберу(?!\p{L})/giu,
        (_,gap,pronoun)=>gap+({ней:"её",ним:"его",ними:"их"})[pronoun.toLowerCase()]+" заберу");
    }
    if(job.from==="es"&&job.dialogue)return value.replace(/[¡¿]/gu,"").replace(/\*([^*]+)\*/gu,"$1").trim();
    if(job.from!=="ko")return value;
    // Korean confirmation questions often translate to declarative word order in Russian.
    if(target==="ru"&&job.dialogue&&/(?:잖아|거든)(?:요)?[?？]$/u.test(job.text)&&!/[?？]/u.test(value))
      value=value.trim().replace(/[.!…]*([»”"']*)$/u,"?$1");
    if(target==="en"&&job.dialogue&&/거든(?:요)?[?？]$/u.test(job.text)&&!/[?？]/u.test(value))
      value=value.trim().replace(/[.!…]*$/u,"").replace(/(?:,\s*)?(?:you know|okay)$/iu,"")+", you know?";
    // A surprised follow-up with 네? can keep declarative word order in
    // either language. Restore its intonation only when both clauses arrived.
    if(job.dialogue&&/[?？][^?？.!]*[가-힣]네(?:요)?[?？]$/u.test(job.text)&&
        /[?？]\s*\p{L}[^?？.!]*\p{L}\.?[»”"']*\s*$/u.test(value)){
      value=value.trim().replace(/\.?([»”"']*)$/u,"?$1");
    }
    const text=value.replace(/\s*[(（](\p{Script=Han}+)[)）]/gu,(all,han)=>job.text.includes(han)?"":all).trim();
    // The alternate reading of a location may be romanized even in a Cyrillic translation.
    if(target==="ru"&&/^[가-힣 ]+[(（]\p{Script=Han}+[)）]$/u.test(job.text)&&/\p{Script=Cyrillic}/u.test(text))
      return text.replace(/\s*[(（][\p{Script=Latin}\p{M} ’'-]+[)）]$/u,"").trim();
    return text;
  }
  function droppedKoreanStutter(source,value){
    const original=/^([가-힣])\s*,\s*([가-힣]{1,4})[아야](?=…|\.{2,}|[!?？！])/u.exec(source);
    if(!original)return false;
    const syllable=char=>Math.floor((char.charCodeAt(0)-0xac00)/28);
    if(syllable(original[1])!==syllable(original[2][0]))return false;
    const rendered=/^[\s"'“‘«]*([\p{L}]{1,2})\s*(?:[\p{Pd},…]|\.{2,})\s*([\p{L}]{2,})/u.exec(value);
    return !rendered||!rendered[2].toLowerCase().startsWith(rendered[1].toLowerCase());
  }
  // English and Spanish share a script. Check copied speech without rejecting names or a shared "No!".
  const spanishSpeech=new Set(("qué quién quiénes cómo cuándo dónde adónde cuál cuáles cuánto cuántos porqué porque "+
    "sí tú él más aquí allí todavía también pero ahora nada nunca muy gracias hola adiós perdón socorro ayuda "+
    "ayúdame espera vamos vete quiero quieres tengo tienes puedo puedes está estás estoy ellos nosotros "+
    "ustedes eres sabes necesito cuidado cállate hazlo dime corre").split(" "));
  function copiedSpanish(source,value){
    const tokens=source.match(/\p{Script=Latin}+/gu)||[];
    const original=tokens.map(word=>word.toLowerCase());
    const words=value.toLowerCase().match(/\p{Script=Latin}+/gu)||[];
    if(words.some(word=>spanishSpeech.has(word)&&original.includes(word)))return true;
    if(original.length<2||!FerryDialogue.equivalent(source,value))return false;
    if(tokens.every(word=>/^(?:\p{Lu}\p{Ll}+|de|del|la)$/u.test(word)))return false;
    if(new Set(original).size>=3&&/\s+\p{Ll}/u.test(source))return true;
    return original.some(word=>
      /^(?:el|los|las|un|una|que|por|con|para|del|al|yo|mi|lo|te|se|le|su|es|hay|ya|eso|bien|son|soy|dijo)$/u.test(word));
  }
  function usable(value,job,target){
    if(typeof value!=="string"||!value.trim()||value.length>9000||!/\p{L}/u.test(value))return false;
    if(target!=="en"&&target!=="ru")return true;
    if(job.dialogue&&["ja","zh","zh-Hans","zh-Hant"].includes(job.from)&&
      /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(value))return false;
    if(job.dialogue&&finalQuestion.test(job.text)&&!finalQuestion.test(value))return false;
    if(job.dialogue&&job.from==="ko"&&FerryDialogue.changesKoreanQuestion(job.text,value,target))return false;
    if(job.dialogue&&job.from==="es"){
      if(copiedSpanish(job.text,value))return false;
      if(/[¿?]/u.test(job.text)&&!/[?？]/u.test(value))return false;
    }
    const targetLetters=scriptLetters(value,target);
    if(targetLetters*2<value.match(/\p{L}/gu).length)return false;
    if(target==="ru"&&job.community&&job.dialogue){
      // An otherwise Cyrillic line can still contain an English word
      // introduced by the model. Preserve names and brands in the source.
      const latin=value.match(/\p{Script=Latin}{3,}/gu)||[];
      if(latin.some(word=>!job.text.includes(word)&&!/^[A-Z]+$/u.test(word)))return false;
    }
    if(job.from!=="ko")return true;
    if(job.dialogue&&droppedKoreanStutter(job.text,value))return false;
    const original=(job.text.match(/\p{Script=Hangul}/gu)||[]).length;
    if(!original)return true;
    const foreign=(value.match(/\p{Script=Hangul}/gu)||[]).length;
    if(job.community&&job.dialogue){
      // Recheck partially translated replies without retrying brands from the source.
      if(foreign)return false;
      if(/지\s*마(?:라|세요|요)?[.!…]*$/u.test(job.text)){
        const command=value.split(/[?？]/u).at(-1)||value;
        const prohibits=target==="en"?/\b(?:no|never|not|don['’]t|stop|avoid|stay|keep|back|leave|quit|mustn['’]t)\b/iu:
          /(?:^|[^\p{L}])(?:не|нет|нельзя|прекрати\p{L}*|перестань\p{L}*|хватит|стой\p{L}*|держи\p{L}*|оставь\p{L}*|прочь|подальше|запрещ\p{L}*)(?!\p{L})/iu;
        if(!prohibits.test(command))return false;
      }
    }
    return targetLetters>foreign&&foreign<original;
  }
  function usableDialogue(value,text,from,to){
    return usable(value,{text,from,dialogue:true},to)&&(!finalQuestion.test(text)||finalQuestion.test(value))&&
      scriptLetters(value,to)*2>=value.match(/\p{L}/gu).length;
  }
  function* cloudBatches(jobs,ai,community=false,limit=ai?8:12){
    let batch=[],characters=0;
    for(const job of jobs){
      const size=ai?job.text.length:Array.from(job.text).length;
      const budget=community?FerryHorde.maxCharacters(batch.length+1):ai?1900:6000;
      if(batch.length&&(batch.length===limit||characters+size>budget)){
        yield batch;batch=[];characters=0;
      }
      batch.push(job);characters+=size;
    }
    if(batch.length)yield batch;
  }
  function cloudContext(ordered,index,neighbors,limit,numbered){
    const {from,lettering}=ordered[index];
    const matching=(rows,scene=false)=>rows.flatMap((row,i)=>{
      if(row.from!==from||row.lettering!==lettering)return [];
      return [scene&&numbered?"["+i+"] "+row.rec.text:row.rec.text];
    });
    const adjacent=rows=>(rows||[]).filter(row=>row.lang===from&&row.lettering===lettering).map(row=>row.text);
    const offset=lettering?ordered.findIndex(row=>row.lettering):0;
    const windowSize=numbered?FerryHorde.maxLines:8;
    const start=offset+Math.floor((index-offset)/windowSize)*windowSize,end=start+windowSize;
    const before=[...adjacent(neighbors?.before),...matching(ordered.slice(Math.max(0,start-(numbered?10:2)),start))].join("\n");
    const batch=matching(ordered.slice(start,end),true).join("\n");
    const after=[...matching(ordered.slice(end,end+2)),...adjacent(neighbors?.after)].join("\n");
    const separators=Number(Boolean(before))+Number(Boolean(after));
    // Keep the nearest material on each side when the full context does not fit.
    const current=batch.slice(0,Math.max(Math.ceil(limit/2),limit-before.length-after.length-separators));
    const room=Math.max(0,limit-current.length-separators);
    const beforeSize=Math.min(before.length,room-Math.min(after.length,Math.ceil(room/2)));
    const afterSize=Math.min(after.length,room-beforeSize);
    const previous=beforeSize?before.slice(-beforeSize):"",following=after.slice(0,afterSize);
    // Keep unnumbered lookahead out of the list of lines to translate. Some
    // providers append the next bubble to the last answer in that list.
    const text=numbered?[previous&&"Previous:\n"+previous,following&&"Next (reference only):\n"+following,
      "Scene:\n"+current].filter(Boolean).join("\n"):
      [previous,current,following].filter(Boolean).join("\n");
    return {text,position:index-start};
  }
  async function translate(page,to,override,progress,confirm,active,options={}){
    const quality=options.quality==="quick"?"quick":"best",deepL=options.engine==="cloud",fallbackOnly=options.engine==="portable";
    const community=options.engine==="horde",onlineOnly=community||options.engine==="ai";
    const hordeMode=community&&["fast","team","all"].includes(options.hordeMode)?options.hordeMode:"standard";
    const ai=onlineOnly||options.engine==="device"&&options.contextAI===true;
    const aiName=community?"AI Horde":"Context AI";
    const cloud=deepL||ai,shared=deepL&&options.relay===true;
    const compact=typeof window.PanelHost?.compact==="function"&&!fallbackOnly;
    const contextAvailable=(ai||options.cloudVision)&&typeof FerryCloudAI!=="undefined"&&FerryCloudAI.available();
    const session=community||contextAvailable?await FerryAccount.aiSession():null;
    const check=()=>{
      if(session?.aborted)throw Error("Sign in again to use online AI.");
      if(!active())throw Error("Paused.");
    };
    check();
    const doc=JSON.parse(JSON.stringify(page));doc.target=to;doc.originalOnly=false;
    // “Raw” flags an untranslated edition on a chapter listing. Translating
    // that metadata as “draft” changes the meaning of the title.
    const heading=doc.title?.replace(/\s+\braw\s+(?=chapter\s+\d)/iu," ")||"";
    const title={text:heading,lang:FerryLanguage.detect(heading,doc.lang)};
    const speech=new Set(doc.items.flatMap(item=>item.type==="image"?item.regions||[]:[]));
    const engines=new Set();
    const all=[title,...doc.items.flatMap(x=>x.type==="text"?[x]:x.regions||[])].filter(r=>r.text?.trim());
    const reactions=[];
    const effects=[...(options.neighbors?.effects||[])];
    const scenes=new Map();
    if(!cloud&&speech.size&&["en","ru"].includes(to)){
      const localLines=[...(options.neighbors?.before||[]).slice(-8),
        ...all.filter(r=>speech.has(r)&&!r.effect&&!r.incomplete),...(options.neighbors?.after||[]).slice(0,4)];
      localLines.forEach((row,i)=>{
        if(speech.has(row)&&/[가-힣]/u.test(row.text))
          scenes.set(row,localLines.slice(Math.max(0,i-8),i+5).map(r=>r.text.trim()).join("\n"));
      });
    }
    const ordered=all.filter(rec=>{
      if(rec.edited&&rec.translated?.trim()&&(!page.target||page.target===to)){
        engines.add("Manual correction");
        return false;
      }
      // Explicit whole-line preferences take precedence over cached model drafts.
      // Preserve manual chapter edits and never replace part of a word or sentence.
      const saved=options.savedPhrases?.find(p=>p.target===to&&typeof p.source==="string"&&typeof p.translation==="string"&&
        p.source.normalize("NFC").replace(/\s+/gu," ").trim()===rec.text.normalize("NFC").replace(/\s+/gu," ").trim());
      if(saved?.translation.trim()){
        rec.translated=saved.translation;rec.translationProvider="Saved translation";delete rec.translationIssue;delete rec.aiIssue;
        engines.add(rec.translationProvider);return false;
      }
      if(options.cloudVision&&contextAvailable&&speech.has(rec)&&rec.visionTarget===to&&rec.translated?.trim()&&rec.translationProvider){
        engines.add(rec.translationProvider);return false;
      }
      delete rec.visionTarget;
      delete rec.aiIssue;
      // Drawn sounds can sit between two halves of one sentence. Resolve
      // known effects before numbering the actual dialogue for translation.
      if(speech.has(rec)&&!rec.incomplete&&typeof FerryHorde!=="undefined"){
        const sound=FerryHorde.soundEffect(rec.text,to,!!rec.effect,rec.graphic,effects);
        if(rec.effect)effects.push(rec.text);
        const local=sound||(scenes.has(rec)&&FerryHorde.localDialogue?.(rec.text,to,scenes.get(rec)));
        if(local){
          if(community&&!rec.effect)reactions.push(rec.text);
          rec.translated=local;
          rec.translationProvider="Translation memory";
          delete rec.translationIssue;
          engines.add(rec.translationProvider);
          return false;
        }
      }
      if(!speech.has(rec)||!rec.incomplete)return true;
      delete rec.translationProvider;
      rec.translated=rec.text;rec.translationIssue="Some lettering needs a clearer scan.";
      return false;
    }).map(rec=>{
      const lettering=speech.has(rec);
      const detected=lettering&&/\p{Script=Hangul}/u.test(rec.text)?"ko":rec.lang&&rec.lang!=="und"?rec.lang:
        lettering?FerryLanguage.detect(rec.text,"und"):doc.lang;
      const from=lettering?detected:override||detected;
      const lines=rec.sourceLines;
      const repetition=lettering&&from==="ko"&&lines?.length>1&&FerryDialogue.equivalent(rec.text,lines.join(" "))&&
        lines.every(line=>FerryDialogue.clean(line,from)===lines[0]);
      const contextual=cloud&&!repetition?(ai?"ai":true):false;
      const units=lettering?FerryDialogue.translationUnits(rec.text,from||"und",contextual,lines):[rec.text];
      return {rec,from,lettering,parts:units.flatMap(split)};
    });
    const groups=new Map(),approved=new Set(),jobs=new Map(),links=[];
    const notes=ai&&options.translationNotes?"Chapter notes: "+options.translationNotes.replace(/\s+/gu," ").slice(0,320):"";
    const history=ai&&options.chapter?options.chapter.split("\n"):[];
    if(!community)while(history.length&&history.join("\n").length>550)history.shift();
    for(const [i,e] of ordered.entries()){
      // Completed siblings still supply their original scene positions during a panel retry.
      if(ai&&options.retrying&&e.lettering&&!e.rec.translationIssue&&
        (e.rec.translationProvider===aiName||community&&hordeMode==="all"&&e.rec.translationProvider==="Context AI")&&
        usable(e.rec.translated,{text:e.rec.text,from:e.from,dialogue:true,community},to)){
        engines.add(e.rec.translationProvider);continue;
      }
      delete e.rec.edited;delete e.rec.translationIssue;delete e.rec.translationProvider;
      if(e.from===to||!/\p{L}/u.test(e.rec.text)){e.rec.translated=e.rec.text;continue;}
      if(!e.from||e.from==="und"){
        if(!cloud){e.rec.translated=e.rec.text;e.rec.translationIssue="Source language uncertain.";continue;}
        e.from="";
      }
      // Keep complete bilingual turns alongside the current scene on both
      // providers. The cloud endpoint accepts at most 1600 context characters.
      const memory=e.lettering?[history.join("\n"),notes].filter(Boolean).join("\n"):"";
      const limit=ai&&!community?1600-(memory?memory.length+1:0):community?1600-(notes?notes.length+1:0):3500;
      const {text:nearby,position}=cloud?cloudContext(ordered,i,options.neighbors,limit,community):{text:""};
      const context=community&&e.lettering?[options.chapter,
        reactions.length?"Spoken reactions (reference only): "+reactions.slice(-6).join(" "):"",notes,nearby].filter(Boolean).join("\n"):
        [memory,nearby].filter(Boolean).join("\n");
      const group=JSON.stringify([e.from,context,e.lettering]);
      if(!groups.has(group))groups.set(group,[]);
      const refs=e.parts.map(text=>{
        const dialogue=e.lettering;
        const localKey=JSON.stringify(["pf29",compact?"compact":fallbackOnly?"portable":"local",quality,dialogue,e.from,to,text]);
        // Identical lines in the same scene can have different speakers or referents.
        const key=community?JSON.stringify(["pf29","horde-v14",hordeMode,dialogue,e.from,to,context,position,text]):
          cloud?JSON.stringify(["pf29",ai?"context-ai-v6":"cloud",dialogue,e.from,to,context,text]):localKey;
        if(!jobs.has(key)){const j={key,localKey,text,from:e.from,context,position,dialogue,community};jobs.set(key,j);groups.get(group).push(j);}
        return jobs.get(key);
      });links.push([e.rec,refs]);
    }
    const entries=[...jobs.values()];
    const hits=options.fresh?[]:await FerryData.read("phrases",entries.map(j=>j.key));
    check();
    let done=0;
    hits.forEach((value,i)=>{
      if(ai&&!session)return;
      const job=entries[i];
      const text=translatedText(value,job,to);
      if(usable(text,job,to)){job.value=text;job.provider=ai?aiName:"Translation memory";done++;}
    });
    if(done)engines.add(ai?aiName:"Translation memory");
    const update=()=>progress("Translating text and dialogue",done,entries.length);
    async function accept(batch,values,engine,cacheKey){
      if(!valid(values,batch.length))return 0;
      const writes=[];
      batch.forEach((job,i)=>{
        const value=translatedText(values[i],job,to);
        if(usable(value,job,to)){job.value=value;job.provider=engine;writes.push([job[cacheKey],job.value]);}
      });
      if(writes.length){
        if(cacheKey)await FerryData.write("phrases",writes);
        done+=writes.length;engines.add(engine);update();
      }
      return writes.length;
    }
    // One unsupported or failed language leaves its own passages pending while other groups keep going.
    for(const group of groups.values()){
      const pendingJobs=()=>group.filter(j=>!j.value);
      if(!pendingJobs().length)continue;
      const {from,context}=group[0],pairId=from+":"+to;
      let reason="";
      try{
        const providerName=ai?aiName:shared?"DeepL · shared":"DeepL · contextual";
        const aiReady=ai&&typeof FerryCloudAI!=="undefined"&&FerryCloudAI.available();
        if(community){
          const controller=new AbortController();
          communityRequest=controller;
          try{
            // Retry missing keys in smaller sets. Limit the final pass to
            // isolated failures instead of fanning out a failed whole batch.
            const firstLimit=hordeMode==="all"&&aiReady?8:FerryHorde.maxLines;
            for(const limit of [firstLimit,6,3,1]){
              const missing=pendingJobs();
              if(!missing.length||limit===1&&missing.length>3)break;
              // If the worker truncated an entire large reply, two half
              // batches usually suffice. Skip this pass for individual gaps.
              if(limit===6&&missing.length<8)continue;
              if(limit===3&&missing.length===1&&hordeMode==="all")continue;
              const revision=limit<firstLimit;
              for(const batch of cloudBatches(missing,true,true,limit)){
                check();progress(revision?"Checking untranslated lines":"Translating with AI Horde",done,entries.length);
                const request={from,to,context,dialogue:batch[0].dialogue,texts:batch.map(j=>j.text),
                  chapterKey:options.chapterKey,positions:batch.map(j=>j.position),mode:hordeMode,revision,finalPass:limit===1};
                const result=await FerryHorde.translate(request,controller.signal,seconds=>
                  progress("AI Horde is busy · retrying in "+seconds+"s",done,entries.length),
                  (values,sameModel)=>{
                    progress(sameModel?"Checking the draft":"Checking the draft with a second model",done,entries.length);
                    if(!options.preview||!request.dialogue||!valid(values,batch.length))return;
                    const drafts=new Map();
                    for(const [i,job] of batch.entries()){
                      const text=translatedText(values[i],job,to);
                      if(!usable(text,job,to))return;
                      drafts.set(job,text);
                    }
                    for(const [rec,refs] of links){
                      if(refs.every(job=>drafts.has(job)))rec.translated=refs.map(job=>drafts.get(job)).join(" ");
                    }
                    options.preview(doc.items);
                  });
                check();
                // Choose one complete version of a sentence. Mixing halves
                // can move a name or a negation into the wrong balloon.
                const sizes=new Map(result.groups);
                let reviewed=0,fromContext=0;
                for(let start=0;start<batch.length;){
                  const count=sizes.get(start)||1;
                  const complete=values=>values&&batch.slice(start,start+count).every((job,i)=>
                    usable(translatedText(values[start+i],job,to),job,to));
                  if(complete(result.review)){
                    result.texts.splice(start,count,...result.review.slice(start,start+count));
                    reviewed+=count;
                  }else if(!complete(result.texts)){
                    if(complete(result.alternative)){
                      result.texts.splice(start,count,...result.alternative.slice(start,start+count));
                      fromContext+=count;
                    }else result.texts.fill(null,start,start+count);
                  }
                  start+=count;
                }
                if(reviewed)engines.add("AI Horde review");
                if(result.alternative?.some(Boolean))engines.add("Context AI");
                const save=!["team","all"].includes(hordeMode)||!request.dialogue||reviewed===batch.length||result.agreement;
                await accept(batch,result.texts,fromContext===batch.length?"Context AI":aiName,save?"key":null);
              }
            }
          }finally{if(communityRequest===controller)communityRequest=null;}
        }else if(ai&&!aiReady)reason=typeof FerryCloudAI!=="undefined"&&FerryCloudAI.configured()?
          "Sign in to a verified account to use Context AI.":"Context AI is unavailable.";
        else if(ai&&contextAIWait?.until>Date.now())reason=contextAIWait.reason;
        else if(cloud&&(ai||Date.now()>=(deeplWait.get(shared)||0))){
          for(const batch of cloudBatches(pendingJobs(),ai)){
            check();
            if(ai)progress("Translating with Context AI",done,entries.length);
            const request={from,to,context,texts:batch.map(j=>j.text)};
            const r=ai?await FerryCloudAI.translate({...request,chapterKey:options.chapterKey,dialogue:batch[0].dialogue}):
              shared?await FerryRelay.translate(request):await call("cloud",{op:"translate",...request});check();
            if(r.error||r.timeout||!valid(r.texts,batch.length)){
              reason=r.error||(r.timeout?providerName+" did not respond.":providerName+" returned an incomplete batch.");
              if(ai&&[400,422].includes(r.status))continue;
              if(r.timeout||r.connected===false||r.status===0||[401,403,429,456].includes(r.status)||r.status>=500){
                const until=Date.now()+(r.status===429&&ai?5*60000:60000);
                if(ai){
                  if(r.status!==401)contextAIWait={until,reason};
                }else deeplWait.set(shared,until);
              }
              break;
            }
            await accept(batch,r.texts,providerName,"key");
          }
        }
        if(ai&&pendingJobs().length){
          reason||=aiName+" could not produce a usable translation for this passage.";
          for(const job of pendingJobs())job.aiIssue=reason;
          if(onlineOnly)throw Error(reason);
          progress("Using on-device translation",done,entries.length);
        }
        if(cloud&&!options.fresh&&pendingJobs().length){
          const missing=pendingJobs(),values=await FerryData.read("phrases",missing.map(job=>job.localKey));check();
          await accept(missing,values,ai?"On-device translation":"Translation memory");
        }
        if(!pendingJobs().length)continue;
        const route=from?packRoute(from,to):null;
        const hasCompact=compact&&compactLanguages.has(from)&&compactLanguages.has(to.split("-")[0]);
        if(hasCompact){
          const missing=pendingJobs();
          for(let n=0;n<missing.length;n+=12){
            check();
            if(!readyPairs.has(pairId))progress("Preparing "+(FerryTargets[to]?.name||to)+" on this device",0,0);
            const batch=missing.slice(n,n+12);
            const r=await call("compact",{from,to,texts:batch.map(j=>j.text)});check();
            if(valid(r.texts,batch.length)){
              readyPairs.add(pairId);
              await accept(batch,r.texts,"On-device translation","localKey");
            }else break;
          }
        }
        if(browser&&!fallbackOnly&&from&&pendingJobs().length&&window.Translator){
          progress("Preparing browser translation",done,entries.length);
          const translator=await prepareBrowser(from,to);check();
          if(translator){
            for(const job of pendingJobs()){
              check();
              const value=await translator.translate(job.text).catch(()=>null);check();
              await accept([job],[value],"Browser translation","localKey");
            }
          }
        }
        if(!browser&&!fallbackOnly&&from&&(!compact||hasCompact)&&(unavailable.get(pairId)||0)<Date.now()){
          const missing=pendingJobs();
          for(let n=0;n<missing.length;n+=24){
            check();const batch=missing.slice(n,n+24),r=await call("translate",{from,to,texts:batch.map(j=>j.text)});check();
            if(r.cancelled){reason="The language model download was paused.";break;}
            if(!valid(r.texts,batch.length)){unavailable.set(pairId,Date.now()+5*60000);break;}
            await accept(batch,r.texts,ios?"Apple Translation":"Android translation","localKey");
          }
        }
        const rest=pendingJobs();
        if(!rest.length)continue;
        if(!route)throw Error(reason||"No translation model is available for this passage.");
        let result=rest.map(j=>j.text);
        for(const [stage,pair] of route.entries()){
          check();const target=pair.endsWith("-en")?"en":to;
          const keys=result.map(text=>JSON.stringify(["pack26",quality,pair,target,text]));
          const saved=options.fresh?[]:await FerryData.read("phrases",keys);
          const indices=keys.map((_,i)=>i).filter(i=>!saved[i]);
          if(indices.length){
            if(!approved.has(pair)&&!await installed(pair)){
              if(!await confirm([pair]))throw Error("Language model download paused.");approved.add(pair);
            }check();
            const r=await run({op:"translate",pair,target,quality,texts:indices.map(i=>result[i])},progress,()=>{});
            if(!valid(r.texts,indices.length)||r.texts.some(t=>typeof t!=="string"||!t.trim()))throw Error("The language model returned an incomplete result.");
            indices.forEach((i,j)=>saved[i]=r.texts[j]);
            if(stage===route.length-1){
              const write=indices.filter(i=>usable(saved[i],rest[i],to)).map(i=>[keys[i],saved[i]]);
              if(write.length)await FerryData.write("phrases",write);
            }else await FerryData.write("phrases",indices.map(i=>[keys[i],saved[i]]));
          }result=saved;
        }
        check();
        await accept(rest,result,route.length===1?"OPUS-MT":"OPUS-MT via English","localKey");
        if(pendingJobs().length)throw Error("Some lettering needs a clearer source or another translation engine.");
      }catch(error){
        check();
        for(const job of pendingJobs())job.issue=error.message||"Translation was unavailable for this passage.";
        done+=pendingJobs().length;update();
      }
    }
    check();
    for(const [rec,refs] of links){
      const stalled=refs.find(j=>j.issue||!j.value);
      rec.translated=stalled?rec.text:refs.map(j=>speech.has(rec)?smoothDialogue(j.value,to):j.value).join(" ");
      // Apply speaker and context repairs after cache lookup. A different
      // panel may reuse the same draft with different neighboring dialogue.
      if(!stalled&&scenes.has(rec)&&typeof FerryHorde!=="undefined"){
        rec.translated=FerryHorde.localDialogue?.(rec.text,to,scenes.get(rec),rec.translated)||rec.translated;
      }
      if(stalled)rec.translationIssue=stalled.issue||"Translation was unavailable for this passage.";
      if(!stalled)rec.translationProvider=[...new Set(refs.map(job=>job.provider))].join(" · ");
      const issue=refs.find(job=>job.aiIssue)?.aiIssue;
      if(issue)rec.aiIssue=issue;
    }
    doc.aiIssue=all.find(rec=>rec.aiIssue)?.aiIssue||"";
    doc.translatedTitle=title.translated||doc.title;
    doc.engine=engines.size?[...engines].join(" · "):all.some(r=>r.translationIssue)?"Original where translation is unavailable":"Page is already in "+(FerryTargets[to]?.name||to);
    return doc;
  }
  function preload(url,token,blockAds=true){if(ios){ios.postMessage({kind:"preload",url,token,blockAds});return true;}if(window.PanelHost?.preload){PanelHost.preload(url,token,blockAds);return true;}return browser?.preload(url,token,blockAds)||false;}
  function stopPreload(token){if(ios)ios.postMessage({kind:"stopPreload",token});else if(window.PanelHost?.stopPreload)PanelHost.stopPreload(token);else browser?.stopPreload(token);}
  window.FerryDevice={preload,stopPreload,apple:!!ios,
    get nativeOCR(){return typeof window.PanelHost?.vision==="function";},
    get identify(){return !!ios||typeof window.PanelHost?.identify==="function";},
    get compact(){return typeof window.PanelHost?.compact==="function";},
    call,open,translate,cancel,installed,usableDialogue,prepareBrowser,
    resetDeepL:()=>deeplWait.clear(),remove:async pair=>{cancel();stopWorker();await deletePack(pair);}};
})();
