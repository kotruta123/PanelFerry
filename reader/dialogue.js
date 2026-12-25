/* Convert OCR fragments into complete, individually positioned speech regions. */
const FerryDialogue=(()=>{
  const shortWords=new Set("no sí si yes oui ja nein da nu não nao sim ok non hey eh ah oh hi hola why qué que va go ou ya moi toi yo tú tu me mi el la uh 还 不要 何 は い え うん いや 응 네 아니 왜 뭐 어 예 아 야 아냐 아님 오 अरे да нет ах ой ну эх ок ага 嗯 啊 呃 喔".split(" "));
  const croppedLatinWords=new Set("in it is if to of or be he we us am an as at by do so up on es de del un una al por te se lo le las los".split(" "));
  const singleLatinWords=new Set("i a y o à e".split(" "));
  const spanishShort=new Set("me mi te ti tu yo tú él el la lo le se sí si no qué que".split(" "));
  const shortReactions=new Set("huh yep yup nah ow wow ugh hmm shh sh ay uy ey bah ajá uf".split(" "));
  const east=/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u;
  const normalize=s=>String(s||"").normalize("NFC").replace(/[\p{Cc}]/gu," ").replace(/\s+/gu," ").trim();
  // Saved phrases are immutable snapshots for a translation job. Index once
  // per target; punctuation and case are meaningful ("US" is not "us").
  const phraseIndexes=new WeakMap();
  function savedLookup(phrases,to){
    if(!Array.isArray(phrases)||!phrases.length||!to)return;
    const cached=phraseIndexes.get(phrases);
    if(cached?.target===to)return cached.lookup;
    const byText=new Map();
    for(const entry of phrases){
      if(entry?.target!==to||typeof entry.source!=="string"||typeof entry.translation!=="string"||!entry.translation.trim())continue;
      const source=entry.source.normalize("NFC").replace(/\s+/gu," ").trim(),lang=entry.sourceLang||"";
      if(!source)continue;
      if(!byText.has(source))byText.set(source,new Map());
      const variants=byText.get(source);
      if(!variants.has(lang))variants.set(lang,entry.translation);
    }
    const variants=text=>typeof text==="string"?byText.get(text.normalize("NFC").replace(/\s+/gu," ").trim()):undefined;
    const lookup=byText.size?function(text,from){
      const forms=variants(text);
      if(!forms)return;
      return forms.get(from)||(from?.includes("-")&&forms.get(from.split("-")[0]))||forms.get("");
    }:undefined;
    // Future OCR rows may not yet have a reliable language. Exclude a
    // dictionary match from online context before trying to infer its sense.
    if(lookup)lookup.has=text=>!!variants(text);
    phraseIndexes.set(phrases,{target:to,lookup});
    return lookup;
  }
  const key=s=>normalize(s).toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu,"");
  function clean(s,lang){
    let result=normalize(s).replace(/(?:\.(?: *\.)* *)?…+(?: *\.)*|\.(?: *\.){2,}/gu,"…")
      .replace(/\s*([,.!?:;…])/gu,"$1").replace(/…(?=[\p{L}¡¿])/gu,"… ");
    if(lang==="en"||lang==="es")result=result.replace(/^(?:[•·]|«(?!.*»))\.{2}\s*(?=[¿¡\p{L}])/u,"… ");
    // A stroke at the edge of a balloon can precede a kana interjection.
    // Avoid changing file paths, paired slashes, ratios and technical prose.
    if(lang==="ja")result=result.replace(/^[/／]\s*(?=(?:あら|あれ|ええ|おや|あの|ねえ)[、!?！？][^/／]+$)/u,"");
    if(lang==="en")result=result.replace(/^\|(?=\s+(?:am|was|do|did|have|had|can|will|would|should|could)(?:n['’]t)?\b)/iu,"I");
    if(lang==="ja"||lang==="zh"||lang?.startsWith("zh-")){
      result=result.replace(/([\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}ー])\s+(?=[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}ー。！？、，])/gu,"$1");
    }
    if(lang==="es"){
      result=result.replace(/\bse[nñ]or(?:es|as?|itas?)?\b/giu,word=>word.replace("N","Ñ").replace("n","ñ"));
      // A detached accent or decoration may be read as a full stop between
      // a short Spanish function word and its continuation on the next line.
      result=result.replace(/\b(YO ME|[A-ZÁÉÍÓÚÑ]{3,} A)\.\s+(?=[A-ZÁÉÍÓÚÑ]{2})/gu,"$1 ")
        .replace(/\b([A-ZÁÉÍÓÚÑ]{2,})[”™](?=\s|$)/gu,(all,word)=>/["“«]/u.test(result)?all:word+"~");
      result=result.replace(/^[+.»·]{3,}\s*(?=¿)/u,"… ")
        .replace(/^(…\s*)?g([A-ZÁÉÍÓÚÑ]{2,})(?=\s+.*\?)/u,(_,start,word)=>(start||"")+"¿"+word.toLowerCase())
        .replace(/(¿[^?¿!]+)\.$/u,"$1?")
        .replace(/(\p{L})\.\.$/u,"$1…");
      // In an isolated question the pronoun needs the accent that a tight crop can lose.
      if(/^¿(?:el|tu)\?$/iu.test(result))result=result.replace(/[eu]/iu,c=>c+"\u0301").normalize("NFC");
      result=result.replace(/(^|[ …])i(?=[A-ZÑÁÉÍÓÚÜ]{2,}\b)/gu,"$1¡");
      // In all-caps print the stem of I can look like a bar or a T.
      // Require a clause boundary and evidence of a conditional, not a
      // generic substitution that would also change names/abbreviations.
      result=result.replace(/(^|[¡¿!?….]\s*)S[|Tl](?=\s+(?:DE TODOS MODOS|ESO ES|ES AS[IÍ]|QUIERES|NO (?:TE|ME|LO|HAY)|TE|TÚ|YO)(?!\p{L}))/gu,"$1SI")
        .replace(/\b(VIV|SENT|DEC|DORM|SAL|ESCRIB|VEN|SEGU|COMPART|PED|MOR|EXIST|RECIB|SUFR|ABR|PERMIT)[Tl|]R\b/gu,"$1IR");
      result=result.replace(/\b([A-ZÑ]{2,3})…\s*([A-ZÑ]{2,3})(?=\s+\p{L})/gu,(all,a,b)=>{
        if(a.length!==b.length||spanishShort.has(a.toLowerCase())||!spanishShort.has(b.toLowerCase()))return all;
        return Array.from(a).filter((c,i)=>c!==b[i]).length===1?b+"… "+b:all;
      });
    }
    if(lang==="ko"){
      // Narrow negative commands can gain a stray vertical stroke in 마.
      // Never normalize a following noun or a longer word ending in 매.
      result=result.replace(/^(?:(?:힘\s*빼|진정해|가만있어)[!.…]\s*)?(?:움직이|떠들|건드리|뛰|말하|만지|울|걱정하)지\s*매(?=[!.…]*$)/u,
        command=>command.slice(0,-1)+"마");
      // Check similar-looking syllables only where the following inflection
      // or the preceding expression rules out the alternate reading.
      result=result.replace(/꽃아(?=왔|와서|오[는며던])/gu,"쫓아")
        .replace(/([이그저]거)\s*원데(?=[?？])/gu,"$1 뭔데")
        .replace(/쭈[-ㅡ~]+ㄱ(?=\s|$)/gu,"쭉")
        .replace(/^(?:폼|쫌|좀)따\s*봐([.!~…]*)$/u,"좀 이따 봐$1")
        .replace(/(연애|공부|얘기|이야기)르르(?=[…!?.]|$)/gu,"$1를")
        .replace(/쾌찜(?=하|한|해|했)/gu,"괘씸")
        .replace(/하는지박령/gu,"하는 지박령")
        .replace(/끈대(?=처럼|같은|같이)/gu,"꼰대")
        .replace(/^(마법사|성기사|용병|대공|마왕)([가-힣]{2,5})([.!])$/u,(all,role,rest,mark)=>
          /^(?:라고|였|인|이|가|는|를|들|의|님|에게|로|도|라|다|야)/u.test(rest)?all:role+" "+rest+mark)
        .replace(/속아낼(?=\s*수)/gu,"솎아낼")
        .replace(/(\s)'([가-힣]+[.?!])$/u,"$1'$2'")
        .replace(/튀어나온귀신/gu,"튀어나온 귀신")
        .replace(/(만질)\s*\(?[펄펠]\)\s*수/gu,"$1(팰) 수")
        .replace(/(영혼을)\s*팔(?=\s*수\s*있다\s*해도\s*영혼\s*자체를\s*소멸)/gu,"$1 팰")
        .replace(/높들(?=을\s*죽)/gu,"놈들")
        .replace(/높을(?=\s*(?:쉽게\s*)?제압)/gu,"놈을")
        .replace(/깊아주(?=마|지|리|겠)/gu,"갚아주")
        .replace(/(약조하(?:시지)?\s*않았습니)[.…]$/u,"$1까…")
        .replace(/^(뭐|뭘)[.·]\s*라고\?$/u,"$1…라고?")
        .replace(/네명에(?=\s*복종)/gu,"네 명에")
        .replace(/어떨\s*게냐(?=[?？])/gu,"어쩔 게냐")
        .replace(/[①-⑳]$/u,(ch,index,s)=>s.includes("(?)")?"":ch)
        .replace(/(남아있는|살아있는|죽을것같은)\s*높들/gu,"$1 놈들")
        .replace(/(같지)\s+니까(?=[.?!])/gu,"$1 뭡니까")
        .replace(/살려\s*뒤야(?=\s*[한할해하])/gu,"살려둬야")
        .replace(/누군출\s*알고/gu,"누군 줄 알고");
      result=result.replace(/아저씨[~잉]*\s*\/(?=\s|$)/gu,word=>word.slice(0,-1).trimEnd())
        .replace(/재었게(?=\s*놀)/gu,"재밌게").replace(/놀께(?=[.!~…]|$)/gu,"놀게")
        .replace(/월(?=\s*하(?:건|든|는지))/gu,"뭘")
        .replace(/내않에너(?=\s*지금)/gu,"내 앞에서")
        .replace(/걸어떻게/gu,"걸 어떻게")
        .replace(/음침하게다니는그/gu,"음침하게 다니는 그")
        .replace(/놔놔쥐어/gu,"놔, 놔줘");
      // OCR sometimes preserves only the right edge of a circled age rating.
      result=result.replace(/^(\d{1,2})\s*[)）]\s*세(?=\s*(?:이상|미만))/u,"$1세");
      // Narrow balloons often break a Korean particle or ending across printed lines.
      result=result.replace(/([가-힣])\s+에서(?=[가-힣\s]|$)/gu,"$1에서")
        .replace(/([가-힣]니)\s+까(?=[.!?…]|$)/gu,"$1까")
        .replace(/([있없])\s+는(?=[가-힣\s]|$)/gu,"$1는")
        .replace(/([가-힣][.!?])(?=[가-힣])/gu,"$1 ");
      result=result.replace(/^바로나(?=[,，])/u,"바로 나");
      // Restore boundaries lost in tightly set dialogue. A subject marker
      // joined to an adverb can cause the speaker and the subject to swap.
      result=result.replace(/([가-힣][이가])(?=혼자서|그렇게|이제야|어째서)/gu,"$1 ")
        .replace(/(너희들|우리들|저희들)(?=[가-힣])(?![을의이도은에])/gu,"$1 ")
        .replace(/([가-힣][을를])(?=줄\s*수|나누어|구원해|잃고|잡아)/gu,"$1 ")
        .replace(/([가-힣])수없(?=[다면어는고지])/gu,"$1 수 없")
        .replace(/([가-힣]야)(?=안\s*돼)/gu,"$1 ")
        .replace(/(^|\s)([이그저])(?=아이[가를의는]|사람[이를의은])/gu,"$1$2 ")
        .replace(/([가-힣][아어])\s*뒤야(?=\s*[하해])/gu,"$1 둬야")
        .replace(/^윗들\s+(?=하[는고])/u,"뭣들 ")
        .replace(/옮아매(?=[려는고지])/gu,"옭아매");
      result=result.replace(/\s*([(（]\p{Script=Han}+[)）])\s*(?=[가-힣])/gu,"$1")
        .replace(/^([가-힣 ]+)\s*[(（](\p{Script=Han}+)[)）]$/u,(all,reading,han)=>{
          const joined=reading.replaceAll(" ","");
          return joined.length===Array.from(han).length?joined+" ("+han+")":all;
        });
      // Italic question and exclamation marks are sometimes joined into a spurious final syllable.
      result=result.replace(/([가-힣])니까기$/u,(all,stem)=>
        (stem.charCodeAt(0)-0xac00)%28===17?stem+"니까?":all);
      // OCR may insert spaces into the common Korean past-tense ending.
      result=result.replace(/(\p{Script=Hangul})\s+(았|었|였)\s*(어(?:요)?|다|지|죠|습니다|나요)(?=$|[^\p{Script=Hangul}])/gu,"$1$2$3");
      result=result.replace(/([가-힣])\s+(어(?:요)?|다|지|죠|습니다|나요)(?=$|[^\p{Script=Hangul}])/gu,
        (all,stem,suffix)=>(stem.charCodeAt(0)-0xac00)%28===20?stem+suffix:all);
      // A one-syllable stutter can precede a name and its attached vocative suffix.
      result=result.replace(/^([가-힣]),\s+([가-힣]{1,3})\s+([아야])(?=…|[!?]|$)/u,
        (all,start,name,suffix)=>Math.floor((start.charCodeAt(0)-0xac00)/588)===
          Math.floor((name.charCodeAt(0)-0xac00)/588)?start+", "+name+suffix:all);
    }
    return result;
  }
  // Distinctive printed effects can also come from standard OCR, without
  // a brush-stroke detector. Do not infer this from ordinary verbs like TAP.
  const effectText=(text,confidence,cropped=false)=>typeof FerryEffects!=="undefined"&&
    (confidence>=.85?!!FerryEffects.isSound?.(text):
      confidence>=(cropped?.7:.8)&&!!FerryEffects.isRepeatedSound?.(text)||
      cropped&&confidence>=.68&&/^움{2,5}웁[!?！？]{1,3}$/u.test(text)&&!!FerryEffects.isSound?.(text));
  const isEffect=row=>!!row.effect||effectText(row.text,row.confidence,!!row.cropped);
  function sensible(s,confidence,cropped=false){
    const value=normalize(s);
    if(value.length>900||value.length<1||!Number.isFinite(confidence))return false;
    const letters=value.match(/\p{L}/gu)||[];
    if(!letters.length)return false;
    if(effectText(value,confidence,cropped))return true;
    if(letters.length<4&&!east.test(value)){
      if(confidence>=(cropped?.86:.95)&&/^[¡¿]?[\p{L}\p{M}]+\s*[!?؟.…।]*$/u.test(value)&&
        compactReplies.has(replyKey(value.replace(/^[¡¿]|[!?؟.…।]+$/gu,""))))return true;
      if(cropped&&confidence>=.96&&/^ừ[!?.…]+$/iu.test(value))return true;
      if(shortReactions.has(key(value))&&confidence>=(cropped?.82:.91)&&/^[¡¿]?\p{L}+[?!….]*$/u.test(value))return true;
      if(cropped&&confidence>=.55&&/^mmm(?:\.{2,}|…)$/iu.test(value))return true;
      if(confidence>=(cropped?.69:.88)&&/^(?:…\s*)?(?:¿[A-ZÑÁÉÍÓÚÜ]{1,3}\?|¡[A-ZÑÁÉÍÓÚÜ]{1,3}!)$/iu.test(value))return true;
      if(letters.length===1&&singleLatinWords.has(key(value)))return confidence>=(cropped?.95:.99);
      if(cropped&&croppedLatinWords.has(key(value)))return confidence>=.9;
      if(/^(?:ven|voy|ve|tío|tía|él|run)$/u.test(key(value)))return confidence>=(cropped?.86:.91);
      return shortWords.has(key(value))&&confidence>=(cropped?.66:.84);
    }
    if(cropped&&confidence>=.68&&/^[aeiou]{2,}…\s*[aeiou]{2,}h[.…!]*$/iu.test(value))return true;
    if(cropped&&/^(?:헉|꾹|흠|흥|헐|앗|악|헛|윽|읍|헴|츄|츕)[.·…!?]*$/u.test(value)&&confidence>=.85)return true;
    if(cropped&&confidence>=.86&&/^(?:그|으|어|저|아|음|뭐|왜)[.…]{1,6}$/u.test(value))return true;
    if(cropped&&confidence>=.91&&/^[何誰私俺僕君你我他她好是没无行来走不嗯啊えあおうん][!?！？…。]+$/u.test(value))return true;
    if(cropped&&confidence>=.94&&/^[가-힣][!?]$/u.test(value))return true;
    // A few one-glyph reactions are meaningful without punctuation. Only
    // accept them from a tight crop with very strong OCR confidence.
    if(cropped&&confidence>=.96&&/^[啊呀哦欸哎喂哈嗯唉呃喔诶えあおうん오어아야헉흥흠][!?！？…。~～]*$/u.test(value))return true;
    if(cropped&&confidence>=.93&&/^[谁誰啥哪怎好行是别別慢走来來快停不何えあおうん私俺僕君なは헉흥흠어아응뭐왜][!?！？…。]+$/u.test(value))return true;
    if(cropped&&confidence>=.97&&/^[谁誰好行走停不何]$/u.test(value))return true;
    if(cropped&&confidence>=.86&&/^[ㅇㅎ][?？!]$/u.test(value))return true;
    if(cropped&&confidence>=.84&&/^…\s*(?:네|예|응)[.?!]?$/u.test(value))return true;
    if(letters.length===1)return shortWords.has(key(value))&&confidence>=.9&&
      (/[!?？！]/u.test(value)||cropped&&/\p{Script=Hangul}/u.test(value));
    // Lengthened cries can be the entire text of a speech balloon.
    if(cropped&&confidence>=.9&&/^[가-힣][~～…]*([가-힣])\1{2,11}[!?.~～…]+$/u.test(value))return true;
    // Repeated short replies are real dialogue even with just two distinct syllables.
    if(cropped&&confidence>=.86&&/^([가-힣]{2})[,.!?\s…]*(?:\1[,.!?\s…]*){1,7}$/u.test(value))return true;
    if(/(\p{L})\1{5}/iu.test(value))return false;
    const words=value.match(/[\p{L}\p{N}]+/gu)||[];
    const unique=new Set(letters.map(x=>x.toLowerCase())).size;
    if(unique<=2&&letters.length>=5)return false;
    if(cropped)return confidence>=(words.length>=3?.47:.59);
    if(east.test(value))return confidence>=(letters.length>=4?.67:.78);
    return confidence>=(words.length>=3?.66:words.length===2?.75:.86);
  }

  function validBox(b){
    return Array.isArray(b)&&b.length===4&&b.every(Number.isFinite)&&b[2]>0&&b[3]>0&&b[2]<=1&&b[3]<=1&&b[0]<1&&b[1]<1&&b[0]+b[2]>0&&b[1]+b[3]>0;
  }
  function united(a,b){
    const l=Math.min(a[0],b[0]),t=Math.min(a[1],b[1]),r=Math.max(a[0]+a[2],b[0]+b[2]),bottom=Math.max(a[1]+a[3],b[1]+b[3]);
    return [l,t,r-l,bottom-t];
  }
  function coverage(a,b){
    const x=Math.min(a[0]+a[2],b[0]+b[2])-Math.max(a[0],b[0]);
    const y=Math.min(a[1]+a[3],b[1]+b[3])-Math.max(a[1],b[1]);
    return Math.max(0,x)*Math.max(0,y)/Math.min(a[2]*a[3],b[2]*b[3]);
  }
  function similarity(a,b){
    a=key(a);b=key(b);
    if(a===b)return true;
    const minimum=east.test(a)&&east.test(b)?2:8;
    if(a.length<minimum||b.length<minimum)return false;
    return a.includes(b)||b.includes(a);
  }
  function affinity(a,b,height){
    // A reflowed line already represents the complete vertical balloon.
    if(a.vertical||b.vertical||b.newBalloon||a.field||b.field)return -1;
    if(a.paperTone&&b.paperTone&&a.paperTone!==b.paperTone)return -1;
    if(a.standaloneEffect||b.standaloneEffect)return -1;
    const A=a.box,B=b.box;
    const dx=Math.min(A[0]+A[2],B[0]+B[2])-Math.max(A[0],B[0]);
    const gap=(B[1]-A[1]-A[3])*height;
    const letterHeight=Math.max(A[3],B[3])*height;
    const sameLanguage=a.lang===b.lang||a.lang==="und"||b.lang==="und";
    const sameCrop=typeof a.group==="string"&&a.group.startsWith("crop")&&a.group===b.group;
    const overlapLimit=a.outlined&&b.outlined?.61:sameCrop&&a.group==="crop-paddle"?.43:.34;
    if(!sameLanguage||gap<-overlapLimit*letterHeight||gap>Math.min(64,letterHeight*(sameCrop?.98:.72)))return -1;
    // The detector shares a group ID across the entire page. Two far
    // apart, separately paused replies must not share an erasure mask.
    if(a.group==="crop-paddle"&&sameCrop&&gap>letterHeight*.62&&
       /^[.…]/u.test(a.text)&&/^[.…]/u.test(b.text))return -1;
    if(a.leftAligned&&b.leftAligned&&gap>letterHeight*.45)return -1;
    const overlap=dx/Math.min(A[2],B[2]);
    if(overlap<(sameCrop?.28:.58)||Math.min(A[3],B[3])<Math.max(A[3],B[3])*.45)return -1;
    const center=Math.abs(A[0]+A[2]/2-B[0]-B[2]/2)/Math.max(A[2],B[2]);
    // A tilted aside outside a balloon can overlap its rim. Its baseline
    // and stroke style differ from the aligned, unoutlined dialogue.
    if(sameCrop&&a.group==="crop-paddle"&&!a.outlined&&b.outlined&&
       gap>letterHeight*.18&&center>.28&&B[3]>A[3]*1.45)return -1;
    return Number(sameCrop)*2+overlap-center-Math.abs(gap)/letterHeight;
  }

  function promotion(value){
    const text=normalize(value);
    // OCR may read a tilted site's slogan from right to left, dropping
    // the coloured domain. Require the entire promotional combination.
    if(/\bthanks\b/iu.test(text)&&/\bvisiting\b/iu.test(text)&&/\breading\b/iu.test(text)&&
       /\bmanga\b/iu.test(text)&&/\bmanh[uw]a\b/iu.test(text))return true;
    return /\b(?:read|watch)\s+(?:comics?|manga|manhwa|webtoons?).{0,44}online.{0,32}(?:free|18\+)|\b(?:join\s+instacams|cam\s+to\s+cam\s+now)\b|\bvis[ií]tanos\s+en\s*:?\s*.{0,35}\.(?:com|net|org)\b/iu.test(text);
  }
  function promotionHeader(rows,width,height){
    if(height<=width)return 0;
    const domain=/\b[a-z0-9-]+\s*\.\s*(?:c[o0]m|net|org|club)\b/i;
    const bottom=row=>row.box[1]+row.box[3];
    const header=rows.filter(row=>row.box?.length===4&&bottom(row)<=Math.min(.42,width*1.08/height));
    const top=header.filter(row=>bottom(row)<=width*.75/height);
    if(!top.some(row=>domain.test(row.text)))return 0;
    // Stacked promo strips often split the address and invitation across
    // two different banners. Do not extend the crop into the first balloon.
    const invitation=header.find(row=>/\bvis[ií]tanos\b/iu.test(row.text));
    if(invitation&&top.some(row=>domain.test(row.text)&&bottom(row)<invitation.box[1]-width*.12/height)){
      const end=bottom(invitation)+width*.31/height;
      return Math.max(...header.filter(row=>bottom(row)<=end).map(bottom));
    }
    return promotion(top.map(row=>row.text).join(" "))?Math.max(...top.map(row=>row.box[1]+row.box[3])):0;
  }
  function equivalent(a,b,lettering=false){
    if(lettering&&/[¡¿]/u.test(a)!==/[¡¿]/u.test(b))return false;
    return !!key(a)&&key(a)===key(b);
  }
  function needsLettering(region){
    return !region.unplaced&&!!region.translated?.trim()&&!region.translationIssue&&
      (region.effect==="title"||!equivalent(region.text,region.translated,true));
  }
  function changesKoreanQuestion(source,translated,target){
    const question=(normalize(source).match(/[^!?！？。]+[?？]/gu)||[]).at(0);
    if(!question)return false;
    // Clear question words and explicit object or choice phrases carry more evidence than bare indefinites.
    const asksForDetail=/(?:^|[^\p{L}])(?:뭘|무엇(?:을|으로)?|무슨|어느|왜|언제(?:쯤|부터|까지)|어디(?:가|를|에서|에|로|까지)|누구(?:를|에게|한테|랑|와|의)|얼마나)(?!\p{L})/u;
    if(!asksForDetail.test(question))return false;
    const output=(normalize(translated).match(/[^!?！？。]+[?？]/gu)||[]).at(0)?.replace(/^[\s"'‘“«]+/u,"");
    if(!output)return true;
    if(/^왜[?!？！]+$/u.test(question.trim())){
      if(target==="en")return !/\b(why|how come)\b/i.test(output);
      if(target==="ru")return !/(?:почему|зачем|отчего|с чего|из-за чего)/iu.test(output);
    }
    // Other forms can express the same question. Only flag recognizable yes/no constructions.
    if(target==="en"){
      return /^(?:am|is|are|was|were|do|does|did|can|could|will|would|have|has|had|may|should|must)\b/i.test(output)&&
        !/\b(?:what|who|whom|whose|which|where|when|why|how|or)\b/i.test(output);
    }
    if(target==="ru"){
      return /^(?:ты|вы|он|она|они|мы|это|разве|неужели)(?!\p{L})/iu.test(output)&&
        !/(?:^|[^\p{L}\p{Pd}])(?:что|чего|чему|чем|кто|кого|кому|кем|как(?:ой|ая|ое|ие|ого|ому|им|ом|ую|их|ими)?|котор\p{L}+|чей|чья|чьё|чье|чью|где|куда|откуда|когда|почему|зачем|отчего|сколько|или)(?![\p{L}\p{Pd}])/iu.test(output);
    }
    return false;
  }
  function spanishPanel(rows){
    if(rows.some(r=>r.confidence>=.83&&/[¿¡]\p{Script=Latin}/u.test(r.text)))return true;
    // A site can be in English while all the artwork is in Spanish.
    // Consider several lines together before assigning languages to fragments.
    const words=rows.filter(row=>row.confidence>=.70).map(row=>row.text.toLowerCase()).join(" ").match(/\p{L}+/gu)||[];
    const markers=words.filter(word=>/^(?:una|esto|estoy|estas|estás|ahora|muy|nunca|puedo|puede|nada|otra|otras|sobre|que|qué|quiero|tú|sigue|hace|cómo|como|pero|porque|siquiera|gracias|dónde|sus|tengo|eres|debe|así|sí)$/u.test(word));
    return new Set(markers).size>=2;
  }
  function finish(rows,width,height,detect,hint="",force=""){
    // An English site can host Spanish pages. Keep continuations in the opening line's language.
    const spanish=!force&&(!hint||hint==="und"||hint==="en")&&spanishPanel(rows);
    // Keep independently deskewed lettering intact across retries and native
    // fallback merges. Native OCR can also report fragments of the same words.
    const printed=[];
    const graphicRow=row=>!!(row.graphic?.print||row.effect==="illustrated"&&row.graphic);
    for(const row of rows){
      if(!graphicRow(row)||!validBox(row.box)||!visible(row))continue;
      if(printed.some(prior=>prior.text===row.text&&coverage(prior.box,row.box)>.7))continue;
      printed.push({...row,lang:force||detect(row.text,spanish?"es":row.lang||hint)});
    }
    const dedup=[];
    for(const row of rows){
      const text=normalize(row.text);
      if(!validBox(row.box)||!text||text.length>900||row.box[2]*width<7||row.box[3]*height<6)continue;
      if(graphicRow(row)||printed.some(r=>coverage(r.box,row.box)>.6))continue;
      const lang=force||detect(text,spanish?"es":row.lang||hint);
      if(!row.paddleFragment&&!sensible(text,row.confidence,!!row.cropped)&&(!(row.cropped||row.group!==undefined)||
          (text.match(/\p{L}/gu)||[]).length<2||row.confidence<.42)) continue;
      const prior=dedup.find(x=>coverage(x.box,row.box)>.62&&
        (similarity(x.text,text)||x.lang===lang&&coverage(x.box,row.box)>.84));
      if(!prior) dedup.push({...row,text,lang});
      else{
        const before=key(prior.text),after=key(text);
        const expands=after.length>before.length&&after.includes(before)&&similarity(text,prior.text);
        const shrinks=after.length<before.length&&before.includes(after)&&similarity(text,prior.text);
        if(expands&&row.confidence>=prior.confidence-.17||row.confidence>prior.confidence+(shrinks?.17:0)){
          Object.assign(prior,row,{text,lang});
        }
      }
    }

    // A page of left-aligned prose has a stable left margin and varying
    // right edges. Preserve its paragraph breaks and original alignment.
    const columns=dedup.filter(r=>r.group==="crop-paddle"&&!r.outlined&&!r.field&&!r.effect&&r.box[0]<.32);
    if(columns.length>=4)for(const row of columns){
      const [x,y,w,h]=row.box;
      const aligned=columns.filter(r=>Math.abs(r.box[0]-x)*width<h*height*.24&&
        Math.abs(r.box[3]-h)<h*.27&&Math.abs(r.box[1]-y)<h*12);
      if(aligned.length>=4&&aligned.some(r=>r.box[2]>.4)&&
         Math.max(...aligned.map(r=>r.box[2]))-Math.min(...aligned.map(r=>r.box[2]))>.18)row.leftAligned=true;
    }
    const bubbles=[];
    dedup.sort((a,b)=>{
      const gap=a.box[1]-b.box[1];
      if(a.vertical&&b.vertical&&Math.abs(gap)<Math.min(a.box[3],b.box[3])*.2)return b.box[0]-a.box[0];
      return gap||a.box[0]-b.box[0];
    });
    for(const row of dedup){
      row.standaloneEffect=isEffect(row);
      let cluster,score=-1;
      for(const bubble of bubbles){
        if(bubble.lines.length>=14)continue;
        const match=affinity(bubble.lines.at(-1),row,height);
        if(match>score){cluster=bubble;score=match;}
      }
      if(!cluster){
        bubbles.push({box:row.box,lines:[row]});
      }else{
        cluster.box=united(cluster.box,row.box);cluster.lines.push(row);
      }
    }
    const results=[];
    for(const group of bubbles){
      const {lines,box}=group;
      const cropped=lines.some(r=>r.cropped);
      const joined=lines.map(r=>r.text).join(" ");
      const confidence=lines.reduce((sum,r)=>sum+r.confidence,0)/lines.length;
      const sourceHint=lines.find(r=>r.lang!=="und")?.lang||hint;
      const lang=force||detect(joined,sourceHint);
      const text=clean(joined,lang);
      const isolated=lines.length===1&&lines[0].isolated&&confidence>=.94&&/^[가-힣]$/u.test(text);
      if(!isolated&&!sensible(text,confidence,cropped)||promotion(text)||/^(?:https?:\/\/|www\.)?[^\s]+\.(?:com|net|org|io)(?:\/\S*)?$/i.test(text)||
        /^read (?:manga|manhwa|webtoons?) (?:online|on).{0,50}(?:free|english)$/i.test(text))continue;
      results.push({text,lang,confidence,box,ink:lines.map(r=>r.box),cropped,
        ...(lines[0].field?{field:true}:{}),
        ...(lines.every(r=>r.leftAligned)?{leftAligned:true}:{}),
        ...(isolated?{isolated:true}:{}),
        ...(lines.length===1&&lines[0].display?{display:true}:{}),
        ...(lines.every(r=>r.outlined)?{outlined:true}:{}),
        ...(lines.some(r=>r.glowing)?{glowing:true}:{}),
        ...(lang==="ko"&&lines.length>1?{sourceLines:lines.map(r=>clean(r.text,lang))}:{})});
    }
    if(printed.length){
      results.push(...printed);
      results.sort((a,b)=>a.box[1]-b.box[1]||a.box[0]-b.box[0]);
    }
    return results.slice(0,120);
  }

  function translationUnits(raw,lang,contextual=false,lines){
    let text=clean(raw,lang);
    if(!contextual&&lang==="ko"&&lines?.length>1&&text===clean(lines.join(" "),lang)&&
      lines.every(line=>clean(line,lang)===clean(lines[0],lang))){
      const clause=clean(lines[0],lang).replace(/[~～〜:]+$/u,".").replace(/([가-힣])$/u,"$1.");
      return lines.map(()=>clause);
    }
    const letters=text.match(/[\p{Lu}\p{Ll}]/gu)||[];
    if(letters.length>=8&&!letters.some(c=>c.toLocaleLowerCase()===c)){
      text=text.toLocaleLowerCase(lang==="und"?"en":lang);
      if(lang==="en")text=text.replace(/\bi\b/g,"I");
    }
    function capitalize(part){
      return part.trim().replace(/\p{L}/u,c=>c.toLocaleUpperCase(lang==="und"?"en":lang));
    }
    // Sentence punctuation helps the on-device model interpret a lengthened spoken ending.
    if(lang==="ko"&&contextual!=="ai")text=text.replace(/(\p{Script=Hangul})\s*[~～〜:]+(?=\s*$)/u,"$1.");
    if(contextual)return [capitalize(text)];
    // Compact pivots can silently lose the first act of a short exchange.
    // Split only complete turns with strong boundaries. Preserve ellipses,
    // quotations, stammers, abbreviations, and each online context window.
    if(text.length<=160&&/[?!？！]/u.test(text)&&!/[.。…"'“”«»「」『』()]/u.test(text)){
      const turns=text.match(/[^?!？！]+[?!？！]+/gu);
      if(turns&&turns.length>=2&&turns.length<=4&&turns.join("")===text&&
        new Set(turns.map(turn=>turn.replace(/[?!？！\s]/gu,"").toLowerCase())).size>1&&
        turns.every(turn=>turn.length<=100&&/\p{L}/u.test(turn)))return turns.map(capitalize);
    }
    const chunks=text.match(/[^…]+(?:…[!?？！]*)?|…+/gu)||[text],out=[];
    let current="",substantive=false;
    const words=s=>s?.match(/[\p{L}\p{N}]+/gu)||[];
    for(let i=0;i<chunks.length;i++){
      const phrase=chunks[i];
      current+=phrase;
      substantive||=words(phrase).length>=3;
      const lead=words(chunks[i+1]),after=words(chunks[i+2]);
      // A new stutter after a complete clause is a useful boundary for a small translation model.
      if(substantive&&/…[!?？！]*$/u.test(phrase)&&lead.length===1&&lead[0].toLowerCase()===after[0]?.toLowerCase()){
        out.push(capitalize(current));current="";substantive=false;
      }
    }
    if(current.trim())out.push(capitalize(current));
    return out;
  }

  // Whole utterances only. Never replace a substring in a name, a longer
  // sentence, or a previous translation. The columns double as exact source
  // forms so that a reply works in either direction without an English pivot.
  const replyLanguages=["en","es","ja","ko","zh-Hans","zh-Hant","ru","ro","fr","de","it","pt","uk","pl","tr","ar","vi","th","id","hi"];
  const replyForms={
    why:["Why","Por qué","どうして","왜","为什么","為什麼","Почему","De ce","Pourquoi","Warum","Perché","Por quê","Чому","Dlaczego","Neden","لماذا","Tại sao","ทำไม","Kenapa","क्यों"],
    who:["Who","Quién","誰","누구","谁","誰","Кто","Cine","Qui","Wer","Chi","Quem","Хто","Kto","Kim","من","Ai","ใคร","Siapa","कौन"],
    what:["What","Qué","何","뭐","什么","什麼","Что","Ce","Quoi","Was","Cosa","O quê","Що","Co","Ne","ماذا","Gì","อะไร","Apa","क्या"],
    where:["Where","Dónde","どこ","어디","哪里","哪裡","Где","Unde","Où","Wo","Dove","Onde","Де","Gdzie","Nerede","أين","Ở đâu","ที่ไหน","Di mana","कहाँ"],
    when:["When","Cuándo","いつ","언제","什么时候","什麼時候","Когда","Când","Quand","Wann","Quando","Quando","Коли","Kiedy","Ne zaman","متى","Khi nào","เมื่อไหร่","Kapan","कब"],
    really:["Really","De verdad","本当に","정말","真的","真的","Правда","Serios","Vraiment","Wirklich","Davvero","Sério","Справді","Naprawdę","Gerçekten","حقًا","Thật sao","จริงเหรอ","Serius","सच में"],
    huh:["Huh","Eh","え","어","啊","啊","А","Ă","Hein","Hä","Eh","Hã","Га","Hę","Ha","هاه","Hả","หือ","Hah","हैं"],
    thanks:["Thanks","Gracias","ありがとう","고마워","谢谢","謝謝","Спасибо","Mulțumesc","Merci","Danke","Grazie","Valeu","Дякую","Dzięki","Teşekkürler","شكرًا","Cảm ơn","ขอบคุณ","Terima kasih","शुक्रिया"],
    wait:["Wait","Espera","待って","잠깐만","等等","等等","Подожди","Stai","Attends","Warte","Aspetta","Espera","Зачекай","Zaczekaj","Bekle","انتظر","Khoan đã","เดี๋ยวก่อน","Tunggu","रुको"],
    listen:["Hear me out","Escúchame","話を聞いて","내 말 좀 들어","听我说","聽我說","Выслушай меня","Ascultă-mă","Écoute-moi","Hör mir zu","Ascoltami","Me escuta","Вислухай мене","Wysłuchaj mnie","Beni dinle","اسمعني","Nghe tôi nói đã","ฟังฉันก่อน","Dengarkan aku","मेरी बात सुनो"],
    rely:["Count on me","Cuenta conmigo","任せて","나한테 맡겨","交给我吧","交給我吧","Положись на меня","Poți conta pe mine","Compte sur moi","Verlass dich auf mich","Conta su di me","Pode contar comigo","Можеш на мене розраховувати","Możesz na mnie liczyć","Bana güven","اعتمد عليّ","Cứ tin ở tôi","ไว้ใจฉันได้เลย","Andalkan aku","मुझ पर भरोसा रखो"],
    listening:["I’m all ears","Te escucho","聞いてるよ","듣고 있어","我在听","我在聽","Я слушаю","Te ascult","Je t’écoute","Ich höre zu","Ti ascolto","Estou ouvindo","Я слухаю","Słucham","Dinliyorum","أنا أسمعك","Tôi đang nghe","ฟังอยู่","Aku dengarkan","हाँ, बोलो"],
    kidding:["You’re kidding","Estás de broma","冗談でしょ","농담이지","开玩笑吧","開玩笑吧","Ты шутишь","Glumești","Tu plaisantes","Das ist nicht dein Ernst","Scherzi","Está brincando","Ти жартуєш","Żartujesz","Şaka yapıyorsun","أتمزح","Đùa đấy à","ล้อเล่นใช่ไหม","Kamu bercanda","मज़ाक है क्या"],
    concern:["Are you okay","Estás bien","大丈夫","괜찮아","你没事吧","你沒事吧","Ты в порядке","Ești bine","Ça va","Geht’s dir gut","Stai bene","Você está bem","Ти в порядку","Wszystko dobrze","İyi misin","هل أنت بخير","Bạn ổn chứ","เป็นอะไรไหม","Kamu baik-baik saja","तुम ठीक हो"],
    reassure:["I’m okay","Estoy bien","大丈夫","괜찮아","我没事","我沒事","Я в порядке","Sunt bine","Je vais bien","Mir geht’s gut","Sto bene","Estou bem","Я в порядку","Nic mi nie jest","İyiyim","أنا بخير","Tôi ổn","ฉันไม่เป็นไร","Aku baik-baik saja","मैं ठीक हूँ"],
    decline:["No, I’m good","No hace falta","大丈夫","괜찮아","不用了","不用了","Не надо","Nu e nevoie","Non merci","Nein, danke","No, grazie","Não precisa","Не треба","Nie trzeba","Gerek yok","لا داعي","Không cần đâu","ไม่ต้องหรอก","Tidak perlu","ज़रूरत नहीं"],
    how:["How","Cómo","どうやって","어떻게","怎么","怎麼","Как","Cum","Comment","Wie","Come","Como","Як","Jak","Nasıl","كيف","Thế nào","ยังไง","Bagaimana","कैसे"],
    whatHappened:["What’s wrong","Qué pasa","どうしたの","무슨 일이야","怎么了","怎麼了","Что случилось","Ce s-a întâmplat","Qu’est-ce qui se passe","Was ist los","Che succede","O que foi","Що сталося","Co się stało","Ne oldu","ما الأمر","Sao vậy","เป็นอะไร","Ada apa","क्या हुआ"],
    location:["Where are you","Dónde estás","どこにいるの","어디 있어","你在哪儿","你在哪裡","Ты где","Unde ești","Tu es où","Wo bist du","Dove sei","Onde você está","Ти де","Gdzie jesteś","Neredesin","أين أنت","Bạn ở đâu","อยู่ไหน","Kamu di mana","तुम कहाँ हो"],
    yes:["Yes","Sí","はい","네","是的","是的","Да","Da","Oui","Ja","Sì","Sim","Так","Tak","Evet","نعم","Vâng","ใช่","Ya","हाँ"],
    yeah:["Yeah","Sí","うん","응","嗯","嗯","Ага","Da","Ouais","Ja","Sì","Sim","Ага","Tak","Evet","أجل","Ừ","อืม","Iya","हाँ"],
    no:["No","No","いいえ","아니","不","不","Нет","Nu","Non","Nein","No","Não","Ні","Nie","Hayır","لا","Không","ไม่","Tidak","नहीं"],
    okay:["Okay","Vale","わかった","알겠어","好的","好的","Ладно","Bine","D’accord","Okay","Va bene","Tá bom","Гаразд","Dobrze","Tamam","حسنًا","Được","ตกลง","Baiklah","ठीक है"],
    hello:["Hello","Hola","こんにちは","안녕하세요","你好","你好","Привет","Salut","Bonjour","Hallo","Ciao","Olá","Привіт","Cześć","Merhaba","مرحبًا","Xin chào","สวัสดี","Halo","नमस्ते"],
    bye:["Goodbye","Adiós","さようなら","잘 가","再见","再見","До свидания","La revedere","Au revoir","Auf Wiedersehen","Arrivederci","Tchau","До побачення","Do widzenia","Hoşça kal","وداعًا","Tạm biệt","ลาก่อน","Sampai jumpa","अलविदा"],
    sorry:["Sorry","Lo siento","ごめん","미안","对不起","對不起","Прости","Scuze","Pardon","Tut mir leid","Scusa","Desculpa","Пробач","Przepraszam","Özür dilerim","عذرًا","Xin lỗi","ขอโทษ","Maaf","माफ़ करना"],
    please:["Please","Por favor","お願い","제발","拜托","拜託","Пожалуйста","Te rog","S’il te plaît","Bitte","Per favore","Por favor","Будь ласка","Proszę","Lütfen","أرجوك","Làm ơn","ขอร้อง","Tolong","प्लीज़"],
    stop:["Stop","Para","やめて","그만해","住手","住手","Прекрати","Oprește-te","Arrête","Hör auf","Smettila","Pare","Припини","Przestań","Dur","توقف","Dừng lại","หยุด","Berhenti","रुक जाओ"],
    help:["Help","Socorro","助けて","살려 줘","救命","救命","Помогите","Ajutor","Au secours","Hilfe","Aiuto","Socorro","Допоможіть","Pomocy","İmdat","النجدة","Cứu với","ช่วยด้วย","Tolong aku","बचाओ"],
    hurry:["Hurry","Date prisa","急いで","빨리","快点","快點","Скорее","Grăbește-te","Dépêche-toi","Beeil dich","Sbrigati","Depressa","Швидше","Pospiesz się","Acele et","أسرع","Nhanh lên","เร็วเข้า","Cepat","जल्दी करो"],
    ouch:["Ouch","Ay","痛っ","아야","哎哟","哎喲","Ай","Au","Aïe","Aua","Ahi","Ai","Ой","Au","Ah","آخ","Ái","โอ๊ย","Aduh","आह"],
    hey:["Hey","Oye","ねえ","야","喂","喂","Эй","Hei","Hé","Hey","Ehi","Ei","Гей","Hej","Hey","مهلًا","Này","เฮ้","Hei","अरे"],
    tomorrow:["See you tomorrow","Hasta mañana","また明日","내일 봐","明天见","明天見","До завтра","Pe mâine","À demain","Bis morgen","A domani","Até amanhã","До завтра","Do jutra","Yarın görüşürüz","أراك غدًا","Hẹn mai gặp","พรุ่งนี้เจอกัน","Sampai besok","कल मिलते हैं"],
  };
  const replyKey=text=>text.toLowerCase().replace(/i\u0307/gu,"i").replace(/’/gu,"'").replace(/\s+/gu," ").trim();
  const replies=new Map(),compactReplies=new Set();
  for(const [index,row] of Object.entries(replyForms)){
    row.forEach((text,column)=>{
      if(column===5&&text===row[4])return;
      const source=replyLanguages[column].split("-")[0];
      const key=replyKey(text);
      if(!replies.has(source+":"+key))replies.set(source+":"+key,index);
      if(/^[\p{L}\p{M}]{2,}$/u.test(key))compactReplies.add(key);
    });
  }
  for(const [key,index] of Object.entries({"ja:なぜ":"why","ja:なんで":"why","ja:だれ":"who","ja:なに":"what","ja:ほんと":"really",
    "ko:진짜":"really","zh:哪儿":"where","zh:哪兒":"where","es:en serio":"really","en:seriously":"really","en:you okay":"concern",
    "en:i'm fine":"reassure","en:i'm ok":"reassure","zh:没事":"reassure","zh:沒事":"reassure"}))replies.set(key,index);
  for(const [key,index] of Object.entries({
    "ja:えっ":"huh","ja:どうしてですか":"why","ja:分かった":"okay","ja:わかったよ":"okay","ja:ありがとうね":"thanks",
    "ja:ごめんね":"sorry","ja:たすけて":"help","ja:おねがい":"please","ja:やめろ":"stop",
    "ja:なぜですか":"why","ja:誰ですか":"who","ja:何ですか":"what","ja:どこですか":"where","ja:いつですか":"when",
    "ko:예":"yes","ko:아니요":"no","ko:아뇨":"no","ko:알았어":"okay","ko:도와줘":"help","ko:살려줘":"help",
    "ko:미안해":"sorry","ko:고마워요":"thanks","ko:잠깐":"wait","ko:잠시만":"wait","ko:왜요":"why","ko:누구야":"who",
    "ko:뭐야":"what","ko:뭐예요":"what","ko:뭡니까":"what","ko:누구세요":"who","ko:누구예요":"who","ko:언제야":"when",
    "zh:好":"okay","zh:好吧":"okay","zh:行":"okay","zh:怎么了":"whatHappened","zh:怎麼了":"whatHappened",
    "zh:谢谢你":"thanks","zh:謝謝你":"thanks","zh:等一下":"wait","zh:快":"hurry",
    "es:de veras":"really","es:perdón":"sorry","es:ayuda":"help","es:apúrate":"hurry","es:de acuerdo":"okay",
    "en:ok":"okay","en:bye":"bye","en:hi":"hello","en:i'm sorry":"sorry","en:thank you":"thanks","en:hurry up":"hurry",
    "en:yep":"yeah","en:hold on":"wait","en:where are you":"location",
    "fr:quoi":"what","fr:ouais":"yeah","pt:obrigado":"thanks","pt:obrigada":"thanks","ar:شكرا":"thanks","ar:حقا":"really",
    "ru:приветик":"hello","ru:извини":"sorry","ru:спасите":"help","ru:подожди-ка":"wait"
  }))replies.set(key,index);
  const questionReplies=new Set(["why","who","what","where","when","how","really","huh","concern","whatHappened","location"]);
  const eitherTone=new Set(["kidding","yes","yeah","no","okay"]);
  const directQuestions=new Set(["why","who","what","where","when","how"]);
  const missingAccent=new Map([["que","what"],["quien","who"],["donde","where"],["cuando","when"],["por que","why"],["como","how"]]);
  function punctuate(word,to,end,pause=false){
    const punctuation=/^(?:ja|zh)/u.test(to)?end.replace(/[!?.]/gu,c=>({"!":"！","?":"？",".":"。"})[c]):
      to==="ar"?end.replace(/\?/gu,"؟"):to==="hi"?end.replace(/\./gu,"।"):to==="fr"&&/^[!?]/u.test(end)?"\u202f"+end:end;
    const prefix=to==="es"?(end.includes("?")?"¿":end.includes("!")?"¡":""):"";
    return (pause?"…":"")+prefix+word+punctuation;
  }
  // Learn only from two corresponding, explicit self-introductions. "I am
  // tired" and "Soy médico" are not introductions. Never infer a partial
  // word alignment, a nickname, gender or inflection from free-form prose.
  const namePatterns={
    en:/^(?:my name is|(?:please )?call me) (.+)$/iu,es:/^(?:me llamo|mi nombre es|llámame) (.+)$/iu,
    fr:/^(?:je m['’]appelle|mon nom est|appelle(?:z)?-moi) (.+)$/iu,de:/^(?:ich hei(?:ße|sse)|mein name ist|nenn(?:t|en sie)? mich) (.+)$/iu,
    it:/^(?:mi chiamo|il mio nome è|chiamami) (.+)$/iu,pt:/^(?:me chamo|meu nome é|pode me chamar de) (.+)$/iu,
    ro:/^(?:mă numesc|mă cheamă|numele meu este) (.+)$/iu,pl:/^nazywam się (.+)$/iu,
    ru:/^(?:меня зовут|моё имя|мое имя) (?:— )?(.+)$/iu,uk:/^(?:мене звати|моє ім’я) (?:— )?(.+)$/iu,
    ja:/^(?:(?:私|僕|俺)の)?名前は(.+?)(?:です|だ|といいます|と言います)?$/u,
    ko:/^(?:제|내) ?이름은 ?(.+?)(?:입니다|이에요|예요|이야|야|이다|다)$/u,
    zh:/^(?:我叫|我的名字(?:叫|是))(.+)$/u,
    tr:/^benim adım (.+)$/iu,ar:/^اسمي (.+)$/u,vi:/^tôi tên (?:là )?(.+)$/iu,
    th:/^(?:ผม|ฉัน)ชื่อ(.+)$/u,id:/^(?:nama saya|namaku) (.+)$/iu,hi:/^मेरा नाम (.+) है$/u,
    nl:/^(?:mijn naam is|ik heet|noem me) (.+)$/iu,
    sv:/^(?:mitt namn är|jag heter|kalla mig) (.+)$/iu,
    da:/^(?:mit navn er|jeg hedder|kald mig) (.+)$/iu,
    fi:/^(?:nimeni on|minun nimeni on) (.+)$/iu,
    cs:/^(?:jmenuji se|jmenuju se|mé jméno je) (.+)$/iu
  };
  const nameScripts={ja:/^[\p{Script=Han}\p{Script=Katakana}\p{Script=Hiragana}ー]{2,10}$/u,
    zh:/^[\p{Script=Han}]{2,5}$/u,ko:/^[가-힣]{2,6}$/u,ar:/^[\p{Script=Arabic}\p{M}]{2,20}$/u,
    th:/^[\p{Script=Thai}]{2,20}$/u,hi:/^[\p{Script=Devanagari}\p{M}]{2,20}$/u};
  const nameConnectors=new Set(["da","das","de","del","della","di","do","dos","la","van","von","bin","ibn","al","ap","of",
    // Common Cyrillic renderings of the same surname connectors.
    "де","да","дел","ди","ла","ван","фон","бин","ибн","аль"]);
  function nameToken(word,lang){
    if(!word)return false;
    // OCR often inserts repeated spaces around a multi-part name. Collapse
    // them before validating, while keeping the source spelling for output.
    word=word.replace(/\s+/gu," ").trim();
    if(word.length>48||replies.has(lang+":"+replyKey(word)))return false;
    if(Object.hasOwn(nameScripts,lang))return nameScripts[lang].test(word);
    const parts=word.split(" ");
    if(parts.length>4)return false;
    const cyrillic=lang==="ru"||lang==="uk";
    const script=cyrillic?/^[\p{Script=Cyrillic}\p{M}’'-]+$/u:/^[\p{Script=Latin}\p{M}’'-]+$/u;
    return parts.every((part,index)=>nameConnectors.has(part.toLowerCase())?
      index>0&&index<parts.length-1:
      /^\p{Lu}[\p{L}\p{M}’'-]+$/u.test(part)&&script.test(part));
  }
  function introduced(text,lang){
    if(!text||text.length>90||!Object.hasOwn(namePatterns,lang))return;
    const body=normalize(text).replace(/^[¡「«“"]+|[.!…。！।»」”"]+$/gu,"")
      .replace(/^(?:hello|hi|hey|hola|bonjour|ciao|olá|привет|здравствуйте)[,!]\s+/iu,"")
      .replace(/^(?:こんにちは|你好|您好|안녕하세요)[！!。，,、.]\s*/u,"");
    const alias=lang==="ja"?/^(?:(?:私|僕|俺)は)?(.+?)(?:と申します|と言います|といいます|と呼んで(?:ください)?)$/u:
      lang==="ko"?/^(?:저는\s*|나는\s*|난\s*)?([가-힣]{2,6}?)(?:이)?라고\s*(?:합니다|해요|불러(?:줘|\s*주세요))$/u:
      lang==="zh"?/^(?:请|請|可以)叫我(.+)$/u:lang==="ru"?/^(?:зовите|зови) меня (.+)$/iu:null;
    const name=(body.match(namePatterns[lang])?.[1]||alias?.exec(body)?.[1])?.trim();
    if(nameToken(name,lang))return name;
  }
  // Later scenes revisit previous pages, most of which have no explicit
  // introductions. Cache only the source parse, never the translated name
  // or its trust decision. Rescans and language changes invalidate it.
  const parsedIntroductions=new WeakMap();
  function sourceName(row){
    const prior=parsedIntroductions.get(row);
    if(prior?.text===row.text&&prior?.lang===row.lang)return prior.name;
    const name=introduced(row.text,row.lang.split("-")[0]);
    parsedIntroductions.set(row,{text:row.text,lang:row.lang,name});
    return name;
  }
  const modelDraft=/^(?:Context AI(?: image recognition)?|AI Horde|On-device translation|Android translation|Browser translation|OPUS-MT(?: via English)?)$/u;
  const termKey=(lang,word)=>lang+":"+word.normalize("NFC").replace(/\s+/gu," ").trim().toLowerCase();
  function label(row){
    return (row.display===true||row.field===true)&&row.text?.length<=40&&/^[\p{L}\p{M}][\p{L}\p{M}'’ -]+$/u.test(row.text)&&
      row.text.trim().split(/\s+/u).length<=5;
  }
  function nameCall(row,lang){
    if(row.text?.length>42)return;
    const match=/^(…\s*)?[¡¿]?([^?.!…？。！؟]+?)\s*([!?？！؟]{1,3}[…!！?？]*)$/u.exec(normalize(row.text));
    if(!match||!nameToken(match[2],lang))return;
    return {name:match[2],pause:!!match[1],end:match[3].normalize("NFKC").replace(/؟/gu,"?")};
  }
  // Per-scene vocabulary is reconstructed from this chapter's completed
  // pages, so edits, rescans, language changes and conflicting evidence take
  // effect immediately. Nothing is written to generic translation memory.
  function chapterVocabulary(items,first,scene,to,saved){
    const names=new Map(),labels=new Map(),wanted=new Set();
    const labelKey=(lang,row)=>(row.field?"field/":"display/")+termKey(lang,row.text);
    const target=to.split("-")[0];
    const eligible=row=>row?.text&&!row.edited&&!row.manual&&!row.incomplete&&!row.chapterTerm&&
      !row.translationIssue&&!row.aiIssue&&!saved?.has(row.text)&&!isEffect(row)&&
      (row.confidence>=.84||Number.isInteger(row.publisherLine));
    for(const item of scene)for(const row of item.regions||[]){
      if(!eligible(row)||!row.lang||row.lang==="und")continue;
      const lang=row.lang.split("-")[0],call=nameCall(row,lang);
      if(call||label(row))wanted.add(call?termKey(lang,call.name):labelKey(lang,row));
    }
    if(!wanted.size)return;
    function record(table,key,value,page){
      if(!wanted.has(key))return;
      const previous=table.get(key);
      if(!previous)table.set(key,{value,page,count:1});
      else if(previous.value!==value)previous.conflict=true;
      else if(previous.page!==page){previous.count++;previous.page=page;}
    }
    function learn(item){
      if(item.ocrReview||item.ocrIssue||item.placementReview)return;
      for(const row of item.regions||[]){
        if(!row.lang||!row.translated||!modelDraft.test(row.translationProvider))continue;
        const source=sourceName(row);
        if(!source&&!row.display&&!row.field||!eligible(row))continue;
        const lang=row.lang.split("-")[0];
        if(lang===target)continue;
        if(source){
          const translated=introduced(row.translated,target);
          if(translated&&!saved?.has(source))record(names,termKey(lang,source),translated,item);
        }else if(label(row)&&label({...row,text:row.translated})&&row.text!==row.translated){
          record(labels,labelKey(lang,row),row.translated,item.digest||item);
        }
      }
    }
    for(let i=0;i<first;i++)if(items[i].outputTarget===to)learn(items[i]);
    function recall(row,from){
      if(!from||!eligible(row))return;
      const lang=from.split("-")[0],call=nameCall(row,lang);
      if(call){
        const entry=names.get(termKey(lang,call.name));
        if(entry&&!entry.conflict)return punctuate(entry.value,to,call.end,call.pause);
      }else if(label(row)){
        const entry=labels.get(labelKey(lang,row));
        if(entry&&!entry.conflict&&entry.count>=2)return entry.value;
      }
    }
    return {learn,recall};
  }
  function directQuestion(text,language){
    if(!language||!text||text.length>24)return;
    const body=normalize(text).replace(/^[¿…\s]+|[?.!？！。…؟।\s]+$/gu,"");
    const source=language.split("-")[0],key=replyKey(body);
    const intent=replies.get(source+":"+key)||(source==="es"&&/[¿?]/u.test(text)&&missingAccent.get(key));
    if(directQuestions.has(intent))return intent;
  }
  const offer=/手伝おう|手伝いましょう|持とうか|도와\s*줄까|도와\s*드릴까요|帮忙吗|幫忙嗎|要我帮|要我幫/u;
  const welfare=/大丈夫|怪我|平気|괜찮|다쳤|아파|没事|沒事|受伤|受傷/u;
  // These are answers, not interchangeable translations of the isolated
  // words. Keep them out of the reverse dictionary: "no problem" after
  // thanks and "no problem" after an apology are different speech acts.
  const responses={
    passed:["Pass","Aprobado","合格","합격","合格","合格","Зачёт","Admis","Admis","Bestanden","Promosso","Aprovado","Залік","Zdane","Geçti","ناجح","Đạt","ผ่าน","Lulus","पास"],
    freeze:["Don’t move","No te muevas","動くな","움직이지 마","别动","別動","Не двигайся","Nu te mișca","Ne bouge pas","Nicht bewegen","Non muoverti","Não se mexa","Не рухайся","Nie ruszaj się","Kıpırdama","لا تتحرك","Đừng cử động","อย่าขยับ","Jangan bergerak","हिलो मत"],
    sorry:["It’s okay","No pasa nada","大丈夫だよ","괜찮아","没关系","沒關係","Ничего страшного","Nu-i nimic","Ce n’est pas grave","Schon gut","Non fa niente","Não faz mal","Нічого страшного","Nic nie szkodzi","Sorun değil","لا بأس","Không sao","ไม่เป็นไร","Tidak apa-apa","कोई बात नहीं"],
    thanks:["You’re welcome","De nada","どういたしまして","천만에","不客气","不客氣","Не за что","Cu plăcere","De rien","Gern geschehen","Prego","De nada","Нема за що","Nie ma za co","Rica ederim","عفوًا","Không có gì","ไม่เป็นไร","Sama-sama","कोई बात नहीं"]
  };
  const courtesyResponses=new Set(["en:no problem","en:no worries","es:no hay problema","es:no pasa nada",
    "ja:大丈夫","ja:大丈夫です","ja:いいえ","ko:괜찮아","ko:괜찮아요","ko:아니에요","zh:没事","zh:沒事","zh:没关系","zh:沒關係"]);
  const politeCues=new Map([["ja:ごめんなさい","sorry"],["ko:미안해요","sorry"],["ko:죄송합니다","sorry"],
    ["ja:ありがとうございます","thanks"],["ko:감사합니다","thanks"],["es:muchas gracias","thanks"],["en:thank you very much","thanks"]]);
  function answerCue(previous,source){
    if(!previous||previous.length>48||/[?？¿؟]/u.test(previous))return;
    const body=normalize(previous).replace(/^[¡…\s]+|[!.…。！\s]+$/gu,"");
    const key=source+":"+replyKey(body);
    const cue=replies.get(key)||politeCues.get(key);
    if(cue==="thanks"||cue==="sorry")return cue;
  }
  // The compact Spanish pivot interprets "dar lástima" as giving something,
  // then turns a person's adjective into an adverb. Require the complete
  // contrast and explicit agreement; a bare "sea tierno" has no such cue.
  function spanishAside(text){
    const pointing=/^(…\s*)?ah,\s+(esto|eso)([.…!]*)$/iu.exec(text);
    if(pointing)return (pointing[1]?"…":"")+"А, вот "+(pointing[2].toLowerCase()==="esto"?"это":"оно")+pointing[3];
    const match=/^(?:más allá de dar lástima|no s[oó]lo da lástima),\s*(tal vez|quizás?|puede que)\s+(?:también )?sea (un poco |algo )?(tiern|lind|simpátic|ingenu|bonit)([ao])([.…!]*)$/u.exec(text.toLowerCase());
    if(!match)return;
    const [,doubt,degree,stem,gender,end]=match;
    const adjective={tiern:"мил",lind:"мил","simpátic":"симпатичен",ingenu:"наивен",bonit:"красив"}[stem];
    const female=gender==="a";
    return (doubt==="tal vez"?"Может, ":"Пожалуй, ")+(female?"она не только жалка":"он не только жалок")+
      ", но и "+(degree?"немного ":"")+(female?adjective.replace(/ен$/u,"н")+"а":adjective)+end;
  }
  const freezeOrder=/^¡?(?:움직이지\s*마|動くな|動かないで|别动|別動|不要动|不要動|don['’]t move|do not move|no te muevas)([!.…]*)$/iu;
  // Only repair an explicit semantic reversal. Broad negation checks
  // would reject natural affirmative alternatives such as "Stay still!".
  function reversedOrder(text,from,to,value){
    if(!from||text.length>32||value.length>60)return;
    if(!/^(?:¡?(?:move|muévete|动|動|動け|움직여|двигайся|двигайтесь|двигай)[!！.。,…\s]*){1,5}$/iu.test(value))return;
    if(freezeOrder.test(normalize(text).normalize("NFKC")))return localReply(text,from,to);
  }
  function localReply(text,from,to,previous="",row){
    const column=replyLanguages.indexOf(to==="zh"?"zh-Hans":to);
    if(column<0||!from||from===to||text.length>100)return;
    const source=from.split("-")[0],cleaned=normalize(text).replace(/\.{3,}/gu,"…")
      .replace(/[！？。؟।]/gu,c=>({"！":"!","？":"?","。":".","؟":"?","।":"."})[c]);
    const verdict=/^(?:합격|통과|合格|通过|通過|pass(?:ed)?|aprobado)\s*([♥♡❤]\ufe0f?)$/iu.exec(cleaned);
    if(verdict&&/^(?:ko|ja|zh|en|es)$/u.test(source))return responses.passed[column]+verdict[1];
    if(source==="ko"&&cleaned==="합격"&&row?.confidence>=.9&&(row.display||row.cropped||row.ink?.length===1))return responses.passed[column];
    const still=freezeOrder.exec(cleaned);
    if(still&&/^(?:ko|ja|zh|en|es)$/u.test(source))return punctuate(responses.freeze[column],to,still[1]);
    if(source==="es"&&to==="ru"){
      const aside=spanishAside(cleaned);
      if(aside)return aside;
      const until=/^¿ni siquiera hasta (mañana|pasado mañana|esta noche|mediodía|medianoche)([?!]+)$/iu.exec(cleaned);
      if(until)return "Даже до "+({mañana:"завтра","pasado mañana":"послезавтра","esta noche":"вечера",
        "mediodía":"полудня",medianoche:"полуночи"})[until[1].toLowerCase()]+until[2];
    }
    if((source==="ko"||source==="zh")&&(to==="en"||to==="ru")){
      // The spoken title of a contest is sometimes split across bubbles.
      // Only resolve the complete noun phrase. Do not change medicine or
      // competitions in isolation, or guess the following predicate.
      const contest=/^(…\s*)?(?:포션\s*(?:대회|경연)(?:가|이)?|(?:魔药|魔藥)(?:大赛|大賽|比赛|比賽))([.!?…]*)$/u.exec(cleaned);
      if(contest)return punctuate(to==="en"?"Potion contest":"Конкурс зелий",to,contest[2],!!contest[1]);
    }
    if(source==="zh"&&(to==="en"||to==="ru")){
      const handoff=/^(?:那|那么|那麼)(?:要|应该|應該)交[给給][谁誰]([?!]+)$/u.exec(cleaned);
      if(handoff)return (to==="ru"?"Тогда кому это передать":"Then who should get it")+handoff[1];
    }
    const match=/^(…\s*)?[¿¡]?([^?!….]+)([?!….]*)$/u.exec(cleaned);
    if(!match)return;
    const [,pause,body,ending]=match;
    let end=ending;
    // Tiny punctuation often sits outside the crop. Require one strong,
    // complete spoken line and a known standalone interrogative. A partial
    // line, sign, caption, or ordinary unpunctuated word is not enough.
    if(!end&&!pause&&row?.cropped&&row.ink?.length===1&&!row.incomplete&&!row.seam&&!row.unplaced&&
       !caption(row)&&row.confidence>=(body.length===1?.97:.94)&&
       (/^(?:ja|ko|zh)$/u.test(source)||source==="es"&&cleaned.startsWith("¿"))&&directQuestion(cleaned,source))end="?";
    const question=end.includes("?");
    const key=replyKey(body);
    let index=replies.get(source+":"+key);
    if(question&&source==="es"&&!index)index=missingAccent.get(key);
    if(source==="es"&&key==="si"&&cleaned.startsWith("¡")&&end==="!")index="yes";
    if(source==="es"&&key==="para"&&!end.includes("!"))return;
    if(question&&/^(?:네|예|응|嗯|うん)$/u.test(body))index="huh";
    if(!question&&courtesyResponses.has(source+":"+key)){
      const cue=answerCue(previous,source);
      if(cue&&!(cue==="sorry"&&/^(?:いいえ|아니에요)$/u.test(key)))return punctuate(responses[cue][column],to,end,pause);
    }
    // A standalone "大丈夫" or "괜찮아" may ask after someone, answer a
    // concern, or decline an offer. Without a cue, leave it to the model.
    if(/^(?:大丈夫(?:です(?:か)?)?|괜찮아(?:요)?|没事|沒事)$/u.test(body)){
      if(question)index="concern";
      else if(body.endsWith("か"))return;
      else if(offer.test(previous))index="decline";
      else if(welfare.test(previous))index="reassure";
      else return;
    }
    if(index==null)return;
    if(!eitherTone.has(index)&&questionReplies.has(index)!==question)return;
    return punctuate(replyForms[index][column],to,end,pause);
  }

  const caption=row=>!!(row.caption||row.glowing||row.outlined||row.display||row.graphic?.print);
  // A small model can interpret 晴れる as "be all right" (a mood or a
  // problem clearing up). With a calendar expression as the only subject,
  // make the weather sense explicit while retaining tense and uncertainty.
  // Do not touch e.g. 気分が晴れる, 疑いが晴れる or the idiom 晴れて卒業.
  function localInput(text,from,previous=""){
    // Disambiguate countdowns before a compact model's English pivot.
    // Preserve the address, quantity and sentence ending. Do not change
    // a journey duration, a question or a past-tense departure.
    if(from==="es")return text.replace(/(^|,\s*)falta(?:n)? (\d{1,3} (?:minutos?|segundos?|horas?)) para (?:la )?(medianoche|mediodía)(?=[.!…]*$)/iu,
      (_,prefix,time,when)=>prefix+(/^1 /u.test(time)?"queda ":"quedan ")+time+" hasta "+when);
    if(from==="ko"&&/막차/u.test(text)){
      const bus=/버스|정류장/u.test(previous),rail=/기차|열차|지하철|전철|선로|[0-9]+번\s*승강장/u.test(previous);
      if(bus!==rail)return text.replace(/^막차(?=를\s*놓치지\s*마(?:세요|요|라)?[.!…]*$)/u,bus?"마지막 버스":"마지막 기차");
    }
    if(from?.startsWith("zh")){
      const departure=text.replace(/(^|[，,]\s*)[离離][开開]船[还還]有(\d{1,3})(分[钟鐘]|秒|小[时時])(?=[。！!.…]*$)/u,
        (_,prefix,n,unit)=>prefix+(/[離還]/u.test(text)?"船將在"+n+unit+"後離開":"船将在"+n+unit+"后离开"));
      if(departure!==text)return departure;
      if(/船|火车|火車|航班|列车|列車/u.test(previous)&&!/选票|選票|投票/u.test(previous))
        return text.replace(/^(?:别|不要)把票给(?=[\p{Script=Han}]{1,6}[。！!.…]*$)/u,"不要把这张票给")
          .replace(/^(?:別|不要)把票給(?=[\p{Script=Han}]{1,6}[。！!.…]*$)/u,"不要把這張票給");
    }
    if(from==="ja")text=text.replace(/(電車|列車|バス|新幹線|船|飛行機)(は|が)あと(\d{1,3})(分|秒|時間)で出る(?=(?:よ|ぞ|ね)?[。！!.…]*$)/u,"$1$2$3$4後に出発する");
    if(from!=="ja"||!text.includes("晴れ"))return text;
    const forms={る:"なる",た:"なった",ます:"なります",ました:"なりました",そう:"なりそう",ない:"ならない"};
    return text.replace(/(^|[。！？…、,「\n])((?:今日|明日|明後日|昨日|一昨日|きょう|あす|あした|あさって|きのう|今週末|週末|来週|今夜|今朝|夕方|午後|午前中?|[月火水木金土日]曜(?:日)?)(?:の(?:朝|夜|午後|午前中?))?(?:には|から|まで|こそ|は|も)?[、,]?)晴れ(る|た|ます|ました|そう|ない)(?![\p{Script=Han}\p{Script=Katakana}])/gu,
      (_,boundary,when,form)=>boundary+when+"晴れた天気に"+forms[form]);
  }
  // An isolated Korean chapter heading can lose its noun during a pivot
  // translation. In particular 배 can mean a boat, a pear or one's stomach.
  // Require nautical evidence in the nearby scene before choosing a vessel.
  // Each entry includes the Russian preposition for the boarding action.
  const transit={
    기차:["train","поезд","на"],열차:["train","поезд","на"],버스:["bus","автобус","в"],
    전철:["train","электричку","в","электричка"],비행기:["plane","самолёт","на"],
    배:["ferry","паром","на"],여객선:["passenger ship","теплоход","на"],페리:["ferry","паром","на"]
  };
  const meetingPlaces={
    부두:["the pier","на причале"],선착장:["the landing","на пристани"],항구:["the harbor","в порту"],
    역:["the station","на станции"],정류장:["the bus stop","на остановке"],공항:["the airport","в аэропорту"],
    학교:["school","в школе"],공원:["the park","в парке"],광장:["the square","на площади"],
    카페:["the café","в кафе"],다리:["the bridge","на мосту"]
  };
  const weather={
    폭풍:["the storm hit","начала шторма"],태풍:["the typhoon hit","начала тайфуна"],
    비:["it started raining","начала дождя"],눈:["it started snowing","начала снегопада"]
  };
  function localNarration(text,to,scene,heading=false){
    if(!["en","ru"].includes(to)||!text||text.length>180||!/[가-힣]/u.test(text))return;
    const body=normalize(text),ru=to==="ru";
    if(heading&&typeof FerryHorde!=="undefined"){
      const institution=FerryHorde.institutionTitle?.(body,to);
      if(institution)return institution;
    }
    // Only strip a publisher suffix if the heading itself is independently
    // present in the page. Keep numbered chapter/volume metadata.
    const parts=heading?body.split(/\s+[·|—]\s+/u):[body];
    if(parts.length>1&&(parts.length!==2||!/^[a-z][a-z .'-]+$/iu.test(parts[1])||
        !scene.split("\n").includes(parts[0])))return;
    const ride=/^(?:(두 사람|둘|그들|우리)(?:은|는|이|가)\s*)?(첫|마지막)\s*(기차|열차|버스|전철|비행기|배|여객선|페리)(?:에\s*(올랐다|탔다))?([.!。]?)$/u.exec(parts[0]);
    if(ride){
      const [,who,when,vehicle,action,end]=ride;
      if(Boolean(who)!==Boolean(action)||!action&&!heading)return;
      if(vehicle==="배"&&!action&&!/(?:부두|선착장|항구|승선|배가\s*(?:곧\s*)?(?:출발|도착|떠나)|배에\s*(?:올랐|탔))/u.test(scene))return;
      const [noun,object,prep,subject=object]=transit[vehicle],first=when==="첫";
      const mark=end==="。" ? "." : end;
      if(!ru){
        const subjects={"두 사람":"The two of them",둘:"They both",우리:"We",그들:"They"};
        return (who?subjects[who]+" boarded the ":"The ")+(first?"first ":"last ")+noun+mark;
      }
      const adjective=subject===object?(first?"первый":"последний"):
        action?(first?"первую":"последнюю"):(first?"первая":"последняя");
      if(!action)return adjective[0].toUpperCase()+adjective.slice(1)+" "+subject+mark;
      const actor=who==="우리"?"Мы":who==="그들"?"Они":"Они оба";
      return actor+" сели "+prep+" "+adjective+" "+object+mark;
    }
    // -기로 했다 expresses an agreement/plan, not a completed meeting.
    const meet=/^(?:(두 사람|둘|그들|우리)(?:은|는|이|가)\s*)?(폭풍|태풍|비|눈)(?:이|가)\s*오기\s*전에\s*(부두|선착장|항구|역|정류장|공항|학교|공원|광장|카페|다리)에서\s*만나기로\s*했다([.。]?)$/u.exec(body);
    if(!meet)return;
    const [,who,event,place,end]=meet,mark=end?".":"";
    if(ru)return (who==="우리"?"Мы ":who?"Они ":"")+(who?"договорились":"Договорились")+
      " встретиться "+meetingPlaces[place][1]+" до "+weather[event][1]+mark;
    return (who==="우리"?"We agreed":who?"They agreed":"The plan was")+" to meet at "+meetingPlaces[place][0]+" before "+weather[event][0]+mark;
  }
  // Spanish first-person agreement is evidence about the speaker. Third
  // person nouns and vocatives are not. Carry it only through a continuous
  // run of captions, never across alternating speech bubbles.
  function spanishVoices(rows){
    const voices=new Map();
    let narrator="";
    for(const row of rows){
      if(!row?.text||row.incomplete){narrator="";continue;}
      if(isEffect(row))continue;
      if(row.lang!=="es"||row.lettering===false){narrator="";continue;}
      if(!caption(row))narrator="";
      const lower=row.text.toLowerCase().replace(/[…\s]+/gu," ");
      const gender=lower.match(/\b(?:yo mism|(?:estoy|soy|yo estaba|me siento|me sentí|me vuelvo|me volví|me quedé) (?:muy |tan |algo |un poco )?(?:sol|cansad|asustad|preocupad|segur|list|nervios|decepcionad|enamorad|confundid|loc|avergonzad|sorprendid|herid|agotad|enfadad|content|casad|solter))([ao])\b/u)?.[1];
      const voice=gender==="a"?"female":gender==="o"?"male":narrator;
      if(voice)voices.set(row,voice);
      if(caption(row))narrator=voice;
    }
    return voices;
  }

  // The same extended reading has to survive a change of crop. Repeated
  // punctuation and uncertain single-glyph marks cannot anchor a repair.
  function confirmedExpansion(prior,first,second,others){
    const weak=prior?.cropped&&!prior.incomplete&&prior.confidence>=.42&&prior.confidence<.56&&prior.text.length>=10;
    if(!prior?.incomplete&&!weak||prior.edited||prior.manual||prior.effect||!prior.ink?.length||
       !first||!second||first.incomplete||second.incomplete||first.effect||second.effect||
       first.lang!==prior.lang||second.lang!==prior.lang||!["zh","ja"].includes(prior.lang))return;
    const fold=s=>normalize(s).normalize("NFKC").replace(/\s+/gu,"");
    const a=fold(prior.text),b=fold(first.text);
    if(b!==fold(second.text)||!/^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}ー\p{P}0-9]+$/u.test(b))return;
    const digits=s=>s.match(/[0-9]+/gu)?.join("/")||"";
    if(digits(a)!==digits(b))return;
    const before=Array.from(a.replace(/\P{L}/gu,"")),after=Array.from(b.replace(/\P{L}/gu,""));
    if(weak){
      // Permit same-length corrections on weak captions only when both
      // independent scales agree on every character and its punctuation.
      if(before.length<9||after.length!==before.length||Math.min(first.confidence,second.confidence)<.78||
         a.replace(/\p{L}/gu,"_")!==b.replace(/\p{L}/gu,"_"))return;
    }else if(before.length<5||after.length<=before.length||after.length>before.length*2+2)return;
    let differences=0;
    for(let i=0;i<before.length;i++)if(before[i]!==after[i]){
      // Neighboring substitutions may be a different name or a shifted
      // line. Only isolated glyph repairs qualify for the second engine.
      if(weak&&i&&before[i-1]!==after[i-1])return;
      if(/[一二三四五六七八九十百千万億亿零不无無没別别]/u.test(before[i]+after[i]))return;
      differences++;
    }
    if(differences>(weak?Math.floor(before.length*.16):prior.confidence<.72&&before.length>=9?1:0))return;
    for(const row of [first,second]){
      if(!(row.confidence>=.53)||!validBox(row.box)||!row.ink?.length||row.ink.length!==prior.ink.length||
          !row.ink.every((line,i)=>validBox(line)&&coverage(line,prior.ink[i])>.72&&coverage(line,first.ink[i])>.86)||
          others.some(r=>r!==prior&&r.box&&coverage(row.box,r.box)>.12))return;
    }
    return first.confidence>=second.confidence?first:second;
  }

  function visible(region){
    return !!region&&!!normalize(region.text)&&(region.edited||region.publisherLine!==undefined||
      region.isolated&&region.confidence>=.94&&/^[가-힣]$/u.test(region.text)||
      region.effect==="illustrated"&&region.confidence>=.75||
      region.effect==="tilted"&&region.graphic?.print&&region.confidence>=.81||sensible(region.text,region.confidence,!!region.cropped));
  }
  return {coverage,normalize,clean,sensible,isEffect,spanishPanel,finish,visible,confirmedExpansion,promotion,promotionHeader,equivalent,needsLettering,translationUnits,changesKoreanQuestion,localReply,reversedOrder,directQuestion,caption,spanishVoices,localInput,localNarration,savedLookup,chapterVocabulary,introduced};
})();
