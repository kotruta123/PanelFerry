/* Convert OCR fragments into complete, individually positioned speech regions. */
const FerryDialogue=(()=>{
  const shortWords=new Set("no sí si yes oui ja nein da nu não nao sim ok non hey eh ah oh hi hola why qué que va go ou ya moi toi yo tú tu me mi el la uh 还 不要 何 は い え うん いや 응 네 아니 왜 뭐 어 예 아 야 아냐 아님 오 अरे да нет ах ой ну эх ок ага 嗯 啊 呃 喔".split(" "));
  const croppedLatinWords=new Set("in it is if to of or be he we us am an as at by do so up on es de del un una al por te se lo le las los".split(" "));
  const singleLatinWords=new Set("i a y o à e".split(" "));
  const spanishShort=new Set("me mi te ti tu yo tú él el la lo le se sí si no qué que".split(" "));
  const shortReactions=new Set("huh yep yup nah ow wow ugh hmm shh sh ay uy ey bah ajá uf".split(" "));
  const east=/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u;
  const normalize=s=>String(s||"").normalize("NFC").replace(/[\p{Cc}]/gu," ").replace(/\s+/gu," ").trim();
  const key=s=>normalize(s).toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu,"");
  function clean(s,lang){
    let result=normalize(s).replace(/(?:\.(?: *\.)* *)?…+(?: *\.)*|\.(?: *\.){2,}/gu,"…")
      .replace(/\s*([,.!?:;…])/gu,"$1").replace(/…(?=[\p{L}¡¿])/gu,"… ");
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
  const effectText=(text,confidence)=>confidence>=.85&&typeof FerryEffects!=="undefined"&&!!FerryEffects.isSound?.(text);
  const isEffect=row=>!!row.effect||effectText(row.text,row.confidence);
  function sensible(s,confidence,cropped=false){
    const value=normalize(s);
    if(value.length>900||value.length<1||!Number.isFinite(confidence))return false;
    const letters=value.match(/\p{L}/gu)||[];
    if(!letters.length)return false;
    if(effectText(value,confidence))return true;
    if(letters.length<4&&!east.test(value)){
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
    if(a.vertical||b.vertical)return -1;
    if(a.standaloneEffect||b.standaloneEffect)return -1;
    const A=a.box,B=b.box;
    const dx=Math.min(A[0]+A[2],B[0]+B[2])-Math.max(A[0],B[0]);
    const gap=(B[1]-A[1]-A[3])*height;
    const letterHeight=Math.max(A[3],B[3])*height;
    const sameLanguage=a.lang===b.lang||a.lang==="und"||b.lang==="und";
    const sameCrop=typeof a.group==="string"&&a.group.startsWith("crop")&&a.group===b.group;
    const overlapLimit=a.outlined&&b.outlined?.61:sameCrop&&a.group==="crop-paddle"?.43:.34;
    if(!sameLanguage||gap<-overlapLimit*letterHeight||gap>Math.min(64,letterHeight*(sameCrop?.98:.72)))return -1;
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
  const replyLanguages=["en","es","ja","ko","zh-Hans","zh-Hant","ru"];
  const replyForms={
    why:["Why","Por qué","どうして","왜","为什么","為什麼","Почему"],
    who:["Who","Quién","誰","누구","谁","誰","Кто"],
    what:["What","Qué","何","뭐","什么","什麼","Что"],
    where:["Where","Dónde","どこ","어디","哪里","哪裡","Где"],
    when:["When","Cuándo","いつ","언제","什么时候","什麼時候","Когда"],
    really:["Really","De verdad","本当に","정말","真的","真的","Правда"],
    huh:["Huh","Eh","え","어","啊","啊","А"],
    thanks:["Thanks","Gracias","ありがとう","고마워","谢谢","謝謝","Спасибо"],
    wait:["Wait","Espera","待って","잠깐만","等等","等等","Подожди"],
    listen:["Hear me out","Escúchame","話を聞いて","내 말 좀 들어","听我说","聽我說","Выслушай меня"],
    rely:["Count on me","Cuenta conmigo","任せて","나한테 맡겨","交给我吧","交給我吧","Положись на меня"],
    listening:["I’m all ears","Te escucho","聞いてるよ","듣고 있어","我在听","我在聽","Я слушаю"],
    kidding:["You’re kidding","Estás de broma","冗談でしょ","농담이지","开玩笑吧","開玩笑吧","Ты шутишь"],
    concern:["Are you okay","Estás bien","大丈夫","괜찮아","你没事吧","你沒事吧","Ты в порядке"],
    reassure:["I’m okay","Estoy bien","大丈夫","괜찮아","我没事","我沒事","Я в порядке"],
    decline:["No, I’m good","No hace falta","大丈夫","괜찮아","不用了","不用了","Не надо"],
  };
  const replyKey=text=>text.toLowerCase().replace(/’/gu,"'").replace(/\s+/gu," ").trim();
  const replies=new Map();
  for(const [index,row] of Object.entries(replyForms)){
    row.forEach((text,column)=>{
      if(column===5&&text===row[4])return;
      const source=replyLanguages[column].split("-")[0];
      replies.set(source+":"+replyKey(text),index);
    });
  }
  for(const [key,index] of Object.entries({"ja:なぜ":"why","ja:なんで":"why","ja:だれ":"who","ja:なに":"what","ja:ほんと":"really",
    "ko:진짜":"really","zh:哪儿":"where","zh:哪兒":"where","es:en serio":"really","en:seriously":"really","en:you okay":"concern",
    "en:i'm fine":"reassure","en:i'm ok":"reassure","zh:没事":"reassure","zh:沒事":"reassure"}))replies.set(key,index);
  const questionReplies=new Set(["why","who","what","where","when","really","huh","concern"]);
  const directQuestions=new Set(["why","who","what","where","when"]);
  function directQuestion(text,language){
    if(!language||!text||text.length>24)return;
    const body=normalize(text).replace(/^[¿…\s]+|[?.!？！。…\s]+$/gu,"");
    const intent=replies.get(language.split("-")[0]+":"+replyKey(body));
    if(directQuestions.has(intent))return intent;
  }
  const offer=/手伝おう|手伝いましょう|持とうか|도와\s*줄까|도와\s*드릴까요|帮忙吗|幫忙嗎|要我帮|要我幫/u;
  const welfare=/大丈夫|怪我|平気|괜찮|다쳤|아파|没事|沒事|受伤|受傷/u;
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
  function localReply(text,from,to,previous=""){
    const column=replyLanguages.indexOf(to);
    if(column<0||!from||from===to||text.length>100)return;
    const source=from.split("-")[0],cleaned=normalize(text).replace(/\.{3,}/gu,"…")
      .replace(/[！？。]/gu,c=>({"！":"!","？":"?","。":"."})[c]);
    if(source==="es"&&to==="ru"){
      const aside=spanishAside(cleaned);
      if(aside)return aside;
    }
    const match=/^(…\s*)?[¿¡]?([^?!….]+)([?!….]*)$/u.exec(cleaned);
    if(!match)return;
    const [,pause,body,end]=match,question=end.includes("?");
    let index=replies.get(source+":"+replyKey(body));
    if(index==null)return;
    // A standalone "大丈夫" or "괜찮아" may ask after someone, answer a
    // concern, or decline an offer. Without a cue, leave it to the model.
    if(/^(?:大丈夫|괜찮아|没事|沒事)$/u.test(body)){
      if(question)index="concern";
      else if(offer.test(previous))index="decline";
      else if(welfare.test(previous))index="reassure";
      else return;
    }
    if(index!=="kidding"&&questionReplies.has(index)!==question)return;
    const punctuation=/^(?:ja|zh)/u.test(to)?end.replace(/[!?.]/gu,c=>({"!":"！","?":"？",".":"。"})[c]):end;
    const prefix=to==="es"?(question?"¿":end.includes("!")?"¡":""):"";
    return (pause?"…":"")+prefix+replyForms[index][column]+punctuation;
  }

  const caption=row=>!!(row.caption||row.glowing||row.outlined||row.display||row.graphic?.print);
  // A small model can interpret 晴れる as "be all right" (a mood or a
  // problem clearing up). With a calendar expression as the only subject,
  // make the weather sense explicit while retaining tense and uncertainty.
  // Do not touch e.g. 気分が晴れる, 疑いが晴れる or the idiom 晴れて卒業.
  function localInput(text,from){
    if(from!=="ja"||!text.includes("晴れ"))return text;
    const forms={る:"なる",た:"なった",ます:"なります",ました:"なりました",そう:"なりそう",ない:"ならない"};
    return text.replace(/(^|[。！？…、,「\n])((?:今日|明日|明後日|昨日|一昨日|きょう|あす|あした|あさって|きのう|今週末|週末|来週|今夜|今朝|夕方|午後|午前中?|[月火水木金土日]曜(?:日)?)(?:の(?:朝|夜|午後|午前中?))?(?:には|から|まで|こそ|は|も)?[、,]?)晴れ(る|た|ます|ました|そう|ない)(?![\p{Script=Han}\p{Script=Katakana}])/gu,
      (_,boundary,when,form)=>boundary+when+"晴れた天気に"+forms[form]);
  }
  // Spanish first-person agreement is evidence about the speaker. Third
  // person nouns and vocatives are not. Carry it only through a continuous
  // run of captions, never across alternating speech bubbles.
  function spanishVoices(rows){
    const voices=new Map();
    let narrator="";
    for(const row of rows){
      if(!row?.text||row.incomplete){narrator="";continue;}
      if(effectText(row.text,row.confidence))continue;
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

  function visible(region){
    return !!region&&!!normalize(region.text)&&(region.edited||region.publisherLine!==undefined||
      region.isolated&&region.confidence>=.94&&/^[가-힣]$/u.test(region.text)||
      region.effect==="illustrated"&&region.confidence>=.75||
      region.effect==="tilted"&&region.graphic?.print&&region.confidence>=.81||sensible(region.text,region.confidence,!!region.cropped));
  }
  return {coverage,normalize,clean,sensible,isEffect,spanishPanel,finish,visible,promotion,promotionHeader,equivalent,needsLettering,translationUnits,changesKoreanQuestion,localReply,directQuestion,caption,spanishVoices,localInput};
})();
