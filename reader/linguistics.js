/* Local script detection and image-region recognition. No document leaves the device. */
(() => {
  "use strict";
  const recognitionVersion=63;
  const aliases = {jp:"ja", kr:"ko", cn:"zh", eng:"en", rus:"ru"};
  const ocrCodes = {en:"eng", ru:"rus", ja:"jpn", ko:"kor", zh:"chi_sim", fr:"fra", de:"deu", ro:"ron", es:"spa", it:"ita", uk:"ukr", pt:"por", pl:"pol", tr:"tur", ar:"ara", vi:"vie", th:"tha", id:"ind", hi:"hin"};
  const lex = {en:"the a is are was were in on and to for of this with you your not we it what hello world they she he I am how thanks thank yes no where when chapter book morning here boat ferry last leave read today home",fr:"le la les des une est pour avec vous dans mais que et sur ne pas du bonjour monde merci salut chapitre",es:"el la los las con para una que por del pero está como de y en hola mundo gracias capítulo me mi mí no soy quién puedo vuelto vuelvo loca cuerpo obedece ella él tú nosotros cómo eso más al bien se lo te quiero ven ve voy tío tía",de:"der die das des ein eine ist und für im auf mit von den nicht hallo welt danke kapitel",it:"il lo gli un una che per con non nella delle sono di ma ciao mondo grazie capitolo",ro:"și şi este sunt pentru din cu la un unei care pe în ce sau fără bună lume mersi capitolul",pt:"os uma que para com não dos das você por na no um"};
  function base(hint) {
    const k = String(hint || "").toLowerCase().split(/[-_]/)[0];
    return aliases[k] || (/^[a-z]{2,3}$/.test(k) && k !== "und" ? k : "");
  }
  const vocabulary=Object.entries(lex).map(([code,words])=>[code,new Set(words.toLowerCase().split(" "))]);
  const englishWords=vocabulary.find(([code])=>code==="en")[1];
  function artworkHint(value){
    try{
      const url=new URL(value),host=url.hostname.toLowerCase();
      if(host==="imgs.xkcd.com"&&url.pathname.startsWith("/comics/"))return "en";
      if(host==="www.peppercarrot.com"||host==="peppercarrot.com"){
        // A requested locale can fall back to another edition. The image
        // filename identifies the lettering actually shipped by the site.
        const edition=url.pathname.match(/^\/0_sources\/ep\d+_[^/]+\/(?:low|hi|high)-res\/([a-z]{2,3}(?:[-_][a-z]{2,4})?)_Pepper-and-Carrot_by-David-Revoy_E\d+P\d+\.jpe?g$/i);
        if(edition)return base(edition[1]);
      }
      if(["comic.naver.com","m.comic.naver.com","image-comic.pstatic.net","webtoon.kakao.com","page.kakao.com","www.kakao.com"].includes(host))return "ko";
      if(["shonenjumpplus.com","tonarinoyj.jp","comic-days.com","kuragebunch.com","comic-gardo.com","www.sunday-webry.com","comic-zenon.com","magcomi.com"].includes(host))return "ja";
      if(host.endsWith(".webtoons.com")&&url.pathname.startsWith("/ko/"))return "ko";
    }catch{}
    return "";
  }
  const hangul=/[\p{Script=Hangul}]/u;
  const latinHints=new Set("af ca cs cy da de en eo es et fi fr ga gl hr hu id is it lt lv ms mt nl no pl pt ro sk sl sq sv sw tl tr vi".split(" "));
  const koreanEnding=/[다요까죠네야어지마군렴든니아냐게][~…!.?！？。]*$/u;
  function scriptCount(text,pattern){
    return Array.from(text).filter(char=>pattern.test(char)).length;
  }
  function usefulHangul(row,strict){
    const total=scriptCount(row.text,/\p{L}/u),n=scriptCount(row.text,hangul);
    return n>=(strict?3:2)&&n/Math.max(1,total)>=.67&&row.confidence>=(strict?.64:.54);
  }
  function mergeScripts(primary,korean){
    const good=korean.filter(row=>{
      const count=scriptCount(row.text,hangul);
      return row.lang==="ko"&&usefulHangul(row,false)&&
        (count>=4&&row.confidence>=.66||count>=2&&koreanEnding.test(row.text)&&row.confidence>=.78)&&
        !primary.some(prior=>prior.lang==="ko"&&!prior.incomplete&&FerryDialogue.coverage(prior.box,row.box)>.6&&
          (row.incomplete||(prior.ink?.length||1)>(row.ink?.length||1)));
    });
    const count=good.reduce((n,r)=>n+scriptCount(r.text,hangul),0);
    if(!good.length||count<5&&good.length===1&&good[0].confidence<.90)return primary;
    const retained=primary.filter(p=>!good.some(r=>FerryDialogue.coverage(p.box,r.box)>.26));
    return [...retained,...good].sort((a,b)=>a.box[1]-b.box[1]||a.box[0]-b.box[0]);
  }
  function checkLineCoverage(regions,spots=[],uncertain=[]){
    const boxes=regions.flatMap(r=>r.ink);
    for(const region of regions){
      // The line may be entirely present while the edge of a name tag is
      // cut off. Line coverage alone cannot validate a missing syllable.
      if((region.nameBadge||region.uncertainScript)&&region.incomplete)continue;
      delete region.incomplete;
      const connected=spots.filter(lines=>lines.some(line=>region.ink.some(box=>FerryDialogue.coverage(line,box)>.55)));
      if(connected.some(lines=>FerryPanels.missingLines(lines,region.ink).length)||
          uncertain.some(line=>region.ink.some(box=>FerryDialogue.coverage(line,box)>.55)&&
            FerryPanels.missingLines([line],region.ink).length)){
        region.incomplete=true;
      }
    }
    return FerryPanels.missingLines(uncertain,boxes).length>0||regions.some(r=>r.incomplete)||
      spots.some(lines=>lines.length>1&&FerryPanels.missingLines(lines,boxes).length>0);
  }

  // A strong English reading with every detected line accounted for does
  // not need a second Korean worker. Leave mixed or uncertain panels and
  // explicit raw editions eligible for the normal cross-script probe.
  function completeEnglish(regions,evidence){
    if(regions.review||!regions.length||regions.some(r=>r.incomplete||r.lang!=="en"||r.confidence<.8))return false;
    const words=regions.map(r=>r.text.toLowerCase()).join(" ").match(/[a-z]+/g)||[];
    if(words.length<4||new Set(words.filter(w=>englishWords.has(w))).size<2)return false;
    return !FerryPanels.missingLines(evidence.flat(),regions.flatMap(r=>r.ink)).length;
  }

  // ML Kit's Han recognizer can give a complete short impact a low score.
  // Compare the full tile and the cropped retry in source coordinates. A
  // match on a different bubble, or on just part of this line, is not a vote.
  function corroborateCjk(row,prior,box,spot){
    if(!prior||FerryDialogue.coverage(row.sourceBox,box)<.68)return;
    const [,,w,h]=row.sourceBox,ratio=w*h/(box[2]*box[3]);
    if(ratio<.5||ratio>2)return;
    const compact=text=>text.normalize("NFKC").replace(/\s/gu,"");
    const a=compact(prior.text),b=compact(row.text);
    if(a.length!==b.length||!/^([\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}ー]+)[!?。…]*$/u.test(b))return;
    if(a===b){
      const count=scriptCount(b,/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u);
      const weak=Math.min(prior.confidence,row.confidence),strong=Math.max(prior.confidence,row.confidence);
      if(count===1&&spot?.clearMargin&&spot.rows===1&&!spot.soft&&/[!?]$/u.test(b)&&
        w>=h*.85&&w<=h*2.7&&weak>=.39&&strong>=.46&&FerryDialogue.sensible(b,.95,true)){
        // Full page and magnified native crop must agree on both the
        // character and the question/exclamation mark on the same ink.
        if(weak>=.52&&strong>=.64)row.confidence=prior.confidence=Math.max(strong,.95);
        // Two weak votes only qualify for the independent source-ink
        // verification below. Neither vote is itself evidence of certainty.
        else row.replyAgreement=prior.replyAgreement=true;
      }else if(count>=2&&count<=5&&weak>=.17&&strong>=.31&&w>=count*h*.58&&w<=count*h*1.6&&
        typeof FerryEffects!=="undefined"&&FerryEffects.isSound?.(b)){
        row.confidence=prior.confidence=Math.max(strong,.86);
      }else if(count>=2&&weak>=.45&&strong>=.55){
        row.confidence=prior.confidence=Math.max(strong,.74);
      }
    }else if(b.length>=5&&row.confidence>=.6&&prior.confidence<.7&&row.confidence-prior.confidence>=.02&&
      Array.from(b).filter((ch,i)=>ch!==a[i]).length===1){
      // The stronger reading restores one character in an otherwise
      // matching line. Keep the actual score for review, not a consensus.
      prior.text=row.text;
      prior.confidence=row.confidence;
    }
  }

  // On tinted art, hatch marks often form a row of isolated diagonal
  // strokes. A real line of Hangul also has horizontal strokes. Keep
  // scanning the crop either way, but only flag plausible missed speech.
  function hasCrossbars(pixels,width,[x,y,w,h]){
    const minimum=Math.max(3,Math.round(h*.33));
    for(let row=y;row<y+h;row++){
      let run=0;
      for(let col=x;col<x+w;col++){
        const i=(row*width+col)*4;
        const luminance=(77*pixels[i]+150*pixels[i+1]+29*pixels[i+2])>>8;
        run=luminance<132?run+1:0;
        if(run>=minimum)return true;
      }
    }
    return false;
  }
  // A detached acute above E may lie entirely outside the OCR bounds.
  // Keep the article "El" unless a separate, right-leaning accent is
  // visible over the first letter. Include the mark in the erase mask.
  function recoverAcute(pixels,width,spot,reading){
    if(!spot?.clearMargin||spot.inverted||spot.soft||spot.rows!==1||reading.confidence<.8||
      !/^El$/iu.test(reading.text.trim()))return;
    const [[x,y,w,h]]=spot.lines;
    if(h<8||h>26||w<h*.75||w>h*1.6||y<5)return;
    const top=Math.max(spot.rect[1],y-Math.ceil(h*.46));
    const centers=[];
    let first=y;
    for(let row=top;row<y;row++){
      let count=0,sum=0;
      for(let col=x;col<x+Math.ceil(w*.68);col++){
        if(pixels[(row*width+col)*4+1]<156){count++;sum+=col;}
      }
      if(!count){if(centers.length&&row<y-2)return;continue;}
      if(row===y-1||count>Math.ceil(h*.38))return;
      first=Math.min(row,first);
      centers.push(sum/count);
    }
    if(centers.length<2||centers.length>h*.32||centers[0]-centers.at(-1)<.75||
       centers.some((v,i)=>i&&v>centers[i-1]+.25))return;
    reading.text=reading.text.replace(/[Ee]/u,c=>c==="E"?"É":"é");
    reading.box[1]=Math.min(reading.box[1],first);
  }
  // At thumbnail sizes a terminal exclamation mark can be read as l or I.
  // Require a narrow vertical stroke with a lighter neck and a separate
  // dark dot underneath. Never turn an ordinary word ending in l into a cry.
  function tinyPunctuation(pixels,width,spot,text,confidence,language){
    if(!spot?.clearMargin||spot.inverted||spot.rows!==1)return text;
    const label=text.trim(),stem=label.slice(0,-1);
    // The opening Spanish exclamation corroborates a tiny closing mark.
    // Still require its measured stem, neck and dot; keep the OCR score.
    const paired=language==="es"&&/^¡[A-Z]{2,6}[Il]$/u.test(label);
    if(confidence<(paired?.7:.82))return text;
    const [[x,y,w,h]]=spot.lines;
    if(h<6||h>15)return text;
    // Spanish sí and si have different meanings. Only restore an accent
    // if the detached mark above the i visibly slopes up to the right.
    if(language==="es"&&/^si$/iu.test(label)&&w<h*1.5){
      const points=[];
      for(let j=Math.max(0,y-Math.ceil(h*.25));j<y+h*.45;j++){
        let weight=0,sum=0;
        for(let k=x+w-Math.ceil(h*.25);k<Math.min(width,x+w+Math.ceil(h*.22));k++){
          const ink=Math.max(0,186-pixels[(j*width+k)*4+1]);
          weight+=ink;sum+=k*ink;
        }
        if(weight>60)points.push(sum/weight);
        else if(points.length){
          if(points.length>=2&&points[0]-points.at(-1)>.55)return label[0]+(label[1]==="i"?"í":"Í");
          break;
        }
      }
    }
    if(!/^¡?\p{Script=Latin}{2,8}[Il]$/u.test(label)||
       !(/^¡/u.test(stem)||typeof FerryEffects!=="undefined"&&FerryEffects.isSound?.(stem)||
         !FerryDialogue.sensible(label,confidence,true)&&FerryDialogue.sensible(stem+"!",confidence,true)))return text;
    const [l,t,a,b]=spot.rect;
    let best=[];
    for(let col=l+a-1;col>=x+w-h*.45;col--){
      const ink=[];
      for(let row=t;row<t+b;row++)ink.push(255-pixels[(row*width+col)*4+1]);
      const top=ink.findIndex(n=>n>135);
      if(top<0)continue;
      let end=ink.length-1;
      while(end>top&&ink[end]<=135)end--;
      if(end-top+1<h*.66||end-top+1>h*1.16)return text;
      best=ink.slice(top,end+1);
      break;
    }
    if(best.length>=6){
      const body=best.slice(0,Math.floor(best.length*.53));
      const neck=Math.min(...best.slice(Math.floor(best.length*.53),-1));
      if(Math.max(...body)-Math.min(...body)<24&&Math.min(...body,best.at(-1))-neck>=20)return stem+"!";
    }
    return text;
  }
  function detect(text, hint) {
    const t=String(text || ""), h=base(hint);
    const ko=scriptCount(t,hangul),ja=scriptCount(t,/[\u3040-\u30ff\uff66-\uff9d]/u);
    if(ko&&ko>=ja)return "ko";
    if(ja)return "ja";
    if (/[\u3400-\u9fff]/u.test(t)) return h === "ja" || h === "ko" ? h : "zh";
    if (/[іїєґ]/iu.test(t)) return "uk";
    if (/[а-яё]/iu.test(t)) return h && ["uk","bg","be","sr","mk"].includes(h) ? h : "ru";
    if (/[\u0600-\u06ff]/u.test(t)) return ["fa","ur","ps"].includes(h)?h:"ar";
    if (/[\u0590-\u05ff]/u.test(t)) return "he";
    if (/[\u0900-\u097f]/u.test(t)) return "hi";
    if (/[\u0e00-\u0e7f]/u.test(t)) return "th";
    if (/\p{Script=Javanese}/u.test(t)) return "jv";
    if (/[¿ñ¡]/iu.test(t)||(!h||h==="en")&&/^\s*(?:gracias|por favor)[.!…]*\s*$/iu.test(t)) return "es";
    const words=(t.toLowerCase().match(/[a-zà-žșț]+/g) || []);
    if (!words.length) return h || "und";
    const scores=vocabulary.map(([code,list])=>[code,words.reduce((n,q)=>n+Number(list.has(q)),0)]).sort((a,b)=>b[1]-a[1]);
    if (scores[0][1]>0 && scores[0][1]>scores[1][1] && (scores[0][1]>1 || !h)) return scores[0][0];
    if (/[ășțţş]/iu.test(t)) return "ro";
    if (/[ãõ]/iu.test(t)) return "pt";
    if (latinHints.has(h))return h;
    return scores[0][1]>scores[1][1]?scores[0][0]:"und";
  }
  const db=new Promise((resolve,reject)=>{
    const r=indexedDB.open("FerryLanguageData",1);
    r.onupgradeneeded=()=>r.result.createObjectStore("packs");
    r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);
  });
  db.catch(()=>{});
  async function data(key, value) {
    const d=await db;
    return new Promise((resolve,reject)=>{
      const tx=d.transaction("packs",value===undefined?"readonly":"readwrite");
      const s=tx.objectStore("packs"),r=value===undefined?s.get(key):s.put(value,key);
      tx.oncomplete=()=>resolve(r.result);tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error);
    });
  }
  async function timed(task,ms,message) {
    let cancel;
    const timeout=new Promise((_,no)=>{
      const expire=()=>no(Error(message));
      if(typeof FerryDevice!=="undefined"&&FerryDevice.deadline)cancel=FerryDevice.deadline(expire,ms);
      else{
        const t=setTimeout(expire,ms);
        cancel=()=>clearTimeout(t);
      }
    });
    try{return await Promise.race([task,timeout]);}
    finally{cancel?.();}
  }
  async function pack(code,detailed=false) {
    const local=["eng","spa","kor"].includes(code)&&!detailed,storage=detailed?"best:"+code:code;
    if (!local) {const hit=await data(storage).catch(()=>null); if(hit)return hit;}
    const url=local?"vendor/"+code+".traineddata":"https://cdn.jsdelivr.net/gh/tesseract-ocr/"+(detailed?"tessdata_best":"tessdata_fast")+"@4.1.0/"+code+".traineddata";
    const controller=new AbortController();const timer=setTimeout(()=>controller.abort(),40000);let bytes;
    try{const r=await fetch(url,{signal:controller.signal});if(!r.ok)throw Error("Could not download the "+code+" recognition pack.");bytes=new Uint8Array(await r.arrayBuffer());}
    finally{clearTimeout(timer);}
    if (bytes.length<50000 || bytes.length>32000000)throw Error("Incomplete recognition pack.");
    if (!local) await data(storage,bytes).catch(()=>{});
    return bytes;
  }
  async function bitmap(url){
    const img=new Image(); img.src=url;
    await new Promise((ok,fail)=>{if(img.complete&&img.naturalWidth)return ok();img.onload=ok;img.onerror=()=>fail(Error("Image could not be opened."));});
    return img;
  }
  function promotionEdge(img,start){
    if(!start)return 0;
    const W=img.naturalWidth,H=img.naturalHeight,scale=Math.min(1,160/W),width=Math.round(W*scale);
    const limit=Math.round(Math.min(H*.47,start*H+W*.48)),height=Math.round(limit*scale);
    const canvas=document.createElement("canvas");canvas.width=width;canvas.height=height;
    const ctx=canvas.getContext("2d",{willReadFrequently:true});ctx.drawImage(img,0,0,W,limit,0,0,width,height);
    const data=ctx.getImageData(0,0,width,height).data;
    const luminance=(x,y)=>{const i=(y*width+x)*4;return (77*data[i]+150*data[i+1]+29*data[i+2])/256;};
    let boundary=0,strength=0;
    const stacked=start*H>W*.75;
    for(let y=Math.max(2,Math.round(start*H*scale)+1);y<height-12;y++){
      let dark=0,delta=0,count=0,edge=0;
      for(let x=5;x<width-5;x+=2){
        const above=(luminance(x,y-2)+luminance(x,y-1))/2,below=(luminance(x,y)+luminance(x,y+1))/2;
        if(above>=170&&below<=100&&above-below>=85){dark++;delta+=above-below;}
        if(stacked&&below<70&&above-below>=18)edge++;
        count++;
      }
      // The second banner may be dark blue above a nearly black panel.
      // Only accept a nearby, full-width transition with a dark margin.
      if(stacked&&edge>count*.55&&y<start*H*scale+width*.13){
        let clear=0;
        for(let x=5;x<width-5;x+=2)if(luminance(x,y+4)<74&&luminance(x,y+9)<74)clear++;
        if(clear>count*.89){boundary=y+1;break;}
      }
      if(dark/count>=.78&&delta>strength){boundary=y;strength=delta;}
    }
    canvas.width=canvas.height=1;
    return boundary?Math.min(.47,Math.round(boundary/scale)/H):0;
  }
  function media(url,page) {
    if(typeof FerryWeb!=="undefined"&&FerryWeb.web)return FerryWeb.media(url,page);
    return "media?url="+encodeURIComponent(url)+"&page="+encodeURIComponent(page);
  }
  function hash(s){let n=2166136261;for(let i=0;i<s.length;i++)n=Math.imul(n^s.charCodeAt(i),16777619);return(n>>>0).toString(36);}
  // A long handwritten line can have a few misread glyphs. Allow a small
  // edit distance only with a unique match in both directions. Never
  // borrow another line's coordinates to complete a short reply.
  function closeReading(a,b){
    const length=Math.min(a.length,b.length),limit=Math.min(7,Math.floor(length*.16));
    if(length<12||length>160||Math.abs(a.length-b.length)>limit||
      !/^[a-z0-9]+$/.test(a)||!/^[a-z0-9]+$/.test(b))return false;
    if(a.replace(/\D/g,"")!==b.replace(/\D/g,"")){
      // In handwritten capitals OCR sometimes reads IS as 15 or 18.
      // Require the original letters at precisely the same positions.
      if(/\d/.test(a)||length<20||a.length!==b.length)return false;
      for(const match of b.matchAll(/\d+/g)){
        if(!/^1[58]$/.test(match[0])||a.slice(match.index,match.index+2)!=="is")return false;
      }
    }
    const cost=Uint16Array.from({length:b.length+1},(_,i)=>i);
    for(let i=1;i<=a.length;i++){
      let previous=cost[0],min=i;cost[0]=i;
      for(let j=1;j<=b.length;j++){
        const old=cost[j];
        cost[j]=Math.min(previous+Number(a[i-1]!==b[j-1]),old+1,cost[j-1]+1);
        previous=old;min=Math.min(min,cost[j]);
      }
      if(min>limit)return false;
    }
    return cost[b.length]<=limit;
  }
  // Match a publisher's page transcript *after* pixel recognition and cache
  // lookup. A transcript provides the words and their order, never a mask.
  function reconcileTranscript(rows,transcript,lang){
    if(!Array.isArray(transcript)||!transcript.length)return rows;
    const fold=s=>String(s||"").normalize("NFKC").toLowerCase().replace(/\p{Script=Latin}/gu,
      c=>c.normalize("NFD").replace(/\p{M}/gu,"")).replace(/[^\p{L}\p{N}]+/gu,"");
    const lines=transcript.slice(0,100).filter(r=>typeof r?.text==="string"&&r.text.length<=680&&fold(r.text));
    if(!lines.length)return rows;
    const raw=rows.map(r=>fold(r.text)),source=lines.map(r=>fold(r.text));
    const used=new Set(),merged=[];
    const nearby=source.map(()=>[]),votes=new Uint16Array(raw.length);
    if(lang==="en"&&raw.length<=80){
      for(let i=0;i<source.length;i++){
        if(lines[i].sound||raw.includes(source[i]))continue;
        for(let j=0;j<raw.length;j++){
          if(!rows[j].box||rows[j].effect||rows[j].edited||source.includes(raw[j]))continue;
          if(closeReading(source[i],raw[j])){nearby[i].push(j);votes[j]++;}
        }
      }
    }
    for(let i=0;i<lines.length;i++){
      const {text,sound}=lines[i];
      const sourceLang=["ja","ko","zh"].includes(lang)&&/^[\p{Script=Latin}\s\p{P}\p{N}]+$/u.test(text)&&
        /\p{Script=Latin}{2}/u.test(text)?"en":lang;
      let n=1,match=raw.findIndex((value,j)=>!used.has(j)&&value===source[i]);
      // Hand lettering can turn an opening inverted exclamation into a
      // lowercase i. Require the complete, unique exclamation on the page
      // and a capital at the start of the actual word.
      if(match<0&&lang==="es"&&/^¡\p{Lu}.*!$/u.test(text)&&source[i].length>=4){
        const choices=rows.flatMap((r,j)=>!used.has(j)&&!r.edited&&!r.manual&&r.box&&
          /^i\p{Lu}.*!$/u.test(r.text)&&raw[j]==="i"+source[i]&&!source.includes(raw[j])?[j]:[]);
        if(choices.length===1)match=choices[0];
      }
      // One balloon can contain several author lines.
      if(match<0)for(let length=2;length<=4&&i+length<=lines.length;length++){
        if(lines[i+length-1].sound!==sound)break;
        const joined=source.slice(i,i+length).join("");
        const index=raw.findIndex((value,j)=>!used.has(j)&&value===joined);
        if(index!==-1){match=index;n=length;break;}
      }
      if(match!==-1){
        const local=rows[match];used.add(match);
        merged.push({...local,publisherLine:i,text:lines.slice(i,i+n).map(r=>r.text).join(" "),
          lang:sourceLang,incomplete:false,...(sound&&!local.effect?{effect:"sound"}:{})});
        i+=n-1;
        continue;
      }
      // Conversely OCR sometimes split a line at an unusually wide space.
      const fragments=raw.findIndex((value,j)=>value&&raw[j+1]&&!used.has(j)&&!used.has(j+1)&&value+raw[j+1]===source[i]);
      if(fragments>=0){
        // The entire folded sequence matches. Recover diacritics in the
        // original positions without moving punctuation, words or boxes
        // across the break. Reject ambiguous ligature and case expansion.
        const pair=rows.slice(fragments,fragments+2);
        const letters=s=>s.normalize("NFC").match(/\p{Script=Latin}/gu)||[];
        const reference=letters(text),seen=pair.flatMap(r=>letters(r.text));
        const aligned=!sound&&reference.length===seen.length&&
          seen.every((c,k)=>fold(c)===fold(reference[k])&&fold(c).length===1)&&
          pair.every(r=>!r.edited&&!r.manual&&!r.effect);
        let next=0;
        for(const [offset,row] of pair.entries()){
          used.add(fragments+offset);
          if(!aligned){merged.push(row);continue;}
          const restored=row.text.normalize("NFC").replace(/\p{Script=Latin}/gu,c=>{
            const letter=reference[next++];
            const replacement=c===c.toUpperCase()?letter.toUpperCase():letter.toLowerCase();
            return replacement.length===1?replacement:c;
          });
          merged.push(restored===row.text?row:{...row,text:restored});
        }
        continue;
      }
      const [candidate]=nearby[i];
      if(nearby[i].length===1&&votes[candidate]===1&&!used.has(candidate)){
        used.add(candidate);
        merged.push({...rows[candidate],text,lang:sourceLang,publisherLine:i});
        continue;
      }
      merged.push({text,lang:sourceLang,publisherLine:i,unplaced:true,confidence:1,...(sound?{effect:"sound"}:{})});
    }
    return merged.concat(rows.filter((_,i)=>!used.has(i)));
  }
  // The fallback cache in a storage-constrained WebView holds references.
  // A later correction or edge join must not alter another copy of a page.
  const copyRegions=rows=>typeof structuredClone==="function"?structuredClone(rows):JSON.parse(JSON.stringify(rows));
  function describe(snapshot,options={}){
    const url=snapshot.url,title=snapshot.title||new URL(url).hostname,items=[],warnings=[...(snapshot.warnings||[])],counts={};
    const web=typeof FerryWeb!=="undefined"&&FerryWeb.web;
    const imported=snapshot.items||[];
    // The publisher embeds the comic alongside its full transcript, comments
    // and site icons. Only the numbered page images belong to the story.
    const xkcd=/^https:\/\/(?:www\.)?xkcd\.com\/\d+\/?(?:[?#]|$)/i.test(url);
    const pages=xkcd?imported.filter(it=>it.type==="image"&&/^https:\/\/imgs\.xkcd\.com\/comics\/[^/?#]/i.test(it.src)):
      /^https:\/\/(?:www\.)?peppercarrot\.com\/[a-z-]+\/webcomic\/ep\d+_/i.test(url)?
        imported.filter(it=>it.type==="image"&&/_E\d+P\d+\.jpe?g(?:\?|$)/i.test(it.src)):[];
    const comic=snapshot.local||xkcd||pages.length>0||snapshot.comic===true||!!snapshot.catalog||/\/(chapter|chapters|episode|episodes|viewer|volumes)(?:[-_/]|$)/i.test(new URL(url).pathname)||
      imported.filter(i=>i.type==="image"&&!i.secondary&&Number(i.height)>460).length>=5||
      imported.filter(i=>i.type==="image"&&i.layout&&!i.secondary).length>=4;
    const artHint=base(snapshot.catalog?.language)||artworkHint(url);
    const story=options.scope==="story"||options.scope==="auto"&&comic;
    const raw=story&&(xkcd||pages.length)?pages:imported.filter(i=>!story||!i.secondary);
    const hint=story&&pages.length&&artworkHint(pages[0].src)||base(snapshot.lang)||detect(raw.filter(i=>i.type==="text").slice(0,15).map(i=>i.text).join(" "),"");
    for(const it of raw){
      if(it.type==="text"&&it.text?.trim()){
        const l=detect(it.text,it.lang||hint);if(l!=="und")counts[l]=(counts[l]||0)+Math.min(80,it.text.length);
        items.push({type:"text",text:it.text,lang:l,level:it.level||0,ref:it.ref});continue;
      }
      if(it.type!=="image")continue;
      if(snapshot.local&&FerryImports.validKey(it.localImage)){
        items.push({type:"image",src:"",originalURL:it.localImage,localImage:it.localImage,promotion:!!it.promotion,hint:artHint,alt:it.alt||"",width:0,height:0,regions:[],ocr:"pending"});
        continue;
      }
      const src=web||/^https:\/\//i.test(it.src||"")?media(it.src,url):"";
      if(!src){if(!warnings.includes("Some embedded images could not be imported."))warnings.push("Some embedded images could not be imported.");continue;}
      items.push({type:"image",src,originalURL:it.src,promotion:!!it.promotion,hint:artworkHint(it.src)||artHint||base(it.artLang),siteHint:base(it.lang)||hint,ref:it.ref,layout:it.layout,alt:it.alt||"",width:Number(it.width)||0,height:Number(it.height)||0,regions:[],ocr:"pending"});
      if(story&&pages.length&&Array.isArray(it.transcript)&&it.transcript.length)
        items.at(-1).transcript=it.transcript;
    }
    if(!items.length)throw Error("No readable text or images appeared on this page.");
    const languages=Object.keys(counts).sort((a,b)=>counts[b]-counts[a]);
    const lang=languages[0]||base(options.artLanguage)||hint||"und";
    const next=web?FerryWeb.address(snapshot.next):/^https:\/\//i.test(snapshot.next||"")?snapshot.next:"";
    const publisherTitle=typeof snapshot.publisherTitle==="string"?snapshot.publisherTitle.slice(0,200):"";
    return {url,title,publisherTitle,lang,recognition:recognitionVersion,layoutVersion:snapshot.layoutVersion||0,comic,story,catalog:snapshot.catalog||null,local:!!snapshot.local,languages:languages.length?languages:lang==="und"?[]:[lang],artLanguages:[],items,warnings,next,id:hash(url+JSON.stringify(raw)+JSON.stringify([options.scope,options.artLanguage,options.ocrDetail])),hint};
  }
  let parked=null,parkTimer;
  async function analyze(snapshot,progress,active,device,options={},hooks={}){
    const page=hooks.page||describe(snapshot,options),counts={},artCounts={},panelVotes={};
    const forced=base(options.artLanguage),hint=page.hint||page.lang;
    const alternative=page.comic||page.items.filter(it=>it.type==="image").length===1;
    const possibleRaw=/\braw\b|원본|원어/u.test(page.title.toLowerCase()+" "+new URL(page.url).pathname.toLowerCase());
    let missed=0,firstScript="";
    const reliable=r=>!r.incomplete&&r.text?.trim()&&r.confidence>=.68&&((r.text.match(/[\p{L}\p{N}]/gu)||[]).length>=4||(/[\u3040-\u30ff\uac00-\ud7af\u3400-\u9fff]/u.test(r.text)&&r.text.trim().length>=2));
    const add=(c,n)=>{if(c&&c!=="und")counts[c]=(counts[c]||0)+n;};
    const note=s=>{if(!page.warnings.includes(s))page.warnings.push(s);};
    const indices=[];let panels=0;
    function vote(regions){const voted=new Set();for(const r of regions){if(!reliable(r)||!r.lang||r.lang==="und")continue;
      const weight=Math.min(90,r.text.length);add(r.lang,weight);artCounts[r.lang]=(artCounts[r.lang]||0)+weight;voted.add(r.lang);}
      // Two complete native-script lines on the first readable page are
      // stronger evidence than the language of a site's navigation. Avoid
      // loading English, Korean and Japanese again on the next Chinese page.
      if(voted.size===1&&!Object.keys(panelVotes).length&&!possibleRaw){
        const [lang]=voted;
        if((lang==="ja"||lang==="zh")&&artCounts[lang]>=10&&
           regions.filter(r=>r.lang===lang&&r.confidence>=.85&&reliable(r)).length>=2)firstScript=lang;
      }
      for(const c of voted)panelVotes[c]=(panelVotes[c]||0)+1;
    }
    function languages(){page.artLanguages=Object.keys(artCounts).sort((a,b)=>artCounts[b]-artCounts[a]);page.languages=Object.keys(counts).sort((a,b)=>counts[b]-counts[a]);if(!page.languages.length&&hint&&hint!=="und")page.languages.push(hint);page.lang=page.languages[0]||forced||hint||"und";}
    page.items.forEach((it,i)=>{
      if(it.type==="text"){add(it.lang,Math.min(80,it.text.length));return;}
      panels++;
      if(it.promotion){it.ocr="ready";return;}
      if(it.ocr==="pending")indices.push(i);
      else if(it.ocr==="ready")vote(it.regions);
    });
    const pending=new Set(indices),fetches=new Map(),abort=new AbortController();
    let probes=0,done=panels-indices.length,worker=null,workerKey="",blobs=new Map(),failedCodes=new Set(),failedDetail=new Set(),stopped=false;
    if(parked){clearTimeout(parkTimer);({worker,workerKey,blobs}=parked);parked=null;}
    function check(){if(stopped||!active())throw Error("Paused.");}
    const paddle=typeof FerryPaddle!=="undefined"?FerryPaddle.scanner():null;
    if(hooks.onCancel)hooks.onCancel(()=>{stopped=true;abort.abort();paddle?.close();if(worker){worker.terminate();worker=null;}});
    function pick(){
      const priority=hooks.priority?.();
      if(Number.isInteger(priority)){
        // A balloon entering the first visible strip belongs to its upper
        // neighbor. Scan that edge first, before committing either half.
        if(page.comic&&pending.has(priority-1)&&pending.has(priority))return priority-1;
        for(const n of pending)if(n>=priority)return n;
      }
      return pending.values().next().value;
    }
    // The page language on a comic host is often the navigation language.
    // Use bilingual recognition until the artwork establishes its own language.
    const bilingual=lang=>page.comic&&!forced&&(!lang||lang==="en"||lang==="und");
    const appleVision=p=>device.apple&&!p.localImage&&!hooks.localBlob?.(p)&&
      !(page.comic&&["ja","zh"].includes(forced||p.hint||p.siteHint||hint))&&
      !bilingual(p.hint||p.siteHint||hint)&&!["ko","es","en"].includes(forced||p.hint||p.siteHint||hint)&&options.ocrDetail!=="detailed";
    function fetchPanel(i){if(i==null||fetches.has(i))return;
      const p=page.items[i];if(appleVision(p))return;
      const promise=(async()=>{
        const retained=hooks.localBlob?.(p,i);if(retained)return retained;
        if(p.localImage){const b=await FerryImports.blob(p.localImage);if(!b)throw Error("Image unavailable.");return b;}
        if(typeof FerryWeb!=="undefined"&&FerryWeb.web)return FerryWeb.imageBlob(p.src,abort.signal);
        const response=await fetch(p.src,{signal:abort.signal});if(!response.ok)throw Error("Image unavailable.");return response.blob();})();
      // Overlap the next image digest with recognition of this panel.
      // imageDigest shares the same promise with seam checks and cache lookup.
      promise.then(blob=>{if(!stopped&&active()&&blob)return imageDigest(blob);}).catch(()=>{});
      fetches.set(i,promise);
    }

    async function workerFor(language,vertical,detailed){
      const chosen=base(language);
      const latin=["en","es","ro","fr","pt","it","de","pl","id","tr","vi"].includes(chosen)||!chosen;
      const codes=language==="zh-Hant"?["chi_tra"]:latin?(chosen==="es"?["spa","eng"]:["eng","spa"]):[ocrCodes[chosen]||"eng"];
      if(vertical&&chosen==="ja")codes.unshift("jpn_vert");
      const key=[...new Set(codes)].join("+")+(detailed&&!latin?":best":"");
      if(key===workerKey&&worker)return worker;
      if(worker){await worker.terminate();worker=null;}
      const models=(await Promise.all([...new Set(codes)].map(async code=>{
        check();if(failedCodes.has(code))return null;
        try{
          const high=detailed&&!latin&&!failedDetail.has(code);
          const slot=(high?"best:":"")+code;
          if(!blobs.has(slot)){
            try{blobs.set(slot,await pack(code,high));}
            catch(e){if(!high)throw e;failedDetail.add(code);blobs.set(slot,await pack(code));}
          }
          return {code,data:blobs.get(slot)};
        }catch{
          failedCodes.add(code);note("The automatic recognition model for "+(chosen||"this image")+" could not be prepared.");
          return null;
        }
      }))).filter(Boolean);
      if(!models.length)throw Error("The recognition model is unavailable. Try again when connected.");
      check();
      const absolute=p=>new URL("vendor/"+p,document.baseURI).href;
      let abandoned=false,rejectWorker;
      const failed=new Promise((_,reject)=>rejectWorker=reject);
      const starting=Tesseract.createWorker(models,1,{workerPath:absolute("worker.min.js"),corePath:absolute("tesseract-core-lstm.js"),workerBlobURL:false,cacheMethod:"none",gzip:false,errorHandler:e=>rejectWorker(Error(String(e).slice(0,160)))}).then(w=>{if(abandoned)w.terminate();return w;});
      try{worker=await timed(Promise.race([starting,failed]),75000,"Image recognition could not start.");}
      catch(e){abandoned=true;throw e;}
      workerKey=key;return worker;
    }
    const nativeScripts=new Set(["en","es","ro","fr","pt","de","it","pl","tr","vi","id","ja","ko","zh","hi"]);
    function dataURL(canvas){
      return canvas.toDataURL("image/jpeg",.85).split(",",2)[1]||"";
    }
    function renderSheet(raster){
      const c=document.createElement("canvas");c.width=raster.width;c.height=raster.height;
      const ctx=c.getContext("2d");
      const data=ctx.createImageData(c.width,c.height),rgb=data.data,offset=raster.bytes.length-c.width*c.height;
      for(let i=0,o=offset;i<rgb.length;i+=4,o++){
        rgb[i]=rgb[i+1]=rgb[i+2]=raster.bytes[o];rgb[i+3]=255;
      }
      ctx.putImageData(data,0,0);return c;
    }
    function stitchHangulWords(words,lineHeight){
      const singles=words.filter(word=>/^[가-힣]$/u.test(word.text)).length;
      const tight=lineHeight*(singles>=4&&singles>=words.length*.65?.30:.20);
      return words.map((word,i)=>{
        if(!i)return word.text;
        const previous=words[i-1];
        const gap=word.box[0]-previous.box[2];
        const insideWord=/[가-힣]$/u.test(previous.text)&&/^[가-힣]/u.test(word.text)&&gap<=tight;
        return (insideWord?"":" ")+word.text;
      }).join("");
    }

    // Korean location cards and fantasy dialogue often give a second reading in Hanja.
    // A Korean-only recognizer can mistake these characters for numbers or Hangul.
    async function readAnnotations(raws,mapping,pixels,W,H){
      for(const row of raws){
        if(row.sourceRaster||row.cropMapping||!row.words?.length)continue;
        const start=row.words.findIndex(w=>/^[（(]/u.test(w.text));
        if(start<0)continue;
        const end=row.words.findIndex((w,i)=>i>=start&&/[）)]$/u.test(w.text));
        if(end<start||end-start>10)continue;
        const group=row.words.slice(start,end+1);
        if(group.every(w=>w.confidence>=.65))continue;
        const bounds=[group[0].box[0],row.box[1],group.at(-1).box[2],row.box[3]];
        const located=FerryPanels.locate(bounds,mapping);
        if(!located)continue;
        const [l,t,r,b]=located.box,pad=Math.round((b-t)*.18);
        const gap=bounds[0]-(row.words[start-1]?.box[2]??0);
        const padX=Math.min(pad,Math.max(1,Math.floor(gap/2)));
        const x=Math.max(0,l-padX),y=Math.max(0,t-pad);
        const rect=[x,y,Math.min(W,r+padX)-x,Math.min(H,b+pad)-y];
        const crop=FerryPanels.sheet(pixels,W,H,[{rect}],true);
        if(!crop.mapping)continue;
        try{
          const han=await workerFor("zh-Hant",false,false);check();
          const result=await timed(han.recognize(crop.bytes,{tessedit_pageseg_mode:"7"},{text:true}),12000,"Annotation scan timed out.");
          const text=result.data.text.replace(/\s/gu,"").match(/[(（]\p{Script=Han}{1,8}[)）]/u)?.[0];
          if(!text||result.data.confidence<65)continue;
          row.words.splice(start,group.length,{text,box:bounds,confidence:result.data.confidence/100});
          row.text=row.words.map(w=>w.text).join(" ");
          row.confidence=row.words.reduce((sum,w)=>sum+w.confidence,0)/row.words.length;
        }catch{check();}
      }
    }
    // A phone can truncate the last line of a horizontal caption even
    // after a packed retry. Read just that balloon at original resolution
    // with extra context on each side, preserving its original coordinates.
    async function expandCaption(img,prior,regions,script){
      const W=img.naturalWidth,H=img.naturalHeight;
      const [x,y,w,h]=prior.box;
      const unit=h*H/prior.ink.length;
      if(unit<9||unit>48||w*W<4*unit||w*W>620||h*H>300)return;
      async function read(pad){
        check();
        const left=Math.max(0,Math.floor(x*W-pad*unit)),top=Math.max(0,Math.floor(y*H-pad*unit));
        const width=Math.min(W,Math.ceil((x+w)*W+pad*unit))-left;
        const height=Math.min(H,Math.ceil((y+h)*H+pad*unit))-top;
        if(width*height>210000)return;
        const c=document.createElement("canvas");c.width=width*2;c.height=height*2;
        c.getContext("2d").drawImage(img,left,top,width,height,0,0,c.width,c.height);
        const image=c.toDataURL("image/png").split(",")[1];c.width=c.height=1;
        const result=await device.call("vision",{script,image});check();
        if(result.lines?.length!==prior.ink.length)return;
        const rows=result.lines.slice().sort((a,b)=>a.box[1]-b.box[1]);
        if(rows.some(row=>!row.text||!(row.confidence>=.48)||!row.box?.every(v=>v>=0&&v<=1)))return;
        const ink=rows.map(({box:[a,b,c,d]})=>[(left+a*width)/W,(top+b*height)/H,c*width/W,d*height/H]);
        const l=Math.min(...ink.map(r=>r[0])),t=Math.min(...ink.map(r=>r[1]));
        const box=[l,t,Math.max(...ink.map(r=>r[0]+r[2]))-l,Math.max(...ink.map(r=>r[1]+r[3]))-t];
        const text=FerryDialogue.clean(rows.map(r=>r.text).join(" "),script);
        const row={text,lang:script,box,ink,cropped:true,confidence:rows.reduce((s,r)=>s+r.confidence,0)/rows.length};
        checkLineCoverage([row],regions.evidence,regions.uncertain);
        if(!row.incomplete&&text.length>prior.text.length)return row;
      }
      const a=await read(1),b=await read(.625);
      const confirm=(one,two)=>FerryDialogue.confirmedExpansion(prior,one,two,regions);
      const match=confirm(a,b);
      if(match||!a&&!b||a?.text===b?.text)return match;
      // A marginal crop can change a single character. Require agreement
      // on the entire reading, never splice together pieces of two guesses.
      const tie=await read(1.4);
      return confirm(a,tie)||confirm(b,tie);
    }

    // The full page and enlarged ML Kit crop sometimes repeat the same
    // wrong Han character. Give the independent OCR engine two readings
    // of the original lettering. Keep the original boxes for intact lines.
    async function checkCaption(img,prior,regions,script){
      const W=img.naturalWidth,H=img.naturalHeight;
      const [x,y,w,h]=prior.box,unit=h*H/prior.ink.length;
      if(unit<9||unit>48||w*W<4*unit||w*W>620||h*H>300)return;
      if(globalThis.navigator?.onLine===false&&!blobs.has(ocrCodes[script])&&!await data(ocrCodes[script]).catch(()=>null))return;
      const left=Math.max(0,Math.round(x*W-.3*unit)),top=Math.max(0,Math.round(y*H-.3*unit));
      const span=Math.min(W,Math.round((x+w)*W+.3*unit))-left;
      const depth=Math.min(H,Math.round((y+h)*H+.3*unit))-top;
      const worker=await workerFor(script,false,false);check();
      const read=async scale=>{
        const c=document.createElement("canvas");c.width=span*scale;c.height=depth*scale;
        const ctx=c.getContext("2d");ctx.imageSmoothingQuality="high";
        ctx.drawImage(img,left,top,span,depth,0,0,c.width,c.height);
        try{
          const {data}=await timed(worker.recognize(c,{tessedit_pageseg_mode:"6"},{text:true}),12000,"Caption scan timed out.");
          check();
          const lines=data.text.trim().split(/\r?\n/u);
          if(data.confidence<78||lines.length!==prior.ink.length||lines.some(s=>!s.trim()))return;
          const text=FerryDialogue.clean(lines.join(" "),script);
          return {...prior,text,confidence:data.confidence/100};
        }finally{c.width=c.height=1;}
      };
      const a=await read(1);
      if(!a)return;
      const b=await read(2);
      return FerryDialogue.confirmedExpansion(prior,a,b,regions);
    }

    async function recognize(img,language,vertical=false,detailed=false,portable=false){
      const width=img.naturalWidth,height=img.naturalHeight;
      const wanted=detailed?1170:840,scale=Math.min(detailed?1.85:1.55,(detailed?1580:1500)/width,Math.max(1,wanted/width));
      const script=["ja","ko","zh","hi"].includes(language)?language:"latin";
      const out=[],unread=[],evidence=[],tentative=[],normalHeight=Math.max(160,Math.floor(1510/scale));
      // Avoid rescanning an entire overlap for a short page footer. Keep
      // the same bounded pixel budget as a typical high-resolution tile.
      const maxHeight=height>normalHeight&&height<=normalHeight*1.25&&width*height*scale*scale<=2400000?height:normalHeight;
      const latin=latinHints.has(language)||language==="und"||!language;
      const strip=latin&&page.comic&&(width<1000||height>width*2.7);
      const whitePaper=(language==="es"||language==="en"&&page.comic)&&!strip&&width>=1000;
      const overlap=script==="ko"||strip?Math.min(250,Math.floor(maxHeight*.23)):Math.min(118,Math.floor(maxHeight*.16));
      let lastTile=-1,nativeError=portable,usedNative=false,blank=true;
      for(let y=0;y<height;y+=maxHeight-overlap){
        check();
        if(height>maxHeight)hooks.tile?.(Math.min(100,Math.floor(100*y/height)));
        const h=Math.min(height-y,maxHeight),canvas=document.createElement("canvas");
        canvas.width=Math.ceil(width*scale);canvas.height=Math.ceil(h*scale);
        const W=canvas.width,H=canvas.height;
        const ctx=canvas.getContext("2d",{willReadFrequently:true});
        ctx.fillStyle="white";ctx.fillRect(0,0,W,H);ctx.drawImage(img,0,y,width,h,0,0,W,H);
        const pixels=ctx.getImageData(0,0,W,H).data;
        if(!FerryPanels.hasContent(pixels,W,H)){
          canvas.width=canvas.height=1;
          if(y+h>=height)break;
          continue;
        }
        blank=false;
        const cjk=script==="ja"||script==="zh";
        const prospects=vertical?[]:cjk?FerryPanels.cjkSpots(pixels,W,H):
          latin?FerryPanels.latinSpots(pixels,W,H,whitePaper,strip):FerryPanels.spots(pixels,W,H,false,script==="ko");
        // On sparse pages, enlarging every pixel before the line crops
        // can blur detached accents, punctuation and individual radicals.
        // Prefer one resampling from the original when all lines are small.
        // Keep the detailed pass if the original misses a candidate.
        if(detailed&&scale>1&&width>=840&&h===height&&(latin||cjk)&&prospects.length&&
            prospects.every(s=>s.rows===1&&!s.reflow&&!s.glowing&&s.lines[0][3]<=24*scale&&s.lines[0][2]<=165*scale)){
          let paper=0,total=0;
          for(let p=0;p<pixels.length;p+=4*31){
            if(Math.min(pixels[p],pixels[p+1],pixels[p+2])>=235)paper++;
            total++;
          }
          if(paper>total*.94){
            const original=await recognize(img,language,false,false,portable).catch(()=>null);
            check();
            if(original&&!original.review&&original.length>=prospects.length&&prospects.every(s=>{
              const [x,y,w,h]=s.lines[0],line=[x/W,y/H,w/W,h/H];
              return original.some(r=>FerryDialogue.coverage(r.box,line)>.55);
            })){
              canvas.width=canvas.height=1;
              return original;
            }
          }
        }
        if(script==="ko"&&!vertical)prospects.push(...FerryPanels.spots(pixels,W,H,true,true));
        const flat=script==="ko"&&H<W*.58&&[W+1,2*W-2,(H-2)*W+1,(H-1)*W-2].every(i=>
          Math.min(pixels[i*4],pixels[i*4+1],pixels[i*4+2])>=232);
        const normalized=([a,b,w,hh])=>[a/W,(y+b*h/H)/height,w/W,hh*h/H/height];
        // Check the original pixels for very small printed marks. A 720px
        // strip may already be upscaled here, turning the detached dot of a
        // question mark into a vertical stroke or blurring a Han radical.
        const compact=(spot,guess)=>{
          if(!cjk||spot.inverted||spot.reflow||spot.rows!==1||!spot.clearMargin||
             spot.soft||typeof FerryTilt==="undefined")return;
          const [l,t,w,b]=spot.rect;
          if(w>166||b>86||w<b*.5)return;
          const sx=width/W,sy=h/H;
          const x0=Math.floor(l*sx),y0=Math.floor(t*sy);
          const cw=Math.ceil((l+w)*sx)-x0,ch=Math.ceil((t+b)*sy)-y0;
          const thumb=document.createElement("canvas");thumb.width=cw;thumb.height=ch;
          const context=thumb.getContext("2d",{willReadFrequently:true});
          context.fillStyle="white";context.fillRect(0,0,cw,ch);
          context.drawImage(img,x0,y+y0,cw,ch,0,0,cw,ch);
          const source=context.getImageData(0,0,cw,ch).data;
          const hit=guess?FerryPanels.confirmReply(source,cw,ch,guess):FerryTilt.compactPrint?.(source,cw,[0,0,cw,ch],language);
          thumb.width=thumb.height=1;
          if(!hit)return;
          const [a,d,u,v]=hit.box;
          return {...hit,box:[(x0+a)/sx,(y0+d)/sy,u/sx,v/sy]};
        };
        const clearSpot=spot=>spot.clearMargin&&!(script==="ko"&&spot.soft&&
          (spot.rect[2]<W*.14||spot.rows===1&&!hasCrossbars(pixels,W,spot.lines[0])))&&
          !(spot.comic&&spot.soft&&spot.lines.every(([,,w,h])=>w<Math.max(3*h,W*.12)));
        for(const spot of prospects){
          // A partial tile at the panel edge may have a better reading in its overlap.
          if(spot.rect[1]<=2&&y>0||spot.rect[1]+spot.rect[3]>=H-2&&y+h<height)continue;
          const lines=spot.lines.map(normalized);
          // A few strokes on hair or fabric can resemble letters. Still run OCR, but require
          // corroboration before labelling an irregular patch as an untranslated balloon.
          if(!clearSpot(spot)){tentative.push(lines);continue;}
          evidence.push(lines);
          if(script==="ko"&&spot.rows===1&&spot.letters>=6&&spot.lines[0][2]>=3*spot.lines[0][3])unread.push(lines[0]);
        }
        // The worker or native bridge already yields. Hidden tabs can
        // throttle a zero-delay timer for every strip of the chapter.
        if(!globalThis.document?.hidden)await new Promise(resolve=>setTimeout(resolve,0));
        check();
        let raws=[],mapping=null,incoming=null,raster=null,ws=null;
        if(device.nativeOCR&&!nativeError&&(nativeScripts.has(language)||language==="und"||!language)){
          const found=await device.call("vision",{script,image:dataURL(canvas)});check();
          if(Array.isArray(found.lines)){
            const associate=row=>{
              const [a,b,w,h]=row.box||[];
              return prospects.findIndex(({rect:[lx,ty,ww,hh]})=>
                (a+w/2)*W>=lx&&(a+w/2)*W<=lx+ww&&(b+h/2)*H>=ty&&(b+h/2)*H<=ty+hh);
            };
            raws=found.lines.map(row=>({...row,spot:associate(row)}));incoming="native";usedNative=true;
            if(!flat&&prospects.length){
              const letters=script==="ko"?hangul:cjk?/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u:/\p{L}/u;
              const strength=row=>(row.confidence||0)*scriptCount(row.text,letters);
              const inPixels=([x,y,w,h])=>[x*W,y*H,w*W,h*H];
              const coverage=(spot,rows,box)=>FerryPanels.missingLines(spot.lines,
                rows.filter(row=>row.confidence>=.48&&letters.test(row.text)).map(box)).length;
              const bySpot=prospects.map((_,i)=>raws.filter(row=>row.spot===i));
              const native=prospects.map((spot,i)=>({
                missing:coverage(spot,bySpot[i],row=>inPixels(row.box)),
                score:bySpot[i].reduce((n,row)=>n+strength(row),0)
              }));
              // A single missed word used to trigger re-encoding and scanning
              // every balloon in the tile. Pack only the missing or ambiguous
              // crops and preserve the original spot ids across this subset.
              const retry=prospects.map((_,i)=>i).filter(i=>native[i].missing||
                native[i].score<prospects[i].letters*(script==="ko"?.22:.41)||
                cjk&&bySpot[i].some(row=>row.confidence<.7||!FerryDialogue.sensible(row.text,row.confidence,true))||
                prospects[i].reflow&&bySpot[i].length>1);
              if(retry.length){
                ws=FerryPanels.sheet(pixels,W,H,retry.map(i=>prospects[i]),true,true);
              }
              if(ws?.mapping&&ws.width<=1800){
                for(const row of ws.mapping)row.group=retry[row.group];
                const c=renderSheet(ws);
                const extra=await device.call("vision",{script,image:dataURL(c)});check();c.width=c.height=1;
                if(Array.isArray(extra.lines)&&extra.lines.length){
                  const grouped=new Map();
                  for(const row of extra.lines){
                    const [x,y,w,h]=row.box||[],shape=FerryPanels.locate([x*ws.width,y*ws.height,(x+w)*ws.width,(y+h)*ws.height],ws.mapping);
                    if(shape?.group===undefined)continue;
                    const n=grouped.get(shape.group)||[];
                    const [a,b,r,d]=shape.box;
                    n.push({...row,sheet:true,spot:shape.group,sourceBox:[a,b,r-a,d-b]});grouped.set(shape.group,n);
                  }
                  for(const [spot,rows] of grouped){
                    if(cjk&&!prospects[spot].reflow){
                      for(const row of rows)for(const prior of bySpot[spot]){
                        corroborateCjk(row,prior,inPixels(prior.box),prospects[spot]);
                      }
                    }
                    const missing=coverage(prospects[spot],rows,row=>row.sourceBox);
                    const score=rows.reduce((n,row)=>n+strength(row),0);
                    const before=native[spot];
                    const vertical=prospects[spot].reflow&&rows.length===1&&rows[0].confidence>=.72&&
                      scriptCount(rows[0].text,letters)>=prospects[spot].letters*.7;
                    if(vertical||missing===0&&before.missing>0||missing===before.missing&&score>=Math.max(1.1,before.score*1.12)){
                      raws=raws.filter(row=>row.spot!==spot);
                      raws.push(...rows);
                    }else if(before.missing){
                      // Independent readings can recover separate baselines from the same balloon.
                      raws.push(...rows.filter(row=>strength(row)>=.85&&bySpot[spot].every(existing=>
                        FerryDialogue.coverage(row.sourceBox,inPixels(existing.box))<.52)));
                    }
                  }
                  mapping=ws.mapping;
                }
              }
              // Mobile Han/Kana readers can repeatedly return only the
              // first character of a compact impact. Use the same on-device
              // stroke check as portable OCR, never replacing confident text.
              if(cjk&&typeof FerryTilt!=="undefined")for(const i of retry.slice(0,6)){
                const spot=prospects[i];
                if(spot.reflow||spot.inverted||spot.soft||!spot.clearMargin||spot.rows!==1)continue;
                const [[x,y,w,h]]=spot.lines;
                if(h<9||h>42||w<h*.58||w>h*2.85)continue;
                const current=raws.filter(row=>row.spot===i);
                if(current.some(row=>row.confidence>=.78&&FerryDialogue.sensible(row.text,row.confidence,true)))continue;
                const hit=compact(spot);
                if(!hit||hit.confidence<.91||FerryDialogue.coverage(spot.lines[0],hit.box)<.75)continue;
                const hasVote=bySpot[i].some(row=>row.text.includes(hit.text[0])&&row.confidence>.12);
                if(!hasVote&&hit.confidence<.98)continue;
                const [l,t,a,b]=hit.box;
                raws=raws.filter(row=>row.spot!==i);
                raws.push({spot:i,text:hit.text,confidence:hit.confidence,box:[l/W,t/H,a/W,b/H]});
              }
            }
          }else nativeError=true;
        }
        if(!incoming){
          // Give genuinely tiny replies the same readable size as nearby
          // dialogue on the first pass, before a larger line can set the
          // segmenter's scale. Do not inflate decorations or long captions.
          const small=(latin||cjk)&&prospects.filter(s=>s.clearMargin&&s.rows===1&&
            s.lines[0][3]<=(script==="zh"?10:16)&&s.lines[0][2]<=140&&!s.glowing&&!s.reflow).length>=Math.max(2,prospects.length*.65);
          const crops=small?prospects.map(s=>{
            if(!s.clearMargin||s.rows!==1||s.reflow||s.glowing)return s;
            const [[x,y,w,h]]=s.lines;
            if(h>16||w>140)return s;
            if((script==="zh"||language==="es")&&h>=6&&h<=9&&!s.soft&&w<=h*5&&s.rect[3]<=27){
              return {...s,fineZoom:w<h*1.35?2:3};
            }
            // A detached accent in a two-letter reply can become a dot
            // during enlargement. Keep its original native resolution.
            if(language==="es"&&w<h*1.4)return {...s,clearMargin:false};
            if(!s.soft)return s;
            // Closely spaced glyphs can spoil one another's paper rings.
            // Restore them only on a solid white background.
            const [a,b,c,d]=s.rect;
            let paper=0,total=0;
            for(let j=b;j<b+d;j++)for(let k=a;k<a+c;k++){
              if(j>=y&&j<y+h&&k>=x&&k<x+w)continue;
              if(pixels[(j*W+k)*4+1]>=230)paper++;
              total++;
            }
            return total&&paper>=total*.9?{...s,soft:false}:s;
          }):prospects;
          const packed=crops.length&&!flat?FerryPanels.sheet(pixels,W,H,crops,true,small||crops.some(s=>s.tintedSpeech)):null;
          ws=packed?.mapping?packed:null;
          raster=ws||FerryRaster.pack(pixels,W,H);
          if(!raster){canvas.width=canvas.height=1;if(y+h>=height)break;continue;}
          const candidate=await workerFor(language,vertical,detailed);check();mapping=ws?.mapping||null;
          await candidate.setParameters({tessedit_pageseg_mode:vertical?"5":ws||flat?"6":"11",preserve_interword_spaces:"0"});
          const bounds=r=>[r.bbox.x0,r.bbox.y0,r.bbox.x1,r.bbox.y1];
          function readLines(result){
            const rows=[];let group=0;
            for(const b of result?.data?.blocks||[])for(const p of b.paragraphs||[]){
              for(const line of p.lines?.length?p.lines:[p]){
                if(line.text&&line.bbox)rows.push({text:line.text,box:bounds(line),confidence:line.confidence/100,group,
                  words:line.words?.filter(w=>w.text&&w.bbox).map(w=>({text:w.text,box:bounds(w),confidence:w.confidence/100}))});
              }
              group++;
            }
            return rows;
          }
          const r=await timed(candidate.recognize(raster.bytes,{}, {text:true,blocks:true}),90000,"Image recognition timed out.");check();
          raws=readLines(r);
          if(mapping&&(latin||cjk)){
            // A small reply or light caption may be read as punctuation
            // when the page segmentation uses the scale of a larger bubble.
            // Reread only weak single baselines in their own OCR frame.
            const rowsBySpot=prospects.map(()=>[]);
            for(const row of raws){
              const location=FerryPanels.locate(row.box,mapping);
              if(location)rowsBySpot[location.group].push(row);
            }
            const wrongOpening=text=>language==="es"&&/^j[A-Z]{2,6}!$/u.test(text.trim());
            const retry=prospects.map((spot,i)=>({spot:spot.soft?crops[i]:spot,i,rows:rowsBySpot[i]}))
              .filter(({spot,rows})=>{
                if(!clearSpot(spot)||spot.rows!==1||spot.soft)return false;
                const [,,w,h]=spot.lines[0];
                if(!spot.glowing&&(h<7||h>40||w<h*.55||w>(h>16?4:8)*h))return false;
                return !rows.some(row=>!wrongOpening(row.text)&&row.confidence>=(spot.glowing||language==="es"?.86:.80)&&
                  FerryDialogue.sensible(row.text,row.confidence,true));
              }).sort((a,b)=>Number(!!b.spot.glowing)-Number(!!a.spot.glowing)||
                // Spend the small retry budget on missing/unreadable lines
                // before improving punctuation on an already usable one.
                Number(a.rows.some(r=>FerryDialogue.sensible(r.text,r.confidence,true)))-
                Number(b.rows.some(r=>FerryDialogue.sensible(r.text,r.confidence,true)))||
                b.spot.letters-a.spot.letters);
            let rereads=0;
            // A page may contain several isolated impacts after the first
            // few dialogue lines. Check their cheap silhouette matches even
            // after reaching the cap on additional neural OCR requests.
            const limit=small&&latin?5:3;
            for(const {spot,i,rows} of retry.slice(0,cjk?8:limit)){
              let retrySpot=spot;
              if(!spot.inverted&&!spot.reflow){
                // Detached accents, inverted punctuation and the left-hand
                // strokes of a kana can all fall outside the tight crop.
                const [l,t,w,h]=spot.lines[0];
                const gap=cjk?Math.round(h*1.35):h;
                const x=Math.max(0,l-gap),y=Math.max(0,t-Math.round(h*.46));
                const rect=[x,y,Math.min(W,l+w+gap)-x,Math.min(H,t+h+Math.round(h*.46))-y];
                retrySpot={...spot,rect,comic:false,cleanEdges:true};
                if(script==="zh"&&h<=10&&w<=h*4)retrySpot.fineZoom=rows[0]?.confidence>=.55?3:4;
                if(language==="es"&&h<=10&&w<=h*3)retrySpot.fineZoom=w<h*1.4?4:2;
              }
              if(cjk&&!spot.inverted&&!spot.reflow&&typeof FerryTilt!=="undefined"){
                const hit=compact(spot)||FerryTilt.compactPrint?.(pixels,W,retrySpot.rect,language);
                if(hit?.confidence>=.85&&!rows.some(r=>r.confidence>=.8&&FerryDialogue.sensible(r.text,r.confidence,true))){
                  const [l,t,w,h]=hit.box;
                  raws=raws.filter(r=>!rows.includes(r));
                  raws.push({text:hit.text,confidence:hit.confidence,box:[l,t,l+w,t+h],spot:i,originalPixels:true});
                  continue;
                }
              }
              if(rereads>=limit||rereads>=3&&rows.length)continue;
              const crop=FerryPanels.sheet(pixels,W,H,[retrySpot],true,true);
              if(!crop.mapping)continue;
              rereads++;
              const single=await timed(candidate.recognize(crop.bytes,{tessedit_pageseg_mode:"7"},{text:true,blocks:true}),
                12000,"Line recognition timed out.").catch(()=>null);
              check();
              const [row,extra]=readLines(single);
              // Accept agreement on the same tiny, isolated baseline at
              // two different scales. Never promote a partial or conflicting
              // reading, or a punctuation-only mark on the artwork.
              if(row&&!extra&&retrySpot.fineZoom&&rows.length===1&&spot.clearMargin){
                const clean=t=>t.normalize("NFC").replace(/\s/gu,"");
                const text=clean(row.text),prior=rows[0];
                if(text===clean(prior.text)&&row.confidence>prior.confidence){
                  if(script==="zh"&&/^\p{Script=Han}{2,4}$/u.test(text)&&row.confidence>=.70&&prior.confidence>=.55)
                    prior.confidence=row.confidence;
                  if(language==="es"&&/^(?:¡\p{L}{2,3}!|¿\p{L}{2,3}\?)$/u.test(text)&&row.confidence>=.65&&prior.confidence>=.20)
                    prior.confidence=Math.max(.69,row.confidence);
                }
              }
              if(!row||extra||row.confidence<.8||!FerryDialogue.sensible(row.text,row.confidence,true)||
                rows.some(r=>r.confidence>=row.confidence&&FerryDialogue.sensible(r.text,r.confidence,true)&&
                  !(wrongOpening(r.text)&&row.text.trim()==="¡"+r.text.trim().slice(1))))continue;
              if(cjk&&!/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(row.text))continue;
              raws=raws.filter(r=>!rows.includes(r));
              raws.push({...row,spot:i,cropMapping:crop.mapping});
            }
          }
          if((language==="es"||whitePaper)&&mapping){
            // Tesseract sometimes treats a detached accent or ellipsis as
            // part of another line. Reread the whole row on its own.
            const retry=raws.filter(row=>row.confidence<.78&&/\p{L}{3}/u.test(row.text)).slice(0,8);
            for(const row of retry){
              const located=FerryPanels.locate(row.box,mapping);
              const spot=prospects[located?.group];
              if(!spot?.cleanEdges||spot.comic&&row.confidence>=.60)continue;
              const [,top,,bottom]=located.box;
              const line=spot.lines.find(([,y,,h])=>(top+bottom)/2>=y&&(top+bottom)/2<=y+h);
              if(!line)continue;
              const [l,t,w,h]=line;
              const x=Math.max(0,l-h),y=Math.max(0,t-Math.round(h*.42));
              const rect=[x,y,Math.min(W,l+w+h)-x,Math.min(H,t+h+Math.round(h*.42))-y];
              const crop=FerryPanels.sheet(pixels,W,H,[{rect,cleanEdges:true}],true);
              if(!crop.mapping)continue;
              const single=await timed(candidate.recognize(crop.bytes,{tessedit_pageseg_mode:"7"},{text:true}),18000,
                "Line recognition timed out.").catch(()=>null);
              check();
              if(!single?.data?.text)continue;
              const text=single.data.text.trim();
              if(spot.clearMargin&&/\p{L}{4}/u.test(text)&&FerryDialogue.equivalent(text,row.text)){
                row.confidence=Math.max(.65,row.confidence,single.data.confidence/100);
              }else if(single.data.confidence>row.confidence*100&&/\p{L}{3}/u.test(text)&&text.length>=row.text.trim().length*.65){
                row.text=text;
                row.confidence=single.data.confidence/100;
              }
            }
          }
          if(!forced&&language!=="es"&&latin&&FerryDialogue.spanishPanel(raws)){
            // Before the chapter language settles, English-first OCR can silently drop Spanish accents.
            try{
              const spanish=await workerFor("es",false,detailed);check();
              const retry=await timed(spanish.recognize(raster.bytes,{tessedit_pageseg_mode:ws?"6":"11"},{text:true,blocks:true}),
                18000,"Spanish panel reread timed out.");check();
              const plain=text=>text.normalize("NFD").replace(/\p{M}/gu,"").trim().toLowerCase();
              for(const [i,row] of readLines(retry).entries()){
                if(raws[i]&&row.confidence>=.72&&/[áéíóúüñ]/iu.test(row.text)&&plain(row.text)===plain(raws[i].text)){
                  raws[i].text=row.text;
                }
              }
              language="es";
            }catch{check();}
          }
          if(mapping&&script==="ko"){
            const credible=row=>row.confidence>=.68&&usefulHangul(row,false);
            const retries=[];
            for(const [i,spot] of prospects.entries()){
              const suspect=raws.filter(row=>FerryPanels.locate(row.box,mapping)?.group===i&&
                (/니\s*까\s*기\s*$/u.test(row.text)||row.words?.some(word=>word.confidence<.35&&/\d/u.test(word.text))));
              const recognized=raws.filter(row=>row.confidence>=.68&&hangul.test(row.text)&&!suspect.includes(row))
                .map(row=>FerryPanels.locate(row.box,mapping)).filter(shape=>shape?.group===i)
                .map(({box:[x,y,r,b]})=>[x,y,r-x,b-y]);
              const missing=FerryPanels.missingLines(spot.lines,recognized);
              const partial=missing.length<spot.lines.length;
              if(missing.length&&spot.rows===2&&spot.letters<=9){
                const [[a,b,w1,h1],[c,d,w2,h2]]=spot.lines;
                const shared=Math.min(a+w1,c+w2)-Math.max(a,c);
                if((spot.soft||d<b+h1)&&d-b-h1<=.32*Math.max(h1,h2)&&shared>=.75*Math.min(w1,w2)){
                  // A short syllable can have a separate lower row of disconnected strokes.
                  const left=Math.min(a,c);
                  retries.push({line:[left,b,Math.max(a+w1,c+w2)-left,d+h2-b],
                    inverted:spot.inverted,soft:spot.soft,i,partial:true,letters:spot.letters,join:true});
                }
              }
              for(const line of missing){
                const italic=suspect.find(row=>{
                  const [l,t,r,b]=FerryPanels.locate(row.box,mapping).box;
                  return FerryDialogue.coverage([l,t,r-l,b-t],line)>.6;
                });
                retries.push({line,inverted:spot.inverted,soft:spot.soft,i,partial,letters:spot.letters,italic});
              }
            }
            retries.sort((a,b)=>Number(b.partial)-Number(a.partial)||b.letters-a.letters);
            const joined=new Set();
            for(const {line:[x,y,w,h],inverted,soft,i,join,italic} of retries.slice(0,6)){
              if(joined.has(i))continue;
              const pad=Math.min(16,Math.max(5,Math.round(h*.22)));
              const padX=soft?Math.min(24,Math.max(8,Math.round(h*.46))):pad;
              const left=Math.max(0,x-padX),top=Math.max(0,y-pad);
              const rect=[left,top,Math.min(W,x+w+padX)-left,Math.min(H,y+h+pad)-top];
              const cut=FerryPanels.sheet(pixels,W,H,[{rect,inverted,soft,straighten:!!italic}],true);
              if(!cut.mapping)continue;
              const retry=await timed(candidate.recognize(cut.bytes,{tessedit_pageseg_mode:"7"},{text:true,blocks:true}),
                12000,"Speech line recognition timed out.").catch(()=>null);check();
              const lines=readLines(retry).filter(row=>row.confidence>=.42&&hangul.test(row.text));
              if(italic){
                // Use the original coordinates after straightening the glyphs for recognition.
                const next=lines.find(row=>credible(row)&&row.confidence>=italic.confidence-.04&&
                  !/\d/u.test(row.text)&&scriptCount(row.text,hangul)>=scriptCount(italic.text,hangul)-1);
                if(next){
                  italic.text=next.words?.length?stitchHangulWords(next.words,h):next.text;
                  italic.confidence=next.confidence;
                  delete italic.words;
                }
                continue;
              }
              if(prospects[i].rows>1&&(join||!lines.some(credible))){
                const text=await FerryHangul.readSyllables(pixels,W,H,[x,y,w,h],inverted);
                if(text){
                  if(join){
                    joined.add(i);
                    raws=raws.filter(row=>row.spot!==i&&FerryPanels.locate(row.box,mapping)?.group!==i);
                  }
                  const {sx,sy}=cut.mapping[0],l=sx+x-left,t=sy+y-top;
                  raws.push({text,confidence:.85,box:[l,t,l+w,t+h],spot:i,cropMapping:cut.mapping});
                  continue;
                }
              }
              if(join){
                const full=lines.find(row=>{
                  const shape=FerryPanels.locate(row.box,cut.mapping);
                  if(!shape||row.confidence<.76||!usefulHangul(row,false))return false;
                  const [a,b,r,d]=shape.box;
                  return !FerryPanels.missingLines(prospects[i].lines,[[a,b,r-a,d-b]]).length;
                });
                if(full){
                  joined.add(i);
                  raws=raws.filter(row=>row.spot!==i&&FerryPanels.locate(row.box,mapping)?.group!==i);
                  raws.push({...full,cropMapping:cut.mapping,spot:i});
                }
              }else raws.push(...lines.map(row=>({...row,cropMapping:cut.mapping,spot:i})));
            }
            if(detailed||!raws.some(credible)){
              // A crop can exclude dialogue when its background blends into the artwork.
              const whole=FerryRaster.pack(pixels,W,H);
              if(whole){
                const result=await timed(candidate.recognize(whole.bytes,{tessedit_pageseg_mode:"11"},{text:true,blocks:true}),
                  18000,"Panel reread timed out.").catch(()=>null);check();
                raws.push(...readLines(result).filter(row=>credible(row)&&FerryDialogue.sensible(row.text,row.confidence))
                  .map(row=>({...row,sourceRaster:whole})));
              }
            }
          }
          if(mapping&&script==="ko")await readAnnotations(raws,mapping,pixels,W,H);
          incoming="wasm";
        }
        const tile=++lastTile,decoded=[];
        for(const raw of raws){
          if(!raw.box||!raw.text)continue;
          // A weak mixture of Latin fragments, stray symbols and a single
          // kana beside an illustration is not a dependable CJK caption.
          if(cjk&&raw.confidence<.75&&/[|/\\\[\]]/u.test(raw.text)&&
             scriptCount(raw.text,/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u)<=1&&
             scriptCount(raw.text,/\p{Script=Latin}/u)>=2)continue;
          const fromSheet=incoming==="wasm"?!!mapping&&!raw.sourceRaster:!!raw.sheet;
          function locate(bounds){
            const [l,t,r,b]=bounds;
            if(raw.originalPixels)return {box:bounds,group:raw.spot};
            if(fromSheet&&incoming==="wasm"){
              const mapped=FerryPanels.locate(bounds,raw.cropMapping||mapping);
              return mapped&&raw.cropMapping?{...mapped,group:raw.spot}:mapped;
            }
            if(incoming==="wasm"){
              const whole=raw.sourceRaster||raster;
              return {box:[l,whole.sourceY(t),r,whole.sourceY(b)]};
            }
            const w=fromSheet?ws.width:W,h=fromSheet?ws.height:H;
            return FerryPanels.locate([l*w,t*h,(l+r)*w,(t+b)*h],fromSheet?mapping:null);
          }
          const shape=locate(raw.box);if(!shape)continue;
          const spot=prospects[shape.group??raw.spot];
          if(fromSheet&&spot?.reflow&&scriptCount(raw.text,/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u)<spot.letters*.7){
            unread.push(normalized(spot.rect));
            continue;
          }
          if(spot&&script==="ko"&&incoming==="wasm"){
            const [,top,,cropHeight]=spot.rect,bottom=top+cropHeight,shared=overlap*H/h;
            // Prefer a complete reread when a crop is cut by an internal scan boundary.
            const clipped=y>0&&top<=2&&bottom<=shared||y+h<height&&bottom>=H-2&&top>=H-shared;
            const recoveredLine=raw.cropMapping&&raw.confidence>=.84&&usefulHangul(raw,true)&&
              /^[\p{Script=Hangul}\p{P}\s]+$/u.test(raw.text);
            if(clipped&&!recoveredLine)continue;
          }
          let reading={text:raw.text,box:shape.box,confidence:raw.confidence},recovered=false,uncertain=false;
          if(cjk&&spot&&(raw.replyAgreement||raw.confidence>=.58)&&raw.confidence<.95){
            const text=raw.text.normalize("NFKC").replace(/\s/gu,"");
            if(/^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}][!?]$/u.test(text)&&
               FerryDialogue.sensible(text,.95,true)&&compact(spot,text)){
              reading.confidence=.95;
              recovered=true;
            }
          }
          if(spot?.cleanEdges){
            const [left,top,right,bottom]=shape.box;
            const line=spot.lines.find(([,t,,h])=>Math.min(t+h,bottom)-Math.max(top,t)>.5*h);
            if(line){
              const [x,y,w,h]=line;
              if(w<2*(right-left)&&left<x+w&&right>x)reading.box=[Math.min(left,x),Math.min(y,top),Math.max(right,x+w),Math.max(bottom,y+h)];
            }
          }
          if(script==="ko"&&hangul.test(raw.text)){
            const recognizedWords=(raw.words||[]).map(w=>({...w,box:locate(w.box)?.box})).filter(w=>w.box);
            const lineHeight=shape.box[3]-shape.box[1];
            // The OCR can read a sliver of the question mark as an additional consonant.
            const words=recognizedWords.filter((word,i,all)=>!(word.confidence<.2&&/^[ㄱ-ㅣ]$/u.test(word.text)&&
              word.box[2]-word.box[0]<.18*lineHeight&&/[.…]+$/u.test(all[i-1]?.text||"")&&/^[!?！？]+$/u.test(all[i+1]?.text||"")));
            const removedNoise=words.length!==recognizedWords.length;
            const lexical=words.filter(w=>/[\p{L}\p{N}]/u.test(w.text));
            if(lexical.length>1){
              for(const [j,w] of words.entries()){
                if(w.confidence>=.81||!hangul.test(w.text))continue;
                const [a,b,c,d]=w.box,h=d-b;
                const left=Math.max(1,a-.95*h,(words[j-1]?.box[2]??0)+3);
                const right=Math.min(W,words[j+1]?.box[0]??W);
                const result=await FerryHangul.recover(pixels,W,H,w.box,w.text,{rect:[Math.min(a,left),b,c-Math.min(a,left),h],
                  left,right,inverted:spot?.inverted},w.confidence);
                if(result){Object.assign(w,result,{confidence:.90});recovered=true;}
                else if((spot||flat)&&w.confidence<.45)uncertain=true;
              }
              const spaced=stitchHangulWords(words,lineHeight);
              if(recovered||removedNoise||spaced!==words.map(w=>w.text).join(" ")){
                const bounds=words.map(w=>w.box),[a,b,c,d]=shape.box;
                reading={text:spaced,confidence:recovered||removedNoise?Math.min(...lexical.map(w=>w.confidence)):reading.confidence,
                  box:[Math.min(a,...bounds.map(w=>w[0])),Math.min(b,...bounds.map(w=>w[1])),Math.max(c,...bounds.map(w=>w[2])),Math.max(d,...bounds.map(w=>w[3]))]};
              }
            }else if(raw.confidence<.81){
              const result=await FerryHangul.recover(pixels,W,H,shape.box,raw.text,spot,raw.confidence);
              if(result){reading={...result,confidence:.90};recovered=true;}
            }
            if(incoming==="native"&&spot&&FerryHangul.trailingInk(pixels,W,reading.box,spot))uncertain=true;
          }
          check();
          if(language==="es")recoverAcute(pixels,W,spot,reading);
          let actualText=latin&&fromSheet?tinyPunctuation(pixels,W,spot,reading.text,reading.confidence,language):reading.text;
          const originalBox=reading.box;
          let [a,b,c,d]=script==="ko"&&/[~～:!?…]\s*$/u.test(actualText)?
            FerryHangul.includePunctuation(pixels,W,H,originalBox,!!spot?.inverted):originalBox;
          const ellipsis=fromSheet&&spot?.ellipsisLeft!==undefined;
          if(cjk&&!vertical&&!spot?.reflow&&!spot?.inverted&&!ellipsis&&reading.confidence>=.50){
            const left=FerryPanels.adjacentDots?.(pixels,W,H,originalBox,-1);
            const right=FerryPanels.adjacentDots?.(pixels,W,H,originalBox,1);
            if(left!==undefined){a=left;if(!/^[.…]/u.test(actualText))actualText="… "+actualText;}
            if(right!==undefined){c=right;if(!/[.…]$/u.test(actualText))actualText+="…";}
          }
          decoded.push({text:ellipsis?"… "+actualText:actualText,localBox:[ellipsis?spot.ellipsisLeft:a,b,c,d],confidence:reading.confidence||0,lang:raw.lang,
            vertical:!!spot?.reflow,glowing:!!spot?.glowing,
            uncertainBox:uncertain?shape.box:null,clearMargin:spot&&clearSpot(spot),inverted:!!spot?.inverted,
            group:shape.group!==undefined?"crop"+tile+":"+shape.group:raw.spot>=0?"crop"+tile+":"+raw.spot:raw.group!==undefined?"row"+tile+":"+raw.group:undefined,
            cropped:recovered||fromSheet||flat||raw.spot>=0});
        }
        for(const row of decoded){
          const {localBox:[a,b,c,d],uncertainBox,inverted,clearMargin,...result}=row;
          result.box=normalized([a,b,c-a,d-b]);
          if(uncertainBox){
            // A repeated printed line can fill a failed reading only when the visible glyphs match.
            const match=decoded.find(x=>!x.uncertainBox&&x.group===row.group&&x.confidence>=.86&&
              hangul.test(x.text)&&FerryHangul.sameLineInk(pixels,W,x.localBox,row.localBox,inverted));
            if(!match){
              const [left,top,right,bottom]=uncertainBox;
              if(clearMargin!==false||usefulHangul(result,false))unread.push(normalized([left,top,right-left,bottom-top]));
              continue;
            }
            Object.assign(result,{text:match.text,confidence:match.confidence,cropped:true});
          }
          out.push(result);
        }
        // A dialogue-only sheet excludes sound effects and colored signs.
        // Deskew promising lines from the same pixels before releasing the tile.
        if(!vertical&&["en","es","ja","zh","zh-Hant","und",""].includes(language)&&typeof FerryTilt!=="undefined"){
          const readDisplay=async(crop,mode)=>{
            const engine=await workerFor(language,false,detailed);check();
            const answer=await timed(engine.recognize(crop,{tessedit_pageseg_mode:mode},{text:true}),12000,
              "Display lettering timed out.");
            check();return answer.data;
          };
          const printed=await FerryTilt.readPrint(canvas,pixels,language,readDisplay).catch(()=>[]);
          if(latin&&typeof FerryEffects!=="undefined"&&FerryEffects.readPrint){
            check();
            printed.push(...await FerryEffects.readPrint(pixels,W,H,readDisplay,{img,y,h,overlap}).catch(()=>[]));
          }
          check();
          for(const row of printed){
            const [a,b,w,hh]=row.box;
            const box=normalized([a*W,b*H,w*W,hh*H]);
            out.push({...row,box,ink:[box]});
          }
        }
        canvas.width=canvas.height=1;if(y+h>=height)break;
      }
      const publicComic=page.comic&&!page.local;
      const shortBanner=publicComic&&height<width&&FerryDialogue.promotion(out.map(r=>r.text).join(" "));
      const trimTop=publicComic?promotionEdge(img,FerryDialogue.promotionHeader(out,width,height)):0;
      const readings=shortBanner?[]:out.filter(r=>r.box[1]>=trimTop);
      let regions=FerryDialogue.finish(readings,width,height,detect,language,forced);
      for(const lines of tentative){
        if(regions.some(r=>lines.some(line=>FerryDialogue.coverage(r.box,line)>.55)))evidence.push(lines);
      }
      regions.promotion=shortBanner;
      regions.blank=blank;
      regions.promotionTop=trimTop;
      regions.usedNative=usedNative;
      regions.evidence=shortBanner?[]:evidence.filter(lines=>lines.every(line=>line[1]>=trimTop));
      regions.uncertain=shortBanner?[]:unread.filter(b=>b[1]>=trimTop);
      regions.readings=readings;
      regions.review=checkLineCoverage(regions,regions.evidence,regions.uncertain);
      if(usedNative&&!vertical&&(script==="zh"||script==="ja")){
        const candidates=regions.filter(r=>!r.effect&&r.lang===script&&r.ink?.length>=2&&r.ink.length<=5&&
          (r.incomplete&&r.text.length>=5||r.cropped&&r.confidence>=.42&&r.confidence<.56&&r.text.length>=10))
          .sort((a,b)=>Number(!!b.incomplete)-Number(!!a.incomplete));
        // The native engine and the local worker are independent. Keep
        // one read at a time per engine, while letting them overlap.
        const selected=candidates.slice(0,3);
        const recheck=async (rows,read)=>{
          for(const prior of rows){
            const fix=await read(img,prior,regions,script).catch(()=>null);check();
            if(fix)regions[regions.indexOf(prior)]=fix;
          }
        };
        await Promise.all([recheck(selected.filter(r=>r.incomplete),expandCaption),
          recheck(selected.filter(r=>!r.incomplete),checkCaption)]);
        if(regions.review)regions.review=checkLineCoverage(regions,regions.evidence,regions.uncertain);
      }
      if(!forced&&regions.length&&device.identify&&script==="latin"){
        const latin=regions.filter(r=>/^[\p{Script=Latin}\p{N}\P{L}]+$/u.test(r.text));
        if(latin.some(row=>row.lang==="und")){
          const guess=await device.call(device.apple?"detect":"identify",{text:latin.map(r=>r.text).join(" ").slice(0,3200)});check();
          if(latinHints.has(base(guess.lang))&&(guess.confidence===undefined||guess.confidence>=.73)){
            for(const row of latin){
              if(row.lang==="und"){const from=detect(row.text,guess.lang);if(from!=="und")row.lang=from;}
              row.text=FerryDialogue.clean(row.text,row.lang);
            }
          }
        }
      }
      return regions;
    }

    // A logo may be recognized as unrelated fragments. Match the fragments
    // to the publisher's series name, then measure the entire colored mark.
    function illustratedTitle(img,rows){
      const byline=rows.find(r=>r.box[1]>.8&&/그림.*각색.*원작|원작.*각색.*그림/u.test(r.text));
      if(!byline)return;
      const title=(page.publisherTitle||page.title).match(/^(.{2,80}?)\s+[-–|]\s*\d+\s*화/u)?.[1];
      const before=rows.filter(r=>r.box[1]<byline.box[1]&&r.confidence>=.8&&/[가-힣]{2}/u.test(r.text));
      if(!before.length)return;
      const fragments=before.map(r=>r.text.replace(/\s/gu,""));
      // Without a corroborated name keep an isolated logo intact rather
      // than translating one corner as a speech bubble.
      const keep=[];
      keep.signature=true;
      const top=Math.min(...before.map(r=>r.box[1]));
      if(top<.25||before.some(r=>r.box[3]<byline.box[3]*1.4))return;
      if(!title||!fragments.some(s=>s.length>=3&&title.replace(/\s/gu,"").includes(s)))return keep;
      const w=img.naturalWidth,h=img.naturalHeight;
      const end=Math.floor(byline.box[1]*h)-8,start=Math.max(0,Math.floor(top*h-w*.40));
      if(end-start>w*1.6||end<=start||w*(end-start)>1700000)return keep;
      const canvas=document.createElement("canvas");
      canvas.width=w;canvas.height=end-start;
      const ctx=canvas.getContext("2d");
      ctx.drawImage(img,0,-start);
      const data=ctx.getImageData(0,0,w,canvas.height).data;
      canvas.width=canvas.height=1;
      let paper=0,left=w,right=0,first=end,last=start;
      for(let y=start;y<end;y++){
        let l=w,r=0,count=0;
        for(let x=0;x<w;x++){
          const i=4*((y-start)*w+x),bright=Math.max(data[i],data[i+1],data[i+2]);
          if(bright<25)paper++;
          if(bright<125)continue;
          l=Math.min(l,x);r=x;count++;
        }
        if(count<w*.018)continue;
        left=Math.min(left,l);right=Math.max(right,r);first=Math.min(first,y);last=y;
      }
      if(paper<w*(end-start)*.68||right-left<w*.55||last-first<w*.25||first===start||last>=end-2)return keep;
      const box=[left/w,first/h,(right-left+1)/w,(last-first+1)/h];
      if(before.some(r=>FerryDialogue.coverage(r.box,box)<.64))return keep;
      return [{text:title,box,ink:[box],lang:"ko",paddle:true,cropped:true,confidence:.95,effect:"title"}];
    }

    // A brush-lettered title may yield just its final syllable. Confirm a
    // separate, broad mark on plain paper above the writer/artist credits,
    // and use the series name supplied by the chapter instead of that fragment.
    function titleCard(img,regions){
      // Logos split over two strips cannot be safely erased. Use the clear
      // space between an artist credit and the matching episode heading.
      const byline=regions.find(r=>r.box[1]<.16&&/^그림.+각색.+원작/u.test(r.text));
      const series=page.publisherTitle?.match(/^(.{2,80}?)\s+[-–|]\s*(\d+)\s*화/u);
      if(byline&&series&&/[가-힣]/u.test(series[1])){
        const heading=regions.find(r=>r.text.replace(/\s/gu,"")==="제"+series[2]+"화");
        const w=img.naturalWidth,h=img.naturalHeight;
        const top=Math.ceil((byline.box[1]+byline.box[3])*h+w*.03);
        const gap=Math.floor(heading?.box[1]*h-w*.03)-top;
        if(gap>w*.07&&gap<w*.4){
          const strip=document.createElement("canvas");
          strip.width=w;strip.height=gap;
          const ctx=strip.getContext("2d");
          ctx.drawImage(img,0,-top);
          const paper=ctx.getImageData(0,0,w,gap).data;
          if(paper.every(v=>v>235)){
            const box=[.1,top/h,.8,gap/h];
            regions.splice(regions.indexOf(heading),0,{text:series[1],box,ink:[box],lang:"ko",
              paddle:true,cropped:true,confidence:1,effect:"title",caption:true});
          }
        }
      }
      const credits=regions.find(r=>/^글\s*[|｜]?\s*[가-힣]{2,6}\s*그림/u.test(r.text));
      if(!credits)return;
      const above=regions.filter(r=>r.box[1]<credits.box[1]&&r.box[3]>credits.box[3]);
      if(above.length!==1)return;
      const partial=above[0];
      const title=page.title.match(/^(.+?)\s+(?:raw\s+)?(?:chapter|episode)\s*[\d.]+/iu)?.[1];
      if(!title||title.length>80||partial.text.length>4)return;
      const w=img.naturalWidth,h=img.naturalHeight;
      const bottom=Math.floor(credits.box[1]*h)-6,top=Math.max(0,bottom-w);
      if(bottom-top<w*.4)return;
      const canvas=document.createElement("canvas");
      canvas.width=w;canvas.height=bottom-top;
      const ctx=canvas.getContext("2d");
      ctx.drawImage(img,0,-top);
      const pixels=ctx.getImageData(0,0,w,canvas.height).data;
      canvas.width=canvas.height=1;
      let left=w,right=0,start=bottom,end=top,paper=0;
      for(let y=top;y<bottom;y++)for(let x=0;x<w;x++){
        const i=((y-top)*w+x)*4;
        if(Math.min(pixels[i],pixels[i+1],pixels[i+2])>235)paper++;
        if(Math.max(pixels[i],pixels[i+1],pixels[i+2])>120)continue;
        left=Math.min(left,x);right=Math.max(right,x);start=Math.min(start,y);end=Math.max(end,y);
      }
      if(paper<w*(bottom-top)*.72||right-left<w*.6||end-start<w*.24||left<5||right>w-6||start<=top||end>=bottom-1)return;
      const box=[left/w,start/h,(right-left+1)/w,(end-start+1)/h];
      if(FerryDialogue.coverage(box,partial.box)<.7)return;
      Object.assign(partial,{text:title,lang:detect(title,"en"),box,ink:[box],effect:"title"});
    }

    // A short handwritten exchange sometimes survives segmentation but
    // loses a whole line in the shared OCR sheet. Read one bounded block
    // from the original pixels. Never invent a rectangle from the transcript.
    async function readSingleBlock(img,rows,expected){
      if(rows.promotion||rows.length>1||rows[0]?.confidence>=.72||!rows.evidence)return;
      const groups=rows.evidence.filter(group=>group.length>=2&&group.length<=4&&
        group.every(([,,w,h])=>w*img.naturalWidth>=h*img.naturalHeight*2));
      if(groups.length!==1)return;
      const ink=groups[0],left=Math.min(...ink.map(r=>r[0])),top=Math.min(...ink.map(r=>r[1]));
      const width=Math.max(...ink.map(r=>r[0]+r[2]))-left,height=Math.max(...ink.map(r=>r[1]+r[3]))-top;
      const box=[left,top,width,height];
      if(rows[0]&&(!rows[0].box||FerryDialogue.coverage(rows[0].box,box)<.8))return;
      const W=img.naturalWidth,H=img.naturalHeight,unit=height*H/ink.length;
      const pad=unit*.6,scale=48/unit,w=width*W+pad*2,h=height*H+pad*2;
      if(unit<7||unit>84||w*scale>1280||h*scale>320||left*W<pad||top*H<pad||
        (left+width)*W+pad>W||(top+height)*H+pad>H)return;
      const canvas=document.createElement("canvas");
      canvas.width=Math.ceil(w*scale);canvas.height=Math.ceil(h*scale);
      const ctx=canvas.getContext("2d");
      ctx.drawImage(img,left*W-pad,top*H-pad,w,h,0,0,canvas.width,canvas.height);
      const worker=await workerFor("en",false,false);check();
      const {data}=await timed(worker.recognize(canvas,{tessedit_pageseg_mode:"6"},{text:true}),12000,"Block recognition timed out.");
      check();
      const text=data.text.trim(),fold=s=>s.toLowerCase().replace(/[^a-z0-9]/g,"");
      if(!(data.confidence>=70)||text.split(/\r?\n/).length!==ink.length)return;
      // A detached vertical pen stroke can be read as a bar or numeral.
      // Only resolve it if every other letter agrees with the publisher.
      const strokes=s=>fold(s.replace(/[il1¡|]/giu,"i"));
      const sameStrokes=!/\d/.test(expected)&&strokes(expected).replace(/i/g,"").length>=12&&
        strokes(text)===strokes(expected);
      if(!sameStrokes&&fold(text)!==fold(expected)&&!closeReading(fold(expected),fold(text)))return;
      rows.splice(0,rows.length,{text:expected,lang:"en",confidence:data.confidence/100,box,ink});
      rows.review=checkLineCoverage(rows,rows.evidence);
    }
    // A separate recognizer gets just the weak lines. Packing the crops
    // amortizes the ML Kit bridge and retains source coordinates. Never
    // let a whole-page native result displace a confirmed Paddle line.
    async function nativeGaps(img,boxes){
      if(!device.nativeOCR||!boxes?.length)return [];
      const W=img.naturalWidth,H=img.naturalHeight;
      const crops=[];
      for(const [x,y,w,h] of boxes.slice(0,6)){
        const a=w*W,b=h*H;
        if(a<10||b<7||b>150||a>14*b||x<0||y<0||x+w>1.001||y+h>1.001)continue;
        const scale=Math.min(4,960/a,72/b);
        crops.push({x,y,w,h,dx:Math.round(a*scale),dy:Math.round(b*scale)});
      }
      if(!crops.length)return [];
      const c=document.createElement("canvas");
      c.width=64+Math.max(...crops.map(crop=>crop.dx));c.height=128*crops.length;
      const ctx=c.getContext("2d");
      ctx.fillStyle="#fff";ctx.fillRect(0,0,c.width,c.height);
      for(const [i,{x,y,w,h,dx,dy}] of crops.entries())
        ctx.drawImage(img,x*W,y*H,w*W,h*H,32,i*128+24,dx,dy);
      const image=c.toDataURL("image/png").split(",")[1];
      const result=await device.call("vision",{script:"ko",image});check();
      const hits=[];
      for(const row of result.lines||[]){
        if(!(row.confidence>=.87)||!/^\s*[가-힣][가-힣\s]{1,24}[.!?…]*\s*$/u.test(row.text))continue;
        const [l,t,a,b]=row.box,slot=Math.floor((t+b/2)*c.height/128),crop=crops[slot];
        if(!crop||l*c.width<27||t*c.height<slot*128+18||(l+a)*c.width>crop.dx+37||
          (t+b)*c.height>slot*128+crop.dy+30||a*c.width<crop.dx*.65||b*c.height<crop.dy*.38)continue;
        hits.push({text:row.text.trim(),confidence:row.confidence,box:[crop.x,crop.y,crop.w,crop.h]});
      }
      return hits;
    }
    async function scanPanel(img,language,detailed,probeRaw){
      if((language==="ko"||probeRaw)&&paddle){
        const rows=await paddle.read(img,detailed);check();
        if(rows&&(language==="ko"||rows.some(r=>r.confidence>=.82&&/[가-힣]{3}/u.test(r.text)||
            r.confidence>=.94&&(r.display||r.isolated||r.graphic?.single)))){
          if(page.comic){
            const banner=FerryDialogue.promotionHeader(rows,img.naturalWidth,img.naturalHeight);
            if(banner){
              const edge=Math.max(promotionEdge(img,banner),banner);
              const kept=FerryPaddle.regions(rows.filter(r=>r.box[1]>=edge),img.naturalWidth,img.naturalHeight);
              kept.promotionTop=edge;
              return kept;
            }
            if(!page.local&&img.naturalHeight<img.naturalWidth&&
              (FerryDialogue.promotion(rows.map(r=>r.text).join(" "))||
              rows.some(r=>/^MANGA$/i.test(r.text))&&rows.some(r=>/MANH[UW]A/i.test(r.text)))){
              const skip=[];skip.promotion=true;return skip;
            }
          }
          const cover=illustratedTitle(img,rows);
          if(cover)return cover;
          let reading=rows,result=FerryPaddle.regions(rows,img.naturalWidth,img.naturalHeight);
          const focus=result.focus||result.uncertain;
          if((result.review||result.rescan)&&paddle.canRefine?.(img,focus)!==false){
            const retry=await paddle.read(img,!detailed,focus);check();
            if(retry){
              reading=FerryPaddle.reconcile(rows,retry);
              result=FerryPaddle.regions(reading,img.naturalWidth,img.naturalHeight);
              result.refined=true;
            }
          }
          if(result.review&&result.uncertain?.length&&device.nativeOCR){
            const hits=await nativeGaps(img,result.uncertain).catch(()=>[]);
            check();
            if(hits.length){
              result=FerryPaddle.regions(FerryPaddle.reconcile(reading,hits),img.naturalWidth,img.naturalHeight);
              result.refined=true;
            }
          }
          if(result.length){
            titleCard(img,result);
            // A raw chapter may already have English or Spanish dialogue
            // beside a Korean sound. Keep those complete lines in the
            // original script instead of classifying the whole page as Korean.
            if(probeRaw&&result.some(r=>r.display||r.isolated||r.graphic?.single)){
              const latin=rows.filter(r=>!r.effect&&r.confidence>=.86&&!hangul.test(r.text)&&
                /\p{Script=Latin}{2}/u.test(r.text)&&!result.some(other=>FerryDialogue.coverage(r.box,other.box)>.35));
              if(latin.length){
                result.push(...FerryDialogue.finish(latin,img.naturalWidth,img.naturalHeight,detect,language));
                result.sort((a,b)=>a.box[1]-b.box[1]||a.box[0]-b.box[0]);
              }
            }
            if(rows.some(r=>/[(（][)）]/u.test(r.text)||/^[(（][^가-힣]{0,4}[)）]$/u.test(r.text))){
              const secondary=await recognize(img,language,false,detailed).catch(()=>[]);
              for(const region of result){
                const match=secondary.find(r=>!r.incomplete&&/\p{Script=Han}/u.test(r.text)&&
                  FerryDialogue.coverage(r.box,region.box)>.65);
                if(match)Object.assign(region,match,{paddle:false});
                else region.text=region.text.replace(/[(（][)）]/gu,"");
              }
            }
            return result;
          }
          if(result.signature||!rows.some(r=>r.text)&&!result.review)return result;
        }
      }
      if(device.nativeOCR&&page.comic&&(language==="es"||bilingual(language)&&!panelVotes.en)){
        // Use the same Spanish-first packs and inverted crops as the web reader.
        try{
          const shared=await recognize(img,language,false,detailed,true);
          if(!shared.review&&(shared.length||!detailed))return shared;
          const native=await recognize(img,language,false,detailed).catch(()=>null);
          check();
          if(!native?.length)return shared;
          // Only recover missing baselines. Counting native fragments as
          // extra bubbles can replace an intact speech with a split reading.
          const extra=native.readings.filter(row=>row.confidence>=.72&&
            !shared.readings.some(prior=>prior.confidence>=.55&&FerryDialogue.coverage(prior.box,row.box)>.55));
          if(!extra.length)return shared;
          const promotionTop=Math.max(shared.promotionTop||0,native.promotionTop||0);
          const readings=[...shared.readings,...extra].filter(row=>row.box[1]>=promotionTop);
          const merged=FerryDialogue.finish(readings,img.naturalWidth,img.naturalHeight,detect,language,forced);
          merged.promotionTop=promotionTop;
          merged.evidence=shared.evidence;
          merged.readings=readings;
          merged.review=checkLineCoverage(merged,merged.evidence);
          return merged;
        }catch{check();}
      }
      return recognize(img,language,false,detailed);
    }

    // Both halves of a split balloon are content-addressed. A preloaded
    // neighbor is also the next page to be processed; hash its bytes once.
    const digests=new WeakMap();
    function imageDigest(blob){
      if(!crypto.subtle)return "";
      if(!digests.has(blob))digests.set(blob,(async()=>{
        const h=new Uint8Array(await crypto.subtle.digest("SHA-256",await blob.arrayBuffer()));
        return Array.from(h,v=>v.toString(16).padStart(2,"0")).join("");
      })());
      return digests.get(blob);
    }
    async function joinBoundary(i,p,blob,detailed,saved){
      const next=page.items[i+1],width=p.width;
      if(!page.comic||!blob||!pending.has(i+1)||next?.type!=="image"||next.promotion||p.promotion||
        next.layout?.gap>.012||Math.abs((next.layout?.width??1)-(p.layout?.width??1))>.002||
        Math.abs((next.layout?.offset??0)-(p.layout?.offset??0))>.002||
        width<240||width>1800||p.height<width||typeof FerryLettering==="undefined")return;
      if(saved&&saved.input===JSON.stringify(p.regions.map(r=>r.box))){
        fetchPanel(i+1);
        const other=await fetches.get(i+1);
        if(other&&saved.next&&saved.next===await imageDigest(other)){
          check();
          p.regions=p.regions.filter((_,index)=>!saved.removed.includes(index)).concat(copyRegions(saved.added));
          return;
        }
      }
      const depth=Math.min(440,Math.round(width*.55));
      const strip=document.createElement("canvas");
      strip.width=strip.naturalWidth=width;strip.height=strip.naturalHeight=2*depth;strip.complete=true;
      const ctx=strip.getContext("2d",{willReadFrequently:true});
      const draw=async(data,top)=>{
        const src=URL.createObjectURL(data);
        try{
          const img=await bitmap(src);check();
          if(img.naturalWidth!==width)return 0;
          const rows=Math.min(depth,img.naturalHeight);
          ctx.drawImage(img,0,top?img.naturalHeight-rows:0,width,rows,0,top?depth-rows:depth,width,rows);
          return img.naturalHeight;
        }finally{URL.revokeObjectURL(src);}
      };
      if(!await draw(blob,true))return;
      // Check the continuation even on shaded paper when a line ends at the cut.
      const nearEdge=paddle&&p.regions.some(r=>r.paddle&&(1-r.box[1]-r.box[3])*p.height<width*.09);
      const edge=ctx.getImageData(0,depth-1,width,1).data;
      let paper=0,black=0,highlights=0,bright=false;
      for(let j=0;j<edge.length;j+=4){
        const shade=Math.min(edge[j],edge[j+1],edge[j+2]);
        if(shade>235)paper++;
        if(shade>180&&!bright)highlights++;
        bright=shade>180;
        if(Math.max(edge[j],edge[j+1],edge[j+2])<20)black++;
      }
      // Outlined effects can cross dark art or the white margin above it.
      const continuation=p.regions.some(r=>r.graphic?.single);
      const rimmed=paddle&&highlights>=3&&(paper>width*.03||continuation)&&black>0;
      const illustrated=typeof FerryEffects!=="undefined"&&(highlights>=4&&paper<width*.24||rimmed);
      if(!nearEdge&&!illustrated&&Math.max(paper,black)<width*.24)return;
      fetchPanel(i+1);
      const other=await fetches.get(i+1);
      if(!other)return;
      const nextHeight=await draw(other,false);
      if(!nextHeight)return;
      const data=ctx.getImageData(0,0,width,depth*2).data;
      const crosses=(y,h)=>y<depth-3&&y+h>depth+3;
      let joinedLines;
      if(illustrated){
        if(paddle&&FerryEffects.crossesBrush(data,width,depth*2))joinedLines=await paddle.read(strip,detailed);
        let effects=[];
        if(joinedLines)effects=joinedLines.filter(r=>r.effect==="illustrated");
        else effects=await FerryEffects.detect(data,width,depth*2).catch(()=>[]);
        check();
        for(const row of effects){
          const topEdge=row.box[1]*depth*2,bottomEdge=topEdge+row.box[3]*depth*2;
          // A tall outlined effect can end exactly at the cut. In that case
          // the full-panel scan rejects its last stroke as part of the border.
          const touches=row.graphic?.single&&topEdge<depth-3&&Math.abs(bottomEdge-depth)<=3;
          if(!touches&&!crosses(topEdge,row.box[3]*depth*2))continue;
          const frame=FerryLettering.effectSeam(ctx,width,depth*2,row);
          if(!frame)continue;
          const {left,top,w,h,strokes}=frame,upper=depth-top,lower=h-upper;
          if(upper<1||lower<1||lower>nextHeight)continue;
          const box=[left/width,1-upper/p.height,w/width,upper/p.height];
          const nextBox=[left/width,0,w/width,lower/nextHeight];
          const seam={height:h,upper,nextBox,nextHeight,width,strokes};
          if(row.graphic?.kind==="brush")seam.inkOffset=[Math.round(row.box[0]*width)-left,Math.round(row.box[1]*depth*2)-top];
          if(p.regions.some(r=>FerryDialogue.coverage(r.box,box)>.15&&r.confidence>.85))continue;
          p.regions=p.regions.filter(r=>FerryDialogue.coverage(r.box,box)<.46);
          p.regions.push({...row,lang:"ko",paddle:true,cropped:true,box,ink:[box],seam});
        }
      }
      // A boundary can graze only the first two pixels of a letter.
      // Use the detected ink as a proposal and verify it with a joined scan.
      const boundaryLine=([,y,,h])=>y<=depth+2&&y+h>=depth-2;
      const spots=FerryPanels.spots(data,width,depth*2,false,true).filter(s=>s.lines.some(boundaryLine));
      if(black>=width*.24)spots.push(...FerryPanels.spots(data,width,depth*2,true,true)
        .filter(s=>s.clearMargin&&s.lines.some(boundaryLine)));
      if(paddle&&(nearEdge||spots.length)){
        const lines=joinedLines||await paddle.read(strip,detailed);check();
        let placed=false;
        for(const row of FerryPaddle.regions(lines||[],width,depth*2)){
          if(row.confidence<.74||row.effect)continue;
          const lowerExtent=(row.box[1]+row.box[3]-.5)*depth*2;
          // A complete last line can end right at the cut. In that case
          // only its repair margin needs pixels from the next image.
          const atCut=Math.abs(lowerExtent)<=3&&p.regions.find(r=>r.paddle&&
            (1-r.box[1]-r.box[3])*p.height<1&&FerryDialogue.equivalent(r.text,row.text)&&
            Math.abs(r.box[0]-row.box[0])<.025&&Math.abs(r.box[2]-row.box[2])<.05);
          if(!atCut&&(!crosses(row.box[1]*depth*2,row.box[3]*depth*2)||
            lowerExtent<Math.min(14,row.ink.at(-1)[3]*depth*.34)))continue;
          const frame=FerryLettering.printedSeam(ctx,width,depth*2,row);
          if(!frame)continue;
          const {left,top,w,h,inset,paper,foreground,mask}=frame;
          const upper=depth-top,lower=h-upper;
          if(lower<1||lower>nextHeight||upper<1)continue;
          const box=[left/width,1-upper/p.height,w/width,upper/p.height];
          const nextBox=[left/width,0,w/width,lower/nextHeight];
          const seam={height:h,upper,nextBox,nextHeight,width,inset,paper,foreground,mask};
          p.regions=p.regions.filter(r=>FerryDialogue.coverage(r.box,box)<.46);
          const text=(atCut?.text||row.text).replace(/[(（][)）]/gu,"");
          p.regions.push({...row,text,box,ink:[box],seam});
          placed=true;
        }
        if(placed)return;
      }
      if(!spots.some(s=>!s.inverted))return;
      const joined=await recognize(strip,"ko",false,detailed,true);
      for(const row of joined){
        if(row.incomplete||row.confidence<.7||!row.ink.some(([,y,,h])=>crosses(y*depth*2,h*depth*2)))continue;
        const ink=row.ink.map(([x,y,w,h])=>[x*width,y*depth*2,w*width,h*depth*2]);
        const match=spots.find(spot=>
          !FerryPanels.missingLines(spot.lines,ink).length&&!FerryPanels.missingLines(ink,spot.lines).length);
        if(!match)continue;
        const frame=FerryLettering.seamFrame(data,width,depth*2,match.lines)||
          FerryLettering.seamFrame(data,width,depth*2,ink.map(line=>line.map(Math.round)));
        if(!frame)continue;
        const {left,top,w:frameWidth,h:frameHeight,inset}=frame;
        const x=left/width,w=frameWidth/width,upper=depth-top,lower=frameHeight-upper;
        if(upper<3||lower<3||lower>nextHeight)continue;
        const box=[x,1-upper/p.height,w,upper/p.height],nextBox=[x,0,w,lower/nextHeight];
        const seam={height:frameHeight,upper,nextBox,nextHeight,width,inset};
        p.regions=p.regions.filter(r=>FerryDialogue.coverage(r.box,box)<.5);
        p.regions.push({...row,box,ink:[box],seam});
      }
    }

    try{
      while(pending.size){
        check();const i=pick(),original=page.items[i],p={...original},raw=p.originalURL;pending.delete(i);done++;
        let retainedBlob,ocrIssue="A panel image could not be loaded.";
        progress("Recognizing panels",done-1,panels);hooks.start?.(i);
        const inferred=page.artLanguages.find(c=>panelVotes[c]>=2&&artCounts[c]>=12)||
          ["ko","es"].find(c=>artCounts[c]>=34&&panelVotes[c]===1)||firstScript;
        const known=forced||p.hint||inferred;
        const l=known||p.siteHint||hint||"und",detailed=options.ocrDetail==="detailed"||!!p.ocrReview;
        // Later panels can switch languages after a cover or a translated introduction.
        const samplePanel=done<=3||done%4===0||possibleRaw;
        const spanishChapter=inferred==="es"&&!possibleRaw;
        const publishedScript=!possibleRaw&&!!artworkHint(raw);
        const probe=!forced&&!publishedScript&&!spanishChapter&&alternative&&!["ko","ja","zh","hi"].includes(known||"")&&samplePanel;
        const apple=appleVision(p),rawProbe=possibleRaw&&!known&&bilingual(l);
        const single=l==="en"&&p.hint==="en"&&p.transcript?.length===1&&p.transcript[0]&&!p.transcript[0].sound&&
          /^[\p{Script=Latin}\p{P}\p{Zs}\d]{12,192}$/u.test(p.transcript[0].text)?p.transcript[0].text:"";
        // Publishers rotate image URLs. Key local OCR by the actual bytes
        // while keeping the model and all interpretation inputs separate.
        // Remote Apple Vision alone needs the URL before it has a digest.
        const keyFor=(id,detail=detailed)=>JSON.stringify([recognitionVersion,detail,id,forced,l,probe,rawProbe,publishedScript,
          apple?"vision":device.nativeOCR?"mlkit":"tesseract",page.comic,page.local,page.publisherTitle||page.title,single]);
        try{
          fetchPanel(i);const bytes=fetches.get(i);fetches.delete(i);
          if(fetches.size<1)fetchPanel(pick());
          let digest="",cacheable=true,old,cacheKey;
          const cached=async id=>{
            cacheKey=keyFor(id);
            return original.ocrReview?null:(await FerryData.read("recognition",[cacheKey]))[0];
          };
          const panelImage=async item=>{
            const response=await fetch(item.src,{signal:abort.signal});if(!response.ok)throw Error("Image unavailable.");
            return response.blob();
          };
          if(apple){
            old=await cached(raw);check();
            const r=await device.call("ocr",{url:raw,page:page.url,hint:l,knownHash:old?.digest||""});check();digest=r.digest||"";
            ocrIssue="A panel could not be recognized.";
            if(r.cached&&old)Object.assign(p,old.panel,{regions:copyRegions(old.panel.regions)});
            else{
              if(!Array.isArray(r.regions))throw Error("Image unavailable.");
              p.width=r.width;p.height=r.height;
              p.promotion=page.comic&&p.height<p.width&&FerryDialogue.promotion(r.regions.map(row=>row.text).join(" "));
              const start=page.comic?FerryDialogue.promotionHeader(r.regions,p.width,p.height):0;
              if(start){
                let src;
                try{src=URL.createObjectURL(await panelImage(p));p.promotionTop=promotionEdge(await bitmap(src),start);}
                catch(e){check();}finally{if(src)URL.revokeObjectURL(src);}
              }
              p.regions=p.promotion?[]:FerryDialogue.finish(r.regions.filter(r=>r.box[1]>=(p.promotionTop||0)),p.width,p.height,detect,l,forced);
              if(!p.promotion&&(l==="ko"||probe&&p.regions.length===0)&&!p.regions.some(r=>r.lang==="ko"&&r.confidence>=.70)){
                probes++;
                const b=await panelImage(p),src=URL.createObjectURL(b);
                try{
                  const korean=await recognize(await bitmap(src),"ko");
                  p.regions=l==="ko"&&korean.length?korean:mergeScripts(p.regions,korean);
                  if(l==="ko"||korean.length)p.ocrReview=checkLineCoverage(p.regions,korean.evidence,korean.uncertain);
                }catch(e){check();}finally{URL.revokeObjectURL(src);}
              }
            }
          }else{
            const blob=await timed(bytes,45000,"Panel download timed out.");check();
            digest=await imageDigest(blob);
            if(digest)old=await cached(digest);
            check();
            if(digest&&old?.digest===digest)Object.assign(p,old.panel,{regions:copyRegions(old.panel.regions)});
            else{
              const src=URL.createObjectURL(blob);
              try{
                const img=await bitmap(src);check();p.width=img.naturalWidth;p.height=img.naturalHeight;
                ocrIssue="A panel could not be recognized.";
                if(p.width>=68&&p.height>=38){
                  p.regions=await scanPanel(img,l,detailed,rawProbe);
                  if(single){
                    await readSingleBlock(img,p.regions,single).catch(()=>{});
                    check();
                  }
                  p.promotion=!!p.regions.promotion;
                  p.promotionTop=p.regions.promotionTop||0;
                  if(!p.promotion&&!p.regions.blank&&!p.regions.length&&l==="ja")p.regions=await recognize(img,"ja",true,detailed);
                  let evidence=p.regions.evidence||[],uncertain=p.regions.uncertain||[];
                  if(!p.promotion&&l==="ko"&&p.regions.usedNative&&(p.regions.review||!p.regions.some(r=>r.lang==="ko")&&
                    (samplePanel||p.regions.length||p.height>p.width*1.2))){
                    probes++;
                    const retry=await recognize(img,"ko",false,false,true).catch(()=>[]);
                    if(retry.readings?.length){
                      p.regions=FerryDialogue.finish([...p.regions.readings,...retry.readings],p.width,p.height,detect,l,forced);
                    }
                    evidence.push(...(retry.evidence||[]));uncertain.push(...(retry.uncertain||[]));
                  }else if(!publishedScript&&!p.promotion&&!p.promotionTop&&!p.regions.signature&&!p.regions.blank&&(probe&&!p.regions.some(r=>r.paddle)||alternative&&!forced&&!p.regions.length&&(!spanishChapter||samplePanel))&&p.height>=100&&(device.nativeOCR||samplePanel)&&
                    (possibleRaw||!completeEnglish(p.regions,evidence))&&
                    !FerryDialogue.spanishPanel(p.regions)&&(done<=3||done%4===0||!p.regions.some(r=>r.lang==="es"&&r.confidence>=.83&&r.text.split(/\s+/u).length>=4))){
                    probes++;
                    const candidate=await recognize(img,"ko",false,false).catch(()=>[]);
                    check();p.regions=mergeScripts(p.regions,candidate);
                    if(candidate.some(r=>r.lang==="ko")){
                      evidence.push(...(candidate.evidence||[]));uncertain.push(...(candidate.uncertain||[]));
                    }
                    // Weak Latin fragments from a column of kana are not a script identification.
                    const ambiguous=p.regions.every(row=>row.confidence<.72&&(row.lang==="und"||row.lang==="en"));
                    // Long vertical-scroll chapters are not evidence of a
                    // particular script. Require a real baseline before
                    // downloading a second script model for a tall strip.
                    const hasLine=evidence.some(lines=>lines.some(([,,w,h])=>h*p.height>=9&&w*p.width>2.6*h*p.height));
                    if(ambiguous&&probes<=2&&(p.height<p.width*1.8||hasLine&&p.height<=p.width*8)){
                      let scan=await recognize(img,"ja",false,false).catch(()=>[]);
                      let readings=scan.filter(row=>row.lang==="ja"&&row.confidence>=.72&&/[\u3040-\u30ff]/u.test(row.text));
                      if(!readings.length){
                        scan=await recognize(img,"zh",false,false).catch(()=>[]);
                        readings=scan.filter(row=>row.lang==="zh"&&row.confidence>=.72&&
                          /\p{Script=Han}{2}/u.test(row.text)&&!/[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u.test(row.text));
                      }
                      if(readings.length){
                        p.regions=readings;
                        evidence=scan.evidence||[];
                        uncertain=scan.uncertain||[];
                      }
                    }
                  }
                  p.refined=!!p.regions.refined;
                  p.ocrReview=p.regions.review||checkLineCoverage(p.regions,evidence,uncertain)||p.regions.some(r=>
                    r.lang==="ko"&&/\d[)）]/u.test(r.text)&&!/[（(]/u.test(r.text));
                }
                cacheable=!failedCodes.size&&!failedDetail.size;
              }finally{URL.revokeObjectURL(src);}
            }retainedBlob=blob;
          }
          const visibleLines=p.regions.evidence,uncertainLines=p.regions.uncertain;
          if(p.regions.readings)p.regions=p.regions.slice();
          check();if(forced)p.regions=p.regions.map(r=>({...r,lang:forced}));
          const hit=digest&&digest===old?.digest;
          let record=cacheable&&!p.ocrReview&&digest&&!hit?{digest,
            panel:{width:p.width,height:p.height,regions:copyRegions(p.regions),ocrReview:false,promotion:!!p.promotion,promotionTop:p.promotionTop||0}}:null;
          if((l==="ko"||p.regions.some(r=>r.paddle))&&page.comic){
            const previous=page.items[i-1]?.regions?.filter(r=>r.seam&&r.seam.nextHeight===p.height);
            if(previous?.length)p.regions=p.regions.filter(r=>!previous.some(prior=>FerryDialogue.coverage(prior.seam.nextBox,r.box)>=.5));
            const before=p.regions.slice(),saved=hit&&old.edge;
            try{
              await joinBoundary(i,p,retainedBlob,detailed,saved);
              // Never cache a failed/empty seam scan. Keep the unjoined
              // reading intact for the same image next to different art.
              if((record||hit)&&p.regions.some(r=>r.seam)&&fetches.has(i+1)){
                const next=await imageDigest(await fetches.get(i+1));
                const input=JSON.stringify(before.map(r=>r.box));
                if(next&&(next!==saved?.next||input!==saved?.input)){
                  const removed=before.flatMap((r,n)=>p.regions.includes(r)?[]:[n]);
                  const added=copyRegions(p.regions.filter(r=>r.seam));
                  record={...(record||old),edge:{next,input,removed,added}};
                }
              }
            }catch{check();}
            if(p.ocrReview&&(visibleLines||uncertainLines)&&(previous?.length||p.regions.some(r=>r.seam))){
              const extra=(previous||[]).map(r=>({ink:[r.seam.nextBox]}));
              p.ocrReview=checkLineCoverage([...p.regions,...extra],visibleLines,uncertainLines);
            }
          }
          check();
          if(record){
            const entries=[[cacheKey,record]];
            // Reuse a successful repair on the same image bytes next time.
            // Never promote an incomplete scan or overwrite accepted words.
            if(original.detailedRetry&&digest&&digest===original.digest&&!p.ocrReview&&
              !p.promotion&&p.regions.length&&p.regions.every(r=>!r.incomplete&&r.confidence>=.73)&&
              (original.regions||[]).every(r=>r.incomplete||!r.edited&&p.regions.some(next=>
                next.text===r.text&&r.box&&next.box&&FerryDialogue.coverage(next.box,r.box)>.8))){
              entries.push([keyFor(digest,false),record]);
            }
            await FerryData.write("recognition",entries);
          }
          if(!p.promotion&&p.transcript&&(!forced||forced===p.hint))
            p.regions=reconcileTranscript(p.regions,p.transcript,p.hint||l);
          const {width,height,regions,ocrReview,promotion,promotionTop}=p;
          // A detailed rescan can move a box by a few pixels. Reuse accepted
          // replies only for the same source image, text and location.
          if(original.detailedRetry&&digest&&original.digest===digest){
            for(const line of regions){
              if(line.incomplete||!line.box)continue;
              const prior=original.regions?.find(r=>r.text===line.text&&r.lang===line.lang&&r.box&&
                r.translated&&!r.edited&&!r.translationIssue&&FerryDialogue.coverage(r.box,line.box)>.8);
              if(prior)Object.assign(line,{translated:prior.translated,translationProvider:prior.translationProvider,
                translationModel:prior.translationModel});
            }
          }
          Object.assign(original,{width,height,regions,ocrReview,promotion,promotionTop,digest,ocr:"ready"});
          // The alternative detector and focused retry have already run on
          // these exact bytes. Do not repeat both passes at chapter end.
          if(p.refined&&ocrReview)original.scanRefined=true;
          else delete original.scanRefined;
          delete original.ocrIssue;
          if(retainedBlob)hooks.blob?.(i,retainedBlob);
          vote(regions);languages();
        }catch(e){check();Object.assign(original,{ocr:"failed",ocrIssue});missed++;}
        hooks.ready?.(i);progress("Recognizing panels",done,panels);
      }
    }finally{
      paddle?.close(active()&&!stopped);
      abort.abort();if(worker){
        if(active()&&!stopped){if(parked)parked.worker.terminate();clearTimeout(parkTimer);parked={worker,workerKey,blobs};parkTimer=setTimeout(()=>{parked?.worker.terminate();parked=null;},45000);}
        else await worker.terminate();
      }
    }
    check();if(missed)note(missed+" "+(missed===1?"image could":"images could")+" not be recognized. You can retry individual panels.");
    languages();return page;
  }
  window.FerryLanguage={describe,analyze,detect,base,media,mergeScripts,reconcileTranscript,recognitionVersion};
})();
