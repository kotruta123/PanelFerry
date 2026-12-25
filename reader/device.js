(() => {
  "use strict";
  const ios=window.webkit?.messageHandlers?.panel,pending=new Map(),unavailable=new Map(),readyPairs=new Set();
  let serial=0,worker=null,workerTask=null,idle;const id=()=>String(++serial);
  const deadlines=new Map();
  window.panelChapterDeadline=event=>deadlines.get(event?.id)?.();
  function deadline(callback,ms){
    // Keep the browser timer as a fallback if a foreground service has
    // stopped or a non-Android build is running. First delivery wins.
    const key=id();
    const native=typeof window.PanelHost?.chapterDeadline==="function"&&ms>0&&ms<=240000;
    const cancel=()=>{
      if(!deadlines.delete(key))return;
      clearTimeout(timer);
      if(native)try{window.PanelHost.chapterDeadline(+key,0);}catch{}
    };
    const fire=()=>{if(deadlines.has(key)){cancel();callback();}};
    const timer=setTimeout(fire,ms);
    deadlines.set(key,fire);
    if(native)try{window.PanelHost.chapterDeadline(+key,Math.ceil(ms));}catch{}
    return cancel;
  }
  window.panelDeviceReply=r=>{const p=pending.get(r.id);if(p){p.cancel();pending.delete(r.id);p.resolve(r);}};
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
    const key=id(),wait=kind==="catalog"?35000:kind==="account"?38000:kind==="ocr"?150000:kind==="compact"?(payload.preview?8000:210000):kind==="vision"?30000:kind==="cloud"?120000:
      ios||kind==="billing"||kind==="ads"||kind==="notifications"&&payload.op==="request"?180000:20000;
    return new Promise(resolve=>{
      // Background chapter work must be able to recover from a missing
      // bridge response. Do not count hidden time spent in a user dialog.
      const processing=!ios&&!!window.PanelHost&&(["vision","compact","ocr","identify","translate"].includes(kind)||
        kind==="cloud"&&payload.op==="translate"||kind==="account"&&!!window.panelPauseTranslation);
      const clock=()=>globalThis.performance?.now?.()??Date.now();
      let left=wait,at=clock();
      const native=processing&&typeof window.PanelHost.chapterDeadline==="function";
      const timer=native?deadline(()=>window.panelDeviceReply({id:key,timeout:true}),wait):setInterval(()=>{const now=clock(),delta=Math.max(0,now-at);at=now;
        if(processing||!document.hidden&&delta<5000&&!(kind==="cloud"&&payload.op==="configure"))left-=delta;
        if(left<=0)window.panelDeviceReply({id:key,timeout:true});
      },1000);
      pending.set(key,{resolve,cancel:native?timer:()=>clearInterval(timer)});const message={...payload,id:key};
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
    if(typeof FerryCloudAI!=="undefined")FerryCloudAI.cancel?.();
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
        for(let pos=0;pos<t.length;){
          let end=Math.min(t.length,pos+470);
          if(end<t.length){
            // Prefer a clause boundary in unspaced CJK prose, and never
            // cut a supplementary ideograph or emoji between two UTF-16 units.
            const tail=t.slice(pos+220,end);
            const cut=Math.max(...[" ","、","，","；","："].map(mark=>tail.lastIndexOf(mark)));
            if(cut>=0)end=pos+221+cut;
            else if(/[\uD800-\uDBFF]/u.test(t[end-1]))end--;
          }
          chunks.push(t.slice(pos,end).trim());pos=end;
        }}
      else buf+=t;
    }if(buf.trim())chunks.push(buf.trim());return chunks.filter(Boolean);
  }
  const valid=(values,n)=>Array.isArray(values)&&values.length===n;
  const stitch=(pieces,target)=>/^(?:ja|zh)/u.test(target)?
    pieces.reduce((line,part)=>line+(/[\p{Script=Latin}\p{N}]$/u.test(line)&&/^[\p{Script=Latin}\p{N}]/u.test(part)?" ":"")+part,""):
    pieces.join(" ");
  const compactLanguages=new Set(("af ar be bg bn ca cs cy da de el en eo es et fa fi fr ga gl gu "+
    "he hi hr ht hu id is it ja ka kn ko lt lv mk mr ms mt nl no pl pt ro ru sk sl sq sv sw ta te th tl tr uk ur vi zh").split(" "));
  const deeplWait=new Map();
  let contextAIWait=null;
  const contextReady=()=>globalThis.navigator?.onLine!==false&&
    (typeof FerryCloudAI==="undefined"||!FerryCloudAI.limited?.())&&
    !(contextAIWait?.until>Date.now()&&!contextAIWait.session?.aborted);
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
  const firstPersonForms=new Map();
  for(const pair of [
    ...("был думал хотел знал решил сказал понял увидел заметил подумал ожидал устал испугал считал поверил "+
        "забыл вспомнил стал сделал готов уверен прав рад").split(" ").map(word=>[word,word+"а"]),
    ["согласен","согласна"],["должен","должна"],["один","одна"],["мог","могла"],["испугался","испугалась"],
    ["ошибся","ошиблась"],["боялся","боялась"],["растерялся","растерялась"],["влюбился","влюбилась"]
  ])for(const word of pair)firstPersonForms.set(word,pair);
  function russianSpeaker(value,voice){
    if(!voice)return value;
    const inflect=word=>firstPersonForms.get(word)?.[voice==="female"?1:0]||word;
    // Restrict repairs to the explicit first-person subject. Inflect a
    // following predicate too ("я была уверена"), never another character.
    return value.replace(/^([\s"'…«—-]*[Яя]\s+(?:(?:не|уже|совсем|так|тоже|просто)\s+){0,2})([а-яё]+)(?:\s+([а-яё]+))?/u,
      (_,start,first,next)=>start+inflect(first)+(next?" "+(first==="был"||first==="была"?inflect(next):next):""));
  }
  function translatedText(value,job,target){
    if(typeof value!=="string")return value;
    value=value.trim();
    if(job.dialogue){
      // Compact engines may add a closing bracket or slash at the start
      // of a new speech bubble. Preserve intentional marks and fractions.
      if(!/[\/()（）]/u.test(job.text)&&/^[\p{L}¡¿「“]/u.test(job.text)){
        value=value.replace(/^(?:[’']?\)|\/)\s*(?=\p{L})/u,"")
          .replace(/(\p{L})\s+[’']\)\s+(?=\p{L})/gu,"$1 ");
      }
      // Some compact drafts leave an orphaned apostrophe and closing
      // bracket where an English contraction used to be. Leave quoted
      // phrases, deliberate emoticons and real parentheses intact.
      if(job.from==="en"&&target==="ru"&&/\p{L}['’](?:ll|ve|re|d|m)\b/iu.test(job.text)&&
        !/[()（）]/u.test(job.text+value.replace(/[’']\)/gu,"")))
        value=value.replace(/(\p{Script=Cyrillic})\s*[’']\)\s+(?=\p{Script=Cyrillic})/gu,"$1 ");
      if(/^(?:…|\.{3})/u.test(job.text)&&["ru","en"].includes(target)&&!/^…/u.test(value)&&
        !/[»”]/u.test(value)){
        value="…"+value.replace(/^[\s.…«“•·]+/u,"");
      }
      value=FerryDialogue.reversedOrder?.(job.text,job.from,target,value)||value;
      // Short questions can lose punctuation in isolation. Restore it only
      // when the source and output positively ask for the same information.
      if(finalQuestion.test(job.text)&&!finalQuestion.test(value)){
        const intent=FerryDialogue.directQuestion(job.text,job.from);
        if(intent&&intent===FerryDialogue.directQuestion(value,target)){
          const end=(job.text.match(/[?؟？!！]+$/u)?.[0]||"?").normalize("NFKC").replace(/؟/gu,"?");
          value=value.replace(/[.!。！]*$/u,"")+(/^(?:ja|zh)/u.test(target)?end.replace(/\?/gu,"？").replace(/!/gu,"！"):
            target==="ar"?end.replace(/\?/gu,"؟"):target==="fr"?"\u202f"+end:end);
        }
      }
      // Some engines return the source's full-width punctuation in Latin
      // dialogue. Restore Spanish opening marks only for a single sentence.
      if(!/^(?:ja|zh)/u.test(target)){
        value=value.replace(/！/gu,"!").replace(/？/gu,"?").replace(/。/gu,".");
        if(target==="ru"||target==="en")value=value.replace(/[¡¿](?=[\p{L}…])/gu,"");
        if(target==="ar")value=value.replace(/\?(?=[?!…]*$)/gu,"؟");
        else value=value.replace(/؟/gu,"?");
        if(target==="ru"&&/…|\.{3}/u.test(job.text))value=value.replace(/\s*\.{3,}/gu,"…").replace(/^…\s+/u,"…");
        if(target==="es"&&/^[\p{Lu}][^¡¿?!.]*[?!]+$/u.test(value))
          value=(value.includes("?")?"¿":"¡")+value;
      }
    }
    if(!["en","ru"].includes(target))return value;
    if(target==="ru"&&job.dialogue){
      // Protect explicit titles and vocatives from a literal lower-case
      // noun after a pivot. A title alone does not establish a name.
      if(/\b(?:Miss|Mr\.?|Mrs\.?|Ms\.?)\s+\p{Lu}\p{L}{2,}|\bseñorit[ao]\s+\p{Lu}\p{L}{2,}|[\p{Script=Han}]{2,5}小姐/u.test(job.text)){
        value=value.replace(/(^|[\s,])((?:мисс|мистер|миссис|сеньорита)\s+)(\p{Ll})(?=\p{Ll}{2,}[.!?…]*$)/iu,
          (_,space,title,initial)=>space+title+initial.toUpperCase());
      }
      if(job.from==="es"&&/\bdos\s+docenas\b/iu.test(job.text)){
        value=value.replace(/(^|\s)два\s+десятка(?!\p{L})/giu,"$1две дюжины");
      }
      if(job.from==="es"&&/^¡?[Nn]o le prestes a \p{Lu}\p{L}+ mi \p{L}+[!.…]*$/u.test(job.text)){
        // "Prestar" is a loan, not a gift. Require a preserved recipient
        // and possessive before repairing the mistranslated verb.
        value=value.replace(/^Не одаривайте (\p{Lu}\p{Ll}+[оиеуэ]) (мо(?:й|ю|ё|и) \p{Ll}+)([!.…]*)$/u,"Не давай $1 $2 на время$3");
      }
      if(job.from==="en"&&/\btwo\s+dozen\b/iu.test(job.text)){
        value=value.replace(/(^|\s)два\s+дюжина(?!\p{L})/giu,"$1две дюжины");
      }
      // Disambiguate a magic potion from a medical or narcotic drug only
      // with explicit fantasy vocabulary. Preserve the case of the noun.
      if(/魔法薬|魔法藥|魔药|魔藥/u.test(job.text)){
        value=value.replace(/(^|\s)(?:волшебн(?:ый|ое|ых)\s+)?(?:конкурс|соревнование)\s+(?:наркотиков|лекарств)(?!\p{L})/giu,
          (_,space)=>space+(space?"конкурс":"Конкурс")+" зелий")
          .replace(/(^|\s)наркотиков(?!\p{L})/giu,"$1зелий");
      }
    }
    // Impersonal forecasts in Russian have no dummy subject, unlike the
    // English pivot commonly produced by compact models ("it will be ...").
    if(target==="ru"&&job.from==="ja"&&/晴れ|天気|曇り|曇る|蒸し暑い|寒い/u.test(job.text)){
      value=value.replace(/(^|\s)(будет|было)(\s+ли)?\s+это\s+(?=(?:солнечно|облачно|жарко|холодно|ясно|пасмурно|ветрено)(?!\p{L}))/giu,"$1$2$3 ");
    }
    // A pickup can come back as a mix of two Russian constructions,
    // «заехать за ней» and «забрать её». Keep the person and verb together.
    if(target==="ru"&&job.dialogue&&/데리러|迎えに|去接|\b(?:pick .+ up|buscar(?:la|lo))\b/iu.test(job.text)){
      value=value.replace(/(^|\s)за\s+(ней|ним|ними)\s+заберу(?!\p{L})/giu,
        (_,gap,pronoun)=>gap+({ней:"её",ним:"его",ними:"их"})[pronoun.toLowerCase()]+" заберу");
    }
    if(job.from==="es"&&job.dialogue){
      value=value.replace(/[¡¿]/gu,"").replace(/\*([^*]+)\*/gu,"$1").trim();
      if(target==="ru"){
        value=russianSpeaker(value,job.voice);
        // A vocative title is not a religious reference. Require the
        // Spanish form of address as well as the bad pivot in the result.
        if(/,\s*se[nñ]or\s+\p{L}/iu.test(job.text)){
          if(/\bse[nñ]or esposo\b/iu.test(job.text))value=value.replace(/,\s*господь мужа?(?!\p{L})/iu,", господин супруг");
          value=value.replace(/,\s*господь\s+(?=\p{L})/iu,", господин ");
        }
        // In single-clause exclamations this is an emphatic "si", not
        // the start of an unfinished condition. Leave actual if-clauses alone.
        if(/^¡si de todos modos [^,;?!]+!$/iu.test(job.text))
          value=value.replace(/^если (?:вс[её] равно|так или иначе)\s+/iu,"Всё равно ");
        if(/\bel resto de (?:mi vida|tu vida|nuestra vida|nuestras vidas|sus vidas)[.…!]*$/iu.test(job.text))
          value=value.replace(/,\s*остальная часть (?:моей|твоей|нашей|их) жизни(?=[.…!]*$)/iu," всю оставшуюся жизнь");
        if(/^bueno, está bien[.…!]/iu.test(job.text))
          value=value.replace(/^ну, вс[её] в порядке(?=[.…!])/iu,"Ладно, хорошо");
        if(/\bsi eso es lo que (?:quiere|quieres|quieren)\b/iu.test(job.text))
          value=value.replace(/([Ее]сли) это то, что (вы|ты|они|он|она) (хотите|хочешь|хотят|хочет)(?!\p{L})/u,"$1 $2 этого $3");
        // A complete paired Spanish question often comes back as a flat
        // Russian tag ("Правда."). Do not repair a partial/multi-line reply.
        if(/^¿[^¿?]+\?[!…]*$/u.test(job.text)&&/^(?:правда|не правда ли|не так ли|верно|серь[её]зно|разве)(?!\p{L})[^?!….]*[.]?$/iu.test(value))
          value=value.replace(/\.?([»”"']*)$/u,"?$1");
      }
      return value;
    }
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
    "ustedes eres sabes necesito cuidado cállate hazlo dime corre esto eso aquello verdad").split(" "));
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
  // A fluent reviewer can still turn a negative command into its opposite.
  // Restrict this check to explicit commands and affirmative imperative
  // translations. Allow paraphrases and speech with a second clause.
  const prohibitions=[
    {en:/^(?:do not|don['’]t|never) open\b/iu,es:/^¡?no abras?\b/iu,ko:/열지\s*마(?:라|세요|요)?[.!…]*$/u,
      ja:/開けないで(?:ください)?[!。…]*$/u,zh:/^(?:请|請)?(?:别|別|不要|不准)[开開]/u,
      affirmative:/^(?:please open\b|open\b|откр(?:ой|ывай)(?:те)?(?!\p{L}))/iu},
    {en:/^(?:do not|don['’]t|never) touch\b/iu,es:/^¡?no toques?\b/iu,ko:/만지지\s*마(?:라|세요|요)?[.!…]*$/u,
      ja:/触らないで(?:ください)?[!。…]*$/u,zh:/^(?:请|請)?(?:别|別|不要|不准)碰/u,
      affirmative:/^(?:(?:please )?touch\b|тр(?:онь|огай)(?:те)?(?!\p{L}))/iu},
    {en:/^(?:do not|don['’]t|never) move\b/iu,es:/^¡?no te muevas\b/iu,ko:/움직이지\s*마(?:라|세요|요)?[.!…]*$/u,
      ja:/動かないで(?:ください)?[!。…]*$/u,zh:/^(?:请|請)?(?:别|別|不要|不准)[动動]/u,
      affirmative:/^(?:(?:please )?move\b|(?:двигай(?:тесь|ся)|шевели(?:тесь|сь))(?!\p{L}))/iu},
    {en:/^(?:do not|don['’]t|never) look back\b/iu,es:/^¡?no mires atrás/iu,ko:/돌아보지\s*마(?:라|세요|요)?[.!…]*$/u,
      ja:/振り(?:返ら|向か)ないで(?:ください)?[!。…]*$/u,zh:/^(?:请|請)?(?:别|別|不要|不准)回[头頭]/u,
      affirmative:/^(?:(?:please )?look back\b|(?:оберни(?:тесь|сь)|огляни(?:тесь|сь))(?!\p{L}))/iu}
  ];
  function reversedCommand(source,from,value,target){
    if(!["en","ru"].includes(target)||/[,，;；?？]/u.test(source))return false;
    return prohibitions.some(rule=>rule[from?.split("-")[0]]?.test(source.normalize("NFKC"))&&rule.affirmative.test(value));
  }
  function usable(value,job,target){
    if(typeof value!=="string"||!value.trim()||value.length>9000||!/\p{L}/u.test(value)||value.includes("�"))return false;
    // Discard runaway drafts from old packs or online providers, including
    // cache hits. Keep deliberate source chanting, stutters and long cries.
    if(job.dialogue&&value.length>=9&&(/(\p{L})\1{8}/iu.test(value)||
      /(?:^|[^\p{L}])(\p{L}{2,18})(?:[\s,.!…-]{1,4}\1){3}(?!\p{L})/iu.test(value)||
      target==="ru"&&/(?:^|[^\p{L}])([а-яё]{5,14})[а-яё]{0,3}(?:[\s,.!…-]{1,4}\1[а-яё]{0,3}){3}(?!\p{L})/iu.test(value))&&
      !/(\p{L}{1,18})(?:[^\p{L}\p{N}]{0,5}\1){2}/iu.test(job.text))return false;
    const targetLetters=scriptLetters(value,target);
    if((job.dialogue||job.prose||target==="en"||target==="ru")&&targetLetters*2<value.match(/\p{L}/gu).length)return false;
    if(job.dialogue||job.prose){
      // Horde checks joined sentences as one unit. Elsewhere a different
      // explicit number in a single dialogue line is unsafe, including in
      // cached drafts. Spelled-out numbers may legitimately have no digits.
      if(job.dialogue&&!job.community&&/[0-9０-９]/u.test(job.text)&&/[0-9０-９]/u.test(value)){
        const digits=s=>s.normalize("NFKC").match(/\d+/gu).sort().join(",");
        if(digits(job.text)!==digits(value))return false;
      }
      if(job.dialogue&&reversedCommand(job.text,job.from,value,target))return false;
      if(job.dialogue&&job.from?.startsWith("zh")&&/[离離][开開]船[还還]有[0-9０-９一二两兩三四五六七八九十半几幾]+(?:分|秒|小[时時])/u.test(job.text.replace(/\s/gu,""))&&
        (target==="en"&&/\b(?:leave|leaving|get off|getting off|disembark from) (?:the |our )?(?:ship|boat|ferry)(?!\s+behind)\b/iu.test(value)||
         target==="ru"&&/покин\p{L}* (?:судно|корабль|лодку)|сойти с (?:судна|корабля|лодки)/iu.test(value)))return false;
      if(job.ai&&/[\u0000-\u0008\u000b\u000c\u000e-\u001f]|^(?:\x60\x60\x60|(?:translation|перевод)\s*[:：])/iu.test(value))return false;
      if(finalQuestion.test(job.text)&&!finalQuestion.test(value))return false;
      if(job.dialogue&&finalQuestion.test(job.text)){
        const expected=FerryDialogue.directQuestion(job.text,job.from),actual=FerryDialogue.directQuestion(value,target);
        if(expected&&actual&&expected!==actual)return false;
      }
      // Validate every target before saving a model response, including
      // scripts that the English/Russian-specific checks below do not cover.
      if(target!=="ko"&&/\p{Script=Hangul}/u.test(value))return false;
      if(target!=="ja"&&/[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(value))return false;
      if(!/^(?:ja|zh|ko)/u.test(target)&&/\p{Script=Han}/u.test(value))return false;
      if(job.from==="en"&&target==="es"&&FerryDialogue.equivalent(job.text,value)&&
        /\b(?:i|you|he|she|we|they|my|your|our|the|is|was|were|what|who|where|why|how|yes|thanks|please|wait|stop|help|hello)\b/iu.test(value))return false;
    }
    if(target!=="en"&&target!=="ru")return true;
    if(job.dialogue&&job.from==="ko"&&FerryDialogue.changesKoreanQuestion(job.text,value,target))return false;
    if((job.dialogue||job.prose)&&job.from==="es"){
      if(copiedSpanish(job.text,value))return false;
      if(/[¿?]/u.test(job.text)&&!/[?？]/u.test(value))return false;
    }
    if(target==="ru"&&job.ai&&job.dialogue){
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
        const prohibits=target==="en"?/\b(?:no|never|not|freeze|don['’]t|stop|avoid|stay|keep|back|leave|quit|mustn['’]t)\b/iu:
          /(?:^|[^\p{L}])(?:не|нет|нельзя|замри|замрите|прекрати\p{L}*|перестань\p{L}*|хватит|стой\p{L}*|держи\p{L}*|оставь\p{L}*|прочь|подальше|запрещ\p{L}*)(?!\p{L})/iu;
        if(!prohibits.test(command))return false;
      }
    }
    return targetLetters>foreign&&foreign<original;
  }
  function usableDialogue(value,text,from,to){
    return usable(value,{text,from,dialogue:true,ai:true},to);
  }
  // Cloud requests must distinguish identical lines at different positions.
  // Local models see only the input text, however. Decode a shared draft once
  // and restore each slot before applying its speaker and scene corrections.
  function localBatch(batch){
    const distinct=new Map(),positions=[];
    for(const job of batch){
      if(!distinct.has(job.localText))distinct.set(job.localText,distinct.size);
      positions.push(distinct.get(job.localText));
    }
    return {texts:[...distinct.keys()],expand:values=>positions.map(i=>values[i])};
  }
  // An optional second reading with the same phone packs. A compact
  // decoder can skip one of two sentences or mistake display lettering
  // for a name. Keep the whole utterance as the primary draft.
  async function checkLocal(batch,values,from,to,check,adaptive=false){
    const variants=new Map(),parts=new Set();
    for(const [i,job] of batch.entries()){
      const source=job.localText;
      if(!job.dialogue||source.length>240||source.length<2)continue;
      let chunks=source.split(/(?<=[。！？!?])\s*(?=[\p{L}¡¿])|(?<=[\p{Ll}]{2}\.)\s+(?=[\p{Lu}¡¿])|(?<=[가-힣]\.)(?:\s+)(?=[가-힣])/u);
      if(chunks.length>4||chunks.some(s=>!/\p{L}/u.test(s)))continue;
      // Adaptive uses a second decode only for rejected drafts, lost
      // sentence boundaries and likely omissions. No back-translation.
      if(adaptive){
        const draft=translatedText(values[i],job,to);
        const ends=draft?.match(/[.!?。！？]+(?=\s|$|[\p{L}])/gu)?.length||0;
        if(usable(draft,job,to)&&(chunks.length===1||ends>=chunks.length))continue;
      }
      if(chunks.length===1){
        const plain=source.replace(/^[…\s]+|[…~～〜]+$/gu,"").trim();
        if(!plain)continue;
        const alt=/[.!?。！？]$/u.test(plain)?plain:plain+(/^(?:zh|ja)/u.test(from)?"。":".");
        if(alt===source)continue;
        chunks=[alt];
      }
      variants.set(i,chunks);
      for(const s of chunks)parts.add(s);
    }
    if(!parts.size)return values;
    async function decode(inputs,source,target){
      const output=new Map(),lines=[...inputs];
      for(let i=0;i<lines.length;i+=24){
        check();
        const texts=lines.slice(i,i+24);
        const reply=await call("compact",{from:source,to:target,texts});check();
        if(!valid(reply.texts,texts.length))break;
        texts.forEach((s,k)=>{if(typeof reply.texts[k]==="string")output.set(s,reply.texts[k]);});
      }
      return output;
    }
    const drafts=await decode(parts,from,to),alternatives=new Map(),reverse=new Set();
    const key=s=>s?.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]/gu,"");
    const result=values.slice();
    for(const [i,chunks] of variants){
      const job=batch[i],primary=translatedText(values[i],job,to);
      const segments=chunks.map(text=>translatedText(drafts.get(text),{...job,text},to));
      if(segments.some((v,k)=>!usable(v,{...job,text:chunks[k]},to)))continue;
      const other=stitch(segments,to);
      if(!usable(other,job,to))continue;
      if(!usable(primary,job,to)){result[i]=other;continue;}
      if(key(other)===key(primary))continue;
      // Positive evidence that the first decoder dropped a complete turn.
      if(segments.length>1&&segments.some(s=>key(s)===key(primary))){
        result[i]=other;continue;
      }
      if(adaptive||key(job.localText).length<4||from==="zh-Hant")continue;
      alternatives.set(i,[primary,other]);reverse.add(primary);reverse.add(other);
    }
    // Back-translation is a tie breaker, never a quality percentage.
    // Only switch on exact recovery and substantial loss in the first
    // draft. No reverse model is opened when both forward readings agree.
    if(reverse.size){
      const readings=await decode(reverse,to,from);
      for(const [i,[primary,other]] of alternatives){
        const source=key(batch[i].localText),first=key(readings.get(primary));
        if(first&&first.length<source.length*.65&&key(readings.get(other))===source)result[i]=other;
      }
    }
    return result;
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
  function cloudContext(ordered,index,neighbors,limit,numbered,windowSize,cache){
    const {from,lettering}=ordered[index];
    const offset=lettering?ordered.findIndex(row=>row.lettering):0;
    const start=offset+Math.floor((index-offset)/windowSize)*windowSize,end=start+windowSize;
    const key=from+":"+lettering+":"+start;
    if(cache.has(key))return {text:cache.get(key),position:index-start};
    const matching=(rows,scene=false)=>rows.flatMap((row,i)=>{
      if(row.from!==from||row.lettering!==lettering)return [];
      const voice=scene&&row.voice?"[speaker: "+row.voice+"] ":"";
      return [(scene&&numbered?"["+i+"] ":"")+voice+row.rec.text];
    });
    const adjacent=rows=>(rows||[]).filter(row=>row.lang===from&&row.lettering===lettering).map(row=>row.text);
    const before=[...adjacent(neighbors?.before),...matching(ordered.slice(Math.max(0,start-(numbered?10:2)),start))].join("\n");
    const scene=ordered.slice(start,end);
    const batch=matching(scene,true).join("\n");
    const after=[...matching(ordered.slice(end,end+2)),...adjacent(neighbors?.after)].join("\n");
    // Keep narrator asides separate from the characters' replies. A
    // layout cue is suggestive only; don't infer identity from typography.
    const captions=numbered&&lettering?scene.flatMap((row,i)=>
      row.from===from&&row.caption?[i]:[]):[];
    const role=captions.length?"Possible narration at positions: "+captions.join(", ")+".\n":"";
    limit-=role.length;
    if(numbered)limit-="Scene:\n".length+(before?"Previous:\n".length:0)+(after?"Next (reference only):\n".length:0);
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
      role+"Scene:\n"+current].filter(Boolean).join("\n"):
      [previous,current,following].filter(Boolean).join("\n");
    cache.set(key,text);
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
    const rescue=onlineOnly&&compact&&options.finishOffline===true;
    const assisted=ai&&!onlineOnly;
    const checked=compact&&!cloud&&["checked","adaptive"].includes(options.localMode);
    let session=null,offlineReason="";
    const check=()=>{
      if(session?.aborted)throw Error("Sign in again to use online AI.");
      if(!active())throw Error("Paused.");
    };
    check();
    const doc=JSON.parse(JSON.stringify(page));doc.target=to;doc.originalOnly=false;
    const prose=options.prose??(!doc.comic&&doc.items.every(item=>item.type==="text"));
    // “Raw” flags an untranslated edition on a chapter listing. Translating
    // that metadata as “draft” changes the meaning of the title.
    const heading=doc.title?.replace(/\s+\braw\s+(?=chapter\s+\d)/iu," ")||"";
    const title={text:heading,lang:FerryLanguage.detect(heading,doc.lang)};
    const speech=new Set(doc.items.flatMap(item=>item.type==="image"?item.regions||[]:[]));
    const engines=new Set();
    const all=[title,...doc.items.flatMap(x=>x.type==="text"?[x]:x.regions||[])].filter(r=>r.text?.trim());
    const reactions=[];
    const effects=[...(options.neighbors?.effects||[])];
    const voices=to==="ru"&&speech.size?FerryDialogue.spanishVoices([
      ...(options.neighbors?.before||[]).slice(-8),...speech
    ]):new Map();
    const scenes=new Map(),previous=new Map();
    if((!cloud||assisted||rescue)&&speech.size){
      const localLines=[...(options.neighbors?.before||[]).filter(r=>r.lettering!==false).slice(-12),
        ...all.filter(r=>speech.has(r)&&!FerryDialogue.isEffect(r)&&!r.incomplete),...(options.neighbors?.after||[]).slice(0,4)];
      localLines.forEach((row,i)=>{
        if(!speech.has(row))return;
        previous.set(row,localLines[i-1]?.text);
        if(["en","ru"].includes(to)&&/[가-힣]/u.test(row.text))
          scenes.set(row,localLines.slice(Math.max(0,i-(/라면|기꺼이/u.test(row.text)?12:8)),i+5).map(r=>r.text.trim()).join("\n"));
      });
    }
    const sourceOf=rec=>{
      if(!speech.has(rec))return override||(rec.lang&&rec.lang!=="und"?rec.lang:doc.lang);
      if(/\p{Script=Hangul}/u.test(rec.text))return "ko";
      if(/[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(rec.text))return "ja";
      if(rec.lang&&rec.lang!=="und")return rec.lang;
      return FerryLanguage.detect(rec.text,doc.lang||"und");
    };
    const lookup=FerryDialogue.savedLookup(options.savedPhrases,to);
    // Include nearby narration in local sense disambiguation, even while
    // artwork is still scanning. Do not send this window to any provider.
    const narration=(!cloud||assisted)&&["ru","en"].includes(to)&&all.some(r=>!speech.has(r)&&/[가-힣]/u.test(r.text))
      ?[...(options.neighbors?.before||[]).slice(-5),...all.slice(0,12),...(options.neighbors?.after||[]).slice(0,4)]
        .filter(row=>!row.edited&&!row.manual&&!row.incomplete&&!lookup?.has(row.text))
        .map(row=>row.text?.slice(0,200)).join("\n"):"";
    const narrativeBackup=new Map();
    const vocabulary=options.fresh||options.retrying?undefined:
      Object.hasOwn(options,"vocabulary")?options.vocabulary:FerryDialogue.chapterVocabulary([],0,doc.items,to,lookup);
    const ordered=all.filter(rec=>{
      delete rec.chapterTerm;
      if((rec.edited||rec.manual)&&rec.translated?.trim()&&(!page.target||page.target===to)){
        engines.add("Manual correction");
        return false;
      }
      // Explicit whole-line preferences take precedence over cached model drafts.
      // Preserve manual chapter edits and never replace part of a word or sentence.
      const saved=lookup?.(rec.text,sourceOf(rec));
      if(saved){
        rec.translated=saved;rec.translationProvider="Saved translation";delete rec.translationIssue;delete rec.aiIssue;
        engines.add(rec.translationProvider);return false;
      }
      if(narration&&!speech.has(rec)&&(!override||override==="ko")&&(rec===title||sourceOf(rec)==="ko")){
        const resolved=FerryDialogue.localNarration(rec.text,to,narration,rec===title||!!rec.level);
        if(resolved&&assisted)narrativeBackup.set(rec,resolved);
        else if(resolved){
          rec.translated=resolved;rec.translationProvider="Translation memory";
          delete rec.translationIssue;delete rec.aiIssue;
          engines.add(rec.translationProvider);return false;
        }
      }
      if(vocabulary&&speech.has(rec)){
        const recalled=vocabulary.recall(rec,sourceOf(rec));
        if(recalled){
          rec.translated=recalled;rec.translationProvider="Translation memory";rec.chapterTerm=true;
          delete rec.translationIssue;delete rec.aiIssue;delete rec.visionTarget;
          engines.add(rec.translationProvider);return false;
        }
      }
      if(options.cloudVision&&contextAvailable&&speech.has(rec)&&rec.visionTarget===to&&rec.translated?.trim()&&rec.translationProvider){
        engines.add(rec.translationProvider);return false;
      }
      delete rec.visionTarget;
      delete rec.aiIssue;
      // Drawn sounds can sit between two halves of one sentence. Resolve
      // known effects before numbering the actual dialogue for translation.
      if(speech.has(rec)&&!rec.incomplete){
        const drawn=FerryDialogue.isEffect(rec);
        const sound=typeof FerryHorde!=="undefined"&&FerryHorde.soundEffect(rec.text,to,drawn,rec.graphic,effects);
        if(drawn)effects.push(rec.text);
        const name=!drawn&&rec.nameBadge&&typeof FerryHorde!=="undefined"&&FerryHorde.badgeName?.(rec,to);
        const field=rec.field&&sourceOf(rec)==="ko"&&rec.confidence>=.9&&typeof FerryHorde!=="undefined"&&
          FerryHorde.fieldLabel?.(rec.text,to);
        const local=field||name||sound||(!cloud&&!drawn&&FerryDialogue.localReply(rec.text,sourceOf(rec),to,previous.get(rec),rec))||
          (!cloud&&scenes.has(rec)&&typeof FerryHorde!=="undefined"&&FerryHorde.localDialogue?.(rec.text,to,scenes.get(rec)));
        if(local){
          if(community&&!drawn)reactions.push(rec.text);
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
      const from=sourceOf(rec);
      const lines=rec.sourceLines;
      const repetition=lettering&&from==="ko"&&lines?.length>1&&FerryDialogue.equivalent(rec.text,lines.join(" "))&&
        lines.every(line=>FerryDialogue.clean(line,from)===lines[0]);
      const contextual=cloud&&!repetition?(ai?"ai":true):false;
      const units=lettering?FerryDialogue.translationUnits(rec.text,from||"und",contextual,lines):[rec.text];
      const backup=(assisted||rescue)&&lettering&&!FerryDialogue.isEffect(rec)?
        FerryDialogue.localReply(rec.text,from,to,previous.get(rec),rec)||
        (scenes.has(rec)&&typeof FerryHorde!=="undefined"&&FerryHorde.localDialogue?.(rec.text,to,scenes.get(rec))):
        narrativeBackup.get(rec);
      const caption=lettering&&FerryDialogue.caption(rec)&&(!FerryDialogue.isEffect(rec)||!!rec.graphic?.print);
      const turns=!cloud&&!repetition&&units.length>1&&units.every(unit=>/[!?？！]$/u.test(unit));
      return {rec,from,lettering,caption,voice:voices.get(rec),backup,turns,parts:units.flatMap(split)};
    });
    const groups=new Map(),approved=new Set(),jobs=new Map(),links=[];
    // Number repeated cloud dialogue even when a sibling was cached or
    // translated already. "I did" can refer to a different person on each turn.
    const seen=new Set();
    const numbered=community||ai&&ordered.some(row=>{
      if(!row.lettering)return false;
      if(row.caption)return true;
      const text=row.parts.join(" ");
      if(seen.has(text))return true;
      seen.add(text);return false;
    });
    const notes=ai&&options.translationNotes?"Chapter notes: "+options.translationNotes.replace(/\s+/gu," ").slice(0,320):"";
    const history=ai&&options.chapter?options.chapter.split("\n"):[];
    if(!community)while(history.length&&history.join("\n").length>550)history.shift();
    // A site may interleave translated UI labels, captions and foreign
    // dialogue. Count only lines in the current request language towards
    // each cloud window. Preserve original positions for Horde's joiner.
    const lanes=new Map(),windows=new Map();
    // Future OCR lines can already match a private phrase but not have a
    // provider label yet. Keep them out of every model's reference window.
    const publicRows=rows=>rows?.filter(r=>!r.edited&&!r.manual&&!r.chapterTerm&&r.translationProvider!=="Saved translation"&&
      r.translationProvider!=="Manual correction"&&!lookup?.has(r.text));
    const adjacent=cloud&&options.neighbors?{before:publicRows(options.neighbors.before),after:publicRows(options.neighbors.after)}:undefined;
    if(ai&&!community)for(const e of ordered){
      if(!e.from||e.from==="und")e.from="";
      const laneKey=e.from+":"+e.lettering;
      if(!lanes.has(laneKey))lanes.set(laneKey,[]);
      e.laneKey=laneKey;
      e.slot=lanes.get(laneKey).push(e)-1;
    }
    for(const [i,e] of ordered.entries()){
      // Completed siblings still supply their original scene positions during a panel retry.
      if(ai&&options.retrying&&e.lettering&&!e.rec.translationIssue&&
        (e.rec.translationProvider===aiName||community&&hordeMode==="all"&&e.rec.translationProvider==="Context AI")&&
        usable(e.rec.translated,{text:e.rec.text,from:e.from,dialogue:true,community,ai},to)){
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
      const memory=e.lettering||prose?[history.join("\n"),notes].filter(Boolean).join("\n"):"";
      const limit=ai&&!community?1600-(memory?memory.length+1:0):community?1600-(notes?notes.length+1:0):3500;
      const indexed=community||numbered&&e.lettering;
      const {text:nearby,position}=cloud?cloudContext(lanes.get(e.laneKey)||ordered,e.slot??i,adjacent,limit,indexed,community?FerryHorde.maxLines:8,windows):{text:""};
      const context=community&&e.lettering?[options.chapter,
        reactions.length?"Spoken reactions (reference only): "+reactions.slice(-6).join(" "):"",notes,nearby].filter(Boolean).join("\n"):
        [memory,nearby].filter(Boolean).join("\n");
      const group=JSON.stringify([e.from,context,e.lettering]);
      if(!groups.has(group))groups.set(group,[]);
      const refs=e.parts.map((text,part)=>{
        const dialogue=e.lettering;
        if(e.turns){
          const value=FerryDialogue.localReply(text,e.from,to,part?e.parts[part-1]:previous.get(e.rec));
          if(value){
            engines.add("Translation memory");
            return {text,value,provider:"Translation memory"};
          }
        }
        const localText=FerryDialogue.localInput(text,e.from,dialogue?previous.get(e.rec):"");
        const localKey=JSON.stringify(["pf30",checked&&dialogue?options.localMode:compact?"compact":fallbackOnly?"portable":"local",quality,dialogue,e.from,to,localText,...(e.voice?[e.voice]:[])]);
        // Identical lines in the same scene can have different speakers or referents.
        const key=community?JSON.stringify(["pf29","horde-v17",hordeMode,dialogue,e.from,to,context,position,text]):
          ai?JSON.stringify(["pf29","context-ai-v11",dialogue,e.from,to,context,indexed?position:null,text]):
          cloud?JSON.stringify(["pf29","cloud",dialogue,e.from,to,context,text]):localKey;
        if(!jobs.has(key)){
          const j={key,localKey,text,localText,from:e.from,context,position,dialogue,community,ai,voice:e.voice,backup:e.backup,
            caption:e.caption,prose:ai&&prose&&!dialogue&&e.rec!==title,order:jobs.size};
          jobs.set(key,j);groups.get(group).push(j);
        }
        return jobs.get(key);
      });links.push([e.rec,refs]);
    }
    const entries=[...jobs.values()];
    // Resolve local-only batches (including illustrated sounds, corrections
    // and saved phrases) without refreshing credentials or opening IndexedDB.
    if(entries.length&&ai&&(community||contextAvailable)){
      if(assisted&&globalThis.navigator?.onLine===false)offlineReason="Context AI could not be reached.";
      else try{session=await FerryAccount.aiSession();}
      catch(error){
        if(!assisted)throw error;
        // Never send anything without a session after a lost connection.
        offlineReason="Context AI could not be reached.";
      }
      check();
    }
    const hits=options.fresh||!entries.length?[]:await FerryData.read("phrases",entries.map(j=>j.key));
    check();
    let done=0;
    hits.forEach((value,i)=>{
      if(ai&&!session)return;
      const job=entries[i];
      const saved=(community||!cloud&&compact&&value?.provider==="On-device translation")&&typeof value?.text==="string"?value:null;
      const text=translatedText(saved?saved.text:value,job,to);
      if(usable(text,job,to)){
        job.value=text;job.provider=ai?aiName:"Translation memory";
        if(!cloud&&saved)job.provider=saved.provider;
        if(saved?.provider==="Context AI"&&hordeMode==="all")job.provider=saved.provider;
        if(saved?.model&&typeof saved.model==="string")job.model=saved.model;
        engines.add(job.provider);done++;
      }
    });
    const update=()=>progress("Translating text and dialogue",done,entries.length);
    // Apply scene-specific repairs after cache lookup, both for the early
    // preview and the final text. Never rewrite a successful online draft.
    function renderDraft(rec,refs){
      const draft=stitch(refs.map(job=>speech.has(rec)?smoothDialogue(job.value,to):job.value),to);
      if(scenes.has(rec)&&(!cloud||refs.every(job=>job.aiIssue))&&typeof FerryHorde!=="undefined")
        return FerryHorde.localDialogue?.(rec.text,to,scenes.get(rec),draft)||draft;
      return draft;
    }
    // A translated heading, a second language, or a single local fallback
    // can still be pending. Publish only validated complete bubbles meanwhile.
    function previewReady(){
      if(!options.preview||!ai||done>=entries.length)return;
      let changed=false;
      for(const [rec,refs] of links){
        if(!speech.has(rec)||!refs.length||!refs.every(job=>job.value))continue;
        const text=renderDraft(rec,refs);
        if(rec.translated===text)continue;
        rec.translated=text;changed=true;
      }
      if(changed)options.preview(doc.items);
    }
    if(done)previewReady();
    async function accept(batch,values,engine,cacheKey){
      if(!valid(values,batch.length))return 0;
      const writes=[];
      batch.forEach((job,i)=>{
        const value=translatedText(values[i],job,to);
        if(usable(value,cacheKey==="localKey"&&community?{...job,community:false}:job,to)){
          job.value=value;job.provider=job.selectedProvider||engine;
          engines.add(job.provider);
          const attributed=community&&cacheKey==="key"||cacheKey==="localKey"&&compact&&engine==="On-device translation";
          writes.push([job[cacheKey],attributed?{text:value,provider:job.provider,model:job.model}:value]);
        }
      });
      if(writes.length){
        if(cacheKey)await FerryData.write("phrases",writes);
        done+=writes.length;update();previewReady();
      }
      return writes.length;
    }
    // One unsupported or failed language leaves its own passages pending while other groups keep going.
    const queues=[...groups.values()];
    if(ai&&!community)queues.sort((a,b)=>Number(b[0]?.dialogue)-Number(a[0]?.dialogue));
    for(const group of queues){
      const pendingJobs=()=>group.filter(j=>!j.value);
      if(!pendingJobs().length)continue;
      const {from,context}=group[0],pairId=from+":"+to;
      let reason="";
      let previewOpen=true;
      const localDrafts=new Map();
      if(rescue&&session&&options.preview&&group[0].dialogue&&!options.retrying&&!globalThis.document?.hidden&&
        compactLanguages.has(from.split("-")[0])&&compactLanguages.has(to.split("-")[0])){
        const batch=pendingJobs().slice(0,12),{texts,expand}=localBatch(batch);
        // Never block the online request, download a pack for a preview,
        // publish beyond this group, or save a draft as a final response.
        call("compact",{from,to,texts,preview:true}).then(reply=>{
          if(!previewOpen||session.aborted||!active()||!valid(reply.texts,texts.length))return;
          expand(reply.texts).forEach((value,i)=>{
            const job=batch[i],text=translatedText(value,job,to);
            if(!job.value&&usable(text,{...job,community:false},to))localDrafts.set(job,text);
          });
          const preview=new Map();
          for(const [rec,refs] of links)if(refs.every(job=>localDrafts.has(job)))
            preview.set(rec,{...rec,translated:stitch(refs.map(job=>localDrafts.get(job)),to),translationProvider:"On-device preview"});
          if(preview.size&&!document.hidden)options.preview(doc.items.map(item=>item.regions?
            {...item,regions:item.regions.map(r=>preview.get(r)||r)}:item));
        }).catch(()=>{});
      }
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
            // Keep the first online pass intact. With a phone fallback,
            // bound all repair requests in a scene together, so five bad
            // lines cannot each hold the next panel for a full timeout.
            let repairUntil=0;
            const budget=hordeMode==="fast"?12000:hordeMode==="standard"?28000:36000;
            repairs:for(const limit of [firstLimit,6,3,1]){
              const missing=pendingJobs();
              if(!missing.length||limit===1&&(missing.length>3||rescue&&hordeMode==="fast"))break;
              // If the worker truncated an entire large reply, two half
              // batches usually suffice. Skip this pass for individual gaps.
              if(limit===6&&missing.length<8)continue;
              if(limit===3&&missing.length===1&&hordeMode==="all")continue;
              const revision=limit<firstLimit;
              for(const batch of cloudBatches(missing,true,true,limit)){
                // Do not spend the full slow-queue timeout in Fast when
                // the reader explicitly selected a phone fallback.
                let repairLimit=rescue&&!revision&&hordeMode==="fast"?16000:undefined;
                if(rescue&&revision){
                  repairUntil||=Date.now()+budget;
                  repairLimit=repairUntil-Date.now();
                  if(repairLimit<1200||FerryHorde.retryDelay?.()>repairLimit)break repairs;
                }
                check();progress(revision?"Checking untranslated lines":"Translating with AI Horde",done,entries.length);
                const request={from,to,context,dialogue:batch[0].dialogue,texts:batch.map(j=>j.text),
                  chapterKey:options.chapterKey,positions:batch.map(j=>j.position),captions:batch.map(j=>j.caption),
                  mode:hordeMode,revision,repairLimit,finalPass:limit===1,recovery:!!options.retrying};
                const result=await FerryHorde.translate(request,controller.signal,seconds=>
                  progress("AI Horde is busy · retrying in "+seconds+"s",done,entries.length),
                  (values,sameModel)=>{
                    previewOpen=false;
                    progress(sameModel?"Checking the draft":"Checking the draft with a second model",done,entries.length);
                    if(!options.preview||!request.dialogue||!valid(values,batch.length))return;
                    const drafts=new Map();
                    for(const [i,job] of batch.entries()){
                      const text=translatedText(values[i],job,to);
                      if(!usable(text,job,to))return;
                      drafts.set(job,text);
                    }
                    for(const [rec,refs] of links){
                      if(refs.every(job=>drafts.has(job)))rec.translated=stitch(refs.map(job=>drafts.get(job)),to);
                    }
                    options.preview(doc.items);
                  });
                check();
                // Choose one complete version of a sentence. Mixing halves
                // can move a name or a negation into the wrong balloon.
                const sizes=new Map(result.groups);
                let reviewed=0,primaryGood=0,reviewGood=0;
                for(let start=0;start<batch.length;){
                  const count=sizes.get(start)||1;
                  const part=batch.slice(start,start+count);
                  const complete=values=>values&&part.every((job,i)=>usable(translatedText(values[start+i],job,to),job,to));
                  // Count across a joined sentence. A numeral may move
                  // across its balloon divider in natural target grammar.
                  const numbers=text=>text.normalize("NFKC").match(/\d+/gu)?.sort().join(",")||"";
                  const expected=numbers(part.map(job=>job.text).join(" "));
                  const choices=[result.review,result.texts,result.alternative].filter(complete);
                  const digits=lines=>numbers(lines.slice(start,start+count).join(" "));
                  const reliable=lines=>choices.includes(lines)&&(!expected||!digits(lines)||digits(lines)===expected);
                  if(reliable(result.texts))primaryGood+=count;
                  if(reliable(result.review))reviewGood+=count;
                  // A number spelled out in words is a valid alternative.
                  // A different explicit number is unsafe even when all
                  // available drafts disagree with the original.
                  const selected=choices.find(lines=>digits(lines)===expected)||
                    choices.find(lines=>!expected||!digits(lines));
                  if(selected){
                    if(selected===result.review)reviewed+=count;
                    const cloudLine=selected===result.alternative;
                    const model=selected===result.review?result.reviewModel:result.primary?.id;
                    for(const job of part){
                      job.selectedProvider=cloudLine?"Context AI":aiName;
                      if(!cloudLine&&model)job.model=model;
                    }
                    result.texts.splice(start,count,...selected.slice(start,start+count));
                  }else{
                    result.texts.fill(null,start,start+count);
                  }
                  start+=count;
                }
                if(request.dialogue&&result.primary?.id){
                  FerryHorde.feedback?.(result.primary.id,from,to,primaryGood,batch.length);
                  if(result.reviewModel&&result.reviewModel!==result.primary.id)
                    FerryHorde.feedback?.(result.reviewModel,from,to,reviewGood,batch.length);
                }
                if(reviewed)engines.add("AI Horde review");
                const save=!["team","all"].includes(hordeMode)||!request.dialogue||reviewed===batch.length||result.agreement;
                await accept(batch,result.texts,aiName,save?"key":null);
                // A failed batch may contain several independent halves.
                // Give each half its first repair within the time budget.
                if(rescue&&revision&&hordeMode==="fast"&&batch.every(job=>!job.value))break repairs;
              }
            }
          }catch(error){
            check();
            if(!rescue||controller.signal.aborted||!session||
               !/busy|retry remaining|connection|fetch failed|network|took too long|unavailable/iu.test(error.message))throw error;
            reason=error.message;
          }finally{if(communityRequest===controller)communityRequest=null;}
        }else if(offlineReason)reason=offlineReason;
        else if(ai&&!aiReady)reason=typeof FerryCloudAI!=="undefined"&&FerryCloudAI.configured()?
          "Sign in to a verified account to use Context AI.":"Context AI is unavailable.";
        else if(ai&&contextAIWait?.until>Date.now()&&!contextAIWait.session?.aborted)reason=contextAIWait.reason;
        else if(cloud&&(ai||Date.now()>=(deeplWait.get(shared)||0))){
          for(const batch of cloudBatches(pendingJobs(),ai,false,ai&&options.retrying?3:undefined)){
            check();
            if(ai)progress("Translating with Context AI",done,entries.length);
            const request={from,to,context,texts:batch.map(j=>j.text)};
            // A dense panel or a long web passage can take several requests
            // inside a single flow step. Carry a couple of completed turns
            // forward without evicting chapter notes or later dialogue.
            if(ai&&(batch[0].dialogue||prose)){
              const start=batch[0].order;
              let room=Math.min(300,1600-context.length);
              const pairs=[];
              for(let i=start-1;i>=Math.max(0,start-12)&&room>0&&pairs.length<2;i--){
                const prior=entries[i];
                if(prior.from!==from||prior.dialogue!==batch[0].dialogue||prior.provider!==aiName||!prior.value)continue;
                const pair=prior.text+" → "+prior.value;
                if(pair.length+1>room||context.includes(pair))continue;
                pairs.unshift(pair);room-=pair.length+1;
              }
              if(pairs.length)request.context=pairs.join("\n")+"\n"+context;
            }
            const r=ai?await FerryCloudAI.translate({...request,chapterKey:options.chapterKey,dialogue:batch[0].dialogue,automatic:assisted,
              positions:numbered&&batch[0].dialogue?batch.map(job=>job.position):undefined}):
              shared?await FerryRelay.translate(request):await call("cloud",{op:"translate",...request});check();
            if(r.error||r.timeout||!valid(r.texts,batch.length)){
              reason=r.error||(r.timeout?providerName+" did not respond.":providerName+" returned an incomplete batch.");
              if(ai&&[400,422].includes(r.status))continue;
              if(r.timeout||r.connected===false||r.status===0||[401,403,429,456].includes(r.status)||r.status>=500){
                const until=Date.now()+(r.status===429&&ai?5*60000:60000);
                if(ai){
                  if(r.status!==401)contextAIWait={until,reason,session};
                }else deeplWait.set(shared,until);
              }
              break;
            }
            if(ai&&batch[0].dialogue&&typeof FerryHorde!=="undefined")FerryHorde.rejectCopies?.(request.texts,r.texts,request.context);
            await accept(batch,r.texts,providerName,"key");
          }
        }
        if(ai&&pendingJobs().length){
          reason||=aiName+" could not produce a usable translation for this passage.";
          for(const job of pendingJobs())job.aiIssue=reason;
          if(onlineOnly&&(!rescue||!session||/sign in|verif(?:y|ied)|blocked|permission|paused|cancelled/iu.test(reason)))throw Error(reason);
          // A chapter can retry gaps without losing the successful lines.
          // Give Cloud AI one smaller batch before falling back. Horde has
          // already retried missing keys, but a lost connection can recover.
          if(rescue&&options.retryBeforeOffline&&
            (!community&&/incomplete|could not produce/iu.test(reason)||
             community&&/connection/iu.test(reason)))throw Error(reason);
          progress("Using on-device translation",done,entries.length);
          // A contextual reply belongs to this scene only. Do not write
          // it as the default translation of this phrase in other chapters.
          const backups=pendingJobs().filter(job=>job.backup);
          if(backups.length)await accept(backups,backups.map(job=>job.backup),"Translation memory");
          const prepared=pendingJobs().filter(job=>localDrafts.has(job));
          if(prepared.length)await accept(prepared,prepared.map(job=>localDrafts.get(job)),"On-device translation","localKey");
        }
        if(cloud&&!options.fresh&&pendingJobs().length){
          const missing=pendingJobs(),values=await FerryData.read("phrases",missing.map(job=>job.localKey));check();
          // Legacy plain strings and other local engines have no reliable
          // provenance. Only explicitly marked compact drafts get the badge.
          const known=missing.filter((_,i)=>values[i]?.provider==="On-device translation");
          if(known.length)await accept(known,values.filter(v=>v?.provider==="On-device translation").map(v=>v.text),"On-device translation");
          await accept(missing,values,"Translation memory");
        }
        if(!pendingJobs().length)continue;
        const modelSource=from.startsWith("zh-")?"zh":from;
        const route=modelSource?packRoute(modelSource,to):null;
        const hasCompact=compact&&compactLanguages.has(modelSource)&&compactLanguages.has(to.split("-")[0]);
        if(hasCompact){
          const missing=pendingJobs();
          // ML Kit accepts 26 strings. Amortize model checks and bridge
          // round trips without exceeding the native request limit.
          for(let n=0;n<missing.length;n+=24){
            check();
            if(!readyPairs.has(pairId))progress("Preparing "+(FerryTargets[to]?.name||to)+" on this device",0,0);
            const batch=missing.slice(n,n+24),{texts,expand}=localBatch(batch);
            const r=await call("compact",{from,to,texts});check();
            if(valid(r.texts,texts.length)){
              readyPairs.add(pairId);
              const values=expand(r.texts);
              await accept(batch,checked?await checkLocal(batch,values,from,to,check,options.localMode==="adaptive"):values,"On-device translation","localKey");
            }else break;
          }
        }
        // Explicit online modes may use the small Android model after
        // validation fails. Never start a large portable pack download.
        if(rescue&&pendingJobs().length)throw Error(reason||"No translation model is available for this passage.");
        if(browser&&!fallbackOnly&&from&&pendingJobs().length&&window.Translator){
          progress("Preparing browser translation",done,entries.length);
          const translator=await prepareBrowser(from,to);check();
          if(translator){
            const missing=pendingJobs();
            for(let n=0;n<missing.length;n+=12){
              const batch=missing.slice(n,n+12),{texts,expand}=localBatch(batch),values=[];
              for(const text of texts){
                check();
                values.push(await translator.translate(text).catch(()=>null));
              }
              check();
              await accept(batch,expand(values),"Browser translation","localKey");
            }
          }
        }
        if(!browser&&!fallbackOnly&&from&&(!compact||hasCompact)&&(unavailable.get(pairId)||0)<Date.now()){
          const missing=pendingJobs();
          for(let n=0;n<missing.length;n+=24){
            check();const batch=missing.slice(n,n+24),{texts,expand}=localBatch(batch);
            const r=await call("translate",{from,to,texts});check();
            if(r.cancelled){reason="The language model download was paused.";break;}
            if(!valid(r.texts,texts.length)){unavailable.set(pairId,Date.now()+5*60000);break;}
            await accept(batch,expand(r.texts),ios?"Apple Translation":"Android translation","localKey");
          }
        }
        const rest=pendingJobs();
        if(!rest.length)continue;
        if(!route)throw Error(reason||"No translation model is available for this passage.");
        let result=rest.map(j=>j.localText);
        for(const [stage,pair] of route.entries()){
          check();const target=pair.endsWith("-en")?"en":to;
          // A cached pivot can contain the previous decoder's repetition
          // even though the final target phrase looks syntactically valid.
          const keys=result.map(text=>JSON.stringify(["pack27",quality,pair,target,text]));
          const saved=options.fresh?[]:await FerryData.read("phrases",keys);
          // Different originals can converge on the same English pivot.
          // Decode each unique sequence once and restore the original order.
          const unique=new Map();
          for(const [i,key] of keys.entries()){
            if(stage===route.length-1&&!usable(translatedText(saved[i],rest[i],to),rest[i],to))saved[i]=undefined;
            if(!saved[i]&&!unique.has(key))unique.set(key,i);
          }
          const indices=[...unique.values()];
          if(indices.length){
            if(!approved.has(pair)&&!await installed(pair)){
              if(!await confirm([pair]))throw Error("Language model download paused.");approved.add(pair);
            }check();
            const r=await run({op:"translate",pair,target,quality,texts:indices.map(i=>result[i])},progress,()=>{});
            if(!valid(r.texts,indices.length)||r.texts.some(t=>typeof t!=="string"||!t.trim()))throw Error("The language model returned an incomplete result.");
            indices.forEach((i,j)=>saved[i]=r.texts[j]);
            keys.forEach((key,i)=>{if(!saved[i])saved[i]=saved[unique.get(key)];});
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
      }finally{previewOpen=false;}
    }
    check();
    for(const [rec,refs] of links){
      const stalled=refs.find(j=>j.issue||!j.value);
      rec.translated=stalled?rec.text:renderDraft(rec,refs);
      if(stalled)rec.translationIssue=stalled.issue||"Translation was unavailable for this passage.";
      if(!stalled)rec.translationProvider=[...new Set(refs.map(job=>job.provider))].join(" · ");
      delete rec.translationModel;
      if(!stalled&&refs.some(job=>job.model))rec.translationModel=[...new Set(refs.map(job=>job.model).filter(Boolean))].join(" · ");
      const issue=refs.find(job=>job.aiIssue)?.aiIssue;
      if(issue)rec.aiIssue=issue;
    }
    // A name can be introduced on one page and called out on the next
    // within the same request. Compare only after validating both pages;
    // never store this chapter-specific spelling as a global phrase.
    if(vocabulary)for(const item of doc.items){
      for(const row of item.regions||[]){
        if(row.translationProvider==="Saved translation"||row.translationProvider==="Translation memory")continue;
        const value=vocabulary.recall(row,row.lang);
        if(!value||value===row.translated)continue;
        row.translated=value;row.translationProvider="Translation memory";row.chapterTerm=true;
        engines.add(row.translationProvider);
      }
      vocabulary.learn(item);
    }
    doc.aiIssue=options.cloudFallback||all.find(rec=>rec.aiIssue)?.aiIssue||"";
    doc.translatedTitle=title.translated||doc.title;
    if(title.translationProvider==="Saved translation")doc.privateTitle=true;else delete doc.privateTitle;
    doc.engine=engines.size?[...engines].join(" · "):all.some(r=>r.translationIssue)?"Original where translation is unavailable":"Page is already in "+(FerryTargets[to]?.name||to);
    return doc;
  }
  function preload(url,token,blockAds=true){if(ios){ios.postMessage({kind:"preload",url,token,blockAds});return true;}if(window.PanelHost?.preload){PanelHost.preload(url,token,blockAds);return true;}return browser?.preload(url,token,blockAds)||false;}
  function stopPreload(token){if(ios)ios.postMessage({kind:"stopPreload",token});else if(window.PanelHost?.stopPreload)PanelHost.stopPreload(token);else browser?.stopPreload(token);}
  window.FerryDevice={preload,stopPreload,apple:!!ios,
    get nativeOCR(){return typeof window.PanelHost?.vision==="function";},
    get identify(){return !!ios||typeof window.PanelHost?.identify==="function";},
    get compact(){return typeof window.PanelHost?.compact==="function";},
    call,deadline,open,translate,cancel,installed,usableDialogue,prepareBrowser,contextReady,
    retryDelay:engine=>engine==="ai"&&contextAIWait&&!contextAIWait.session?.aborted?
      Math.max(0,contextAIWait.until-Date.now()):0,
    resetDeepL:()=>deeplWait.clear(),remove:async pair=>{cancel();stopWorker();await deletePack(pair);}};
})();
