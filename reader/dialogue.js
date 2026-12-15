/* Convert OCR fragments into complete, individually positioned speech regions. */
const FerryDialogue=(()=>{
  const shortWords=new Set("no sí si yes oui ja nein da nu não nao sim ok non hey eh ah oh hi hola why qué que va go ou ya moi toi yo tú tu me mi el la uh да нет ах ой ну эх ок ага 嗯 啊 呃 喔 はい うん いや ええ 응 네 아니 왜 뭐 어 예 아 야 아냐 아님 अरे".split(" "));
  const spanishShort=new Set("me mi te ti tu yo tú él el la lo le se sí si no qué que".split(" "));
  const east=/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u;
  const normalize=s=>String(s||"").normalize("NFC").replace(/[\p{Cc}]/gu," ").replace(/\s+/gu," ").trim();
  const key=s=>normalize(s).toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu,"");
  function clean(s,lang){
    let result=normalize(s).replace(/(?:\.(?: *\.)* *)?…+(?: *\.)*|\.(?: *\.){2,}/gu,"…")
      .replace(/\s*([,.!?:;…])/gu,"$1").replace(/…(?=[\p{L}¡¿])/gu,"… ");
    if(lang==="en")result=result.replace(/^\|(?=\s+(?:am|was|do|did|have|had|can|will|would|should|could)(?:n['’]t)?\b)/iu,"I");
    if(lang==="ja"||lang==="zh"){
      result=result.replace(/([\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}ー])\s+(?=[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}ー。！？、，])/gu,"$1");
    }
    if(lang==="es"){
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
  function sensible(s,confidence,cropped=false){
    const value=normalize(s);
    if(value.length>900||value.length<1||!Number.isFinite(confidence))return false;
    const letters=value.match(/\p{L}/gu)||[];
    if(!letters.length)return false;
    if(letters.length<4&&!east.test(value)){
      if(cropped&&confidence>=.55&&/^mmm(?:\.{2,}|…)$/iu.test(value))return true;
      if(confidence>=(cropped?.69:.88)&&/^(?:…\s*)?(?:¿[A-ZÑÁÉÍÓÚÜ]{1,3}\?|¡[A-ZÑÁÉÍÓÚÜ]{1,3}!)$/iu.test(value))return true;
      if(/^(?:ven|voy|ve|tío|tía|él|run)$/u.test(key(value)))return confidence>=(cropped?.86:.91);
      return shortWords.has(key(value))&&confidence>=(cropped?.66:.84);
    }
    if(cropped&&confidence>=.68&&/^[aeiou]{2,}…\s*[aeiou]{2,}h[.…!]*$/iu.test(value))return true;
    if(cropped&&/^(?:헉|꾹|흠|흥|헐|앗|악|헛|윽|읍|헴|츄|츕)[.·…!?]*$/u.test(value)&&confidence>=.85)return true;
    if(cropped&&confidence>=.86&&/^(?:그|으|어|저|아|음|뭐|왜)[.…]{1,6}$/u.test(value))return true;
    if(cropped&&confidence>=.91&&/^[何誰私俺僕君你我他她好是没无行来走不嗯啊えあおうん][!?！？…。]+$/u.test(value))return true;
    if(cropped&&confidence>=.94&&/^[가-힣][!?]$/u.test(value))return true;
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
    const top=rows.filter(row=>row.box?.length===4&&row.box[1]+row.box[3]<=Math.min(.42,width*.75/height));
    if(!top.some(row=>/\b[a-z0-9-]+\s*\.\s*(?:c[o0]m|net|org|club)\b/i.test(row.text)))return 0;
    return promotion(top.map(row=>row.text).join(" "))?Math.max(...top.map(row=>row.box[1]+row.box[3])):0;
  }
  function equivalent(a,b,lettering=false){
    if(lettering&&/[¡¿]/u.test(a)!==/[¡¿]/u.test(b))return false;
    return !!key(a)&&key(a)===key(b);
  }
  function needsLettering(region){
    return !!region.translated?.trim()&&!region.translationIssue&&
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
    for(const row of rows){
      if(!row.graphic?.print||!validBox(row.box)||!visible(row))continue;
      if(printed.some(prior=>prior.text===row.text&&coverage(prior.box,row.box)>.7))continue;
      printed.push({...row,lang:force||detect(row.text,spanish?"es":row.lang||hint)});
    }
    const dedup=[];
    for(const row of rows){
      const text=normalize(row.text);
      if(!validBox(row.box)||!text||text.length>900||row.box[2]*width<7||row.box[3]*height<6)continue;
      if(row.graphic?.print||printed.some(r=>coverage(r.box,row.box)>.6))continue;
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

  function visible(region){
    return !!region&&!!normalize(region.text)&&(region.edited||
      region.isolated&&region.confidence>=.94&&/^[가-힣]$/u.test(region.text)||
      region.effect==="illustrated"&&region.confidence>=.75||
      region.effect==="tilted"&&region.graphic?.print&&region.confidence>=.81||sensible(region.text,region.confidence,!!region.cropped));
  }
  return {coverage,normalize,clean,sensible,spanishPanel,finish,visible,promotion,promotionHeader,equivalent,needsLettering,translationUnits,changesKoreanQuestion};
})();
