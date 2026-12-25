/* One worker per active scan, with one warm model available for the next chapter. */
const FerryPaddle=(()=>{
  let parked,idle;
  function acquire(){
    clearTimeout(idle);
    const worker=parked||new Worker("paddle-worker.js");
    parked=null;return worker;
  }
  const brokenSyllable=/[ㄱ-ㅎㅏ-ㅣ][가-힣]|[가-힣][ㄱ-ㅎㅏ-ㅣ]/u;
  function tiles(width,height){
    if(!Number.isFinite(width)||!Number.isFinite(height)||width<140||height<1||width*height>64000000)return [];
    if(height<=width*2.8&&width*height<=8500000)return [{top:0,height}];
    const size=Math.min(height,Math.floor(Math.min(width*2.4,4000000/width)));
    const overlap=Math.min(Math.round(width*.24),Math.floor(size*.22));
    const count=1+Math.ceil((height-size)/(size-overlap));
    if(count>48||size<64)return [];
    return Array.from({length:count},(_,i)=>({top:Math.round(i*(height-size)/(count-1)),height:size}));
  }
  // When the detector has localized just a few weak lines in a large
  // panel, another full-page neural pass spends most of its time reading
  // the same good bubbles. Keep generous context around each weak line.
  function retryTiles(width,height,boxes){
    if(!boxes?.length||boxes.length>4||width*height<300000||width*height>64000000)return;
    const plan=[];
    let pixels=0;
    for(const [x,y,w,h] of boxes){
      if(![x,y,w,h].every(Number.isFinite)||w<=0||h<=0||x<0||y<0||x+w>1.001||y+h>1.001)return;
      const dx=Math.max(56,width*.12,height*h*2),dy=Math.max(42,width*.065,height*h*1.5);
      const left=Math.max(0,Math.floor(x*width-dx)),top=Math.max(0,Math.floor(y*height-dy));
      const right=Math.min(width,Math.ceil((x+w)*width+dx)),bottom=Math.min(height,Math.ceil((y+h)*height+dy));
      const area=(right-left)*(bottom-top);
      pixels+=area;
      if(right-left<140||area>1500000||pixels>width*height*.35)return;
      plan.push({left,top,width:right-left,height:bottom-top});
    }
    return plan;
  }
  function mergeTiles(rows){
    const result=[];
    for(const row of rows){
      const key=row.text.normalize("NFC").replace(/\s/gu,"");
      const at=result.findIndex(other=>other.text.normalize("NFC").replace(/\s/gu,"")===key&&FerryDialogue.coverage(row.box,other.box)>.65);
      if(at<0)result.push(row);else if(row.confidence>result[at].confidence)result[at]=row;
    }
    return result.sort((a,b)=>a.box[1]-b.box[1]||a.box[0]-b.box[0]);
  }
  function scanner(){
    // A second detector scale uses the same original pixels for illustrated
    // effects. Keep these readings for the retry while the image is alive.
    const artwork=new WeakMap();
    let worker,failed=false,closed=false,rejectPending,cancelTimer;
    function close(reuse=false){
      closed=true;
      cancelTimer?.();
      if(reuse&&worker&&!failed&&!rejectPending&&!parked){
        // A completed worker can keep the ONNX sessions, but never a page
        // listener or an in-flight reply. Cancellation still terminates it.
        worker.onmessage=worker.onerror=null;
        parked=worker;
        idle=setTimeout(()=>{parked?.terminate();parked=null;},20000);
      }else worker?.terminate();
      worker=null;
      rejectPending?.(Error("Scan stopped."));
    }
    async function read(img,detail,focus){
      const width=img.naturalWidth,height=img.naturalHeight;
      const targeted=retryTiles(width,height,focus),plan=targeted||tiles(width,height);
      if(failed||closed||!self.OffscreenCanvas||!self.createImageBitmap||!plan.length)return;
      try{
        worker??=acquire();
        const collected=[],retained=artwork.get(img)||new Map();
        for(const [index,tile] of plan.entries()){
          const left=tile.left||0,span=tile.width||width;
          const image=plan.length===1&&!targeted?await createImageBitmap(img):await createImageBitmap(img,left,tile.top,span,tile.height);
          if(closed){image.close();return;}
          const rows=await new Promise((resolve,reject)=>{
          rejectPending=reject;
          const expire=()=>reject(Error("OCR timeout"));
          if(typeof FerryDevice!=="undefined"&&FerryDevice.deadline)cancelTimer=FerryDevice.deadline(expire,45000);
          else{
            const timer=setTimeout(expire,45000);
            cancelTimer=()=>clearTimeout(timer);
          }
          worker.onmessage=({data})=>{
            cancelTimer();
            if(data.error)reject(Error(data.error));else resolve(data.rows);
          };
          worker.onerror=event=>{cancelTimer();reject(Error(event.message));};
          const target=targeted&&focus[index];
          const area=target&&[target[0]*width-left,target[1]*height-tile.top,target[2]*width,target[3]*height];
          try{worker.postMessage({image,detail,area,artwork:targeted?[]:retained.get(index)},[image]);}catch(error){image.close();reject(error);}
          });
          if(closed)return;
          if(!targeted)retained.set(index,rows.filter(r=>r.isolated||["illustrated","glow","rose"].includes(r.effect)));
          for(const row of rows){
            const [x,y,w,h]=row.box;
            // A cut line belongs to the overlapping neighboring tile.
            if(tile.top>0&&y<.002||tile.top+tile.height<height&&y+h>.998)continue;
            const box=[(left+x*span)/width,(tile.top+y*tile.height)/height,w*span/width,h*tile.height/height];
            // A cropped neighbor or a clipped detail must never replace a
            // confirmed line. Artwork remains owned by the full-page pass.
            if(targeted&&(row.effect||left>0&&x<.004||left+span<width&&x+w>.996||
              FerryDialogue.coverage(box,focus[index])<.6))continue;
            collected.push({...row,box});
          }
        }
        if(!targeted)artwork.set(img,retained);
        return plan.length===1?collected:mergeTiles(collected);
      }catch{
        failed=true;close();
      }finally{rejectPending=null;}
    }
    // Both detector presets cap enlargement at 1.6x. On smaller images
    // their raster and the CTC crops are byte-identical; a second scan
    // cannot add information. A focused crop can still use a different detector grid.
    const canRefine=(img,focus)=>Math.max(img.naturalWidth,img.naturalHeight)*1.6>1472||
      !!retryTiles(img.naturalWidth,img.naturalHeight,focus);
    return {read,close,canRefine};
  }
  // The isolated block is a second opinion on the syllable. A matching
  // full line can also contain punctuation outside that tight crop.
  function punctuated(row,block){
    if(!block.isolated||row.effect||row.confidence<.94)return false;
    const text=FerryDialogue.clean(row.text,"ko");
    return text.startsWith(block.text)&&/^[가-힣][!?…~.]+$/u.test(text)&&
      FerryDialogue.sensible(text,row.confidence,true)&&FerryDialogue.coverage(row.box,block.box)>.6;
  }
  // The isolated-letter recognizer can read one perfectly printed syllable
  // inside a caption with higher confidence than the line reader. A matching
  // glyph at the same baseline corroborates the sentence, not a second reply.
  function containsBlock(line,block){
    if(!block.isolated||line.isolated||line.effect||line.confidence<.82||
      !/^[가-힣]$/u.test(block.text)||!line.text.includes(block.text)||
      !/[가-힣].*[가-힣]/u.test(line.text))return false;
    const [,t,w,h]=line.box,[,y,a,b]=block.box;
    return w>=a*1.65&&b>=h*.54&&b<=h*1.2&&Math.abs(t+h/2-y-b/2)<h*.23&&
      FerryDialogue.coverage(line.box,block.box)>.85;
  }
  // A second scale can recover a clipped syllable but lose another line in the same panel.
  function reconcile(rows,retry){
    const merged=rows.slice();
    for(const row of retry){
      if(row.confidence<.60||!/[가-힣]/u.test(row.text))continue;
      // Slanted baselines can overlap the neighboring row more than halfway.
      // Compare all matches so the first row cannot absorb the next reading.
      let match=-1,best=0;
      for(const [index,other] of merged.entries()){
        const coverage=FerryDialogue.coverage(row.box,other.box);
        if(coverage<=.60)continue;
        const area=row.box[2]*row.box[3],otherArea=other.box[2]*other.box[3];
        const score=coverage*Math.min(area,otherArea)/Math.max(area,otherArea);
        if(score>best){best=score;match=index;}
      }
      if(match<0){
        merged.push(row);
        continue;
      }
      const prior=merged[match];
      if(punctuated(row,prior)||containsBlock(row,prior))merged[match]=row;
      if(prior.display||prior.isolated||punctuated(prior,row)||containsBlock(prior,row))continue;
      if(row.display||row.isolated){
        merged[match]=row;
        continue;
      }
      const before=prior.text.replace(/\s/gu,""),after=row.text.replace(/\s/gu,"");
      const expands=after.length>before.length&&after.includes(before);
      const shrinks=before.length>after.length&&before.includes(after);
      const broken=brokenSyllable.test(before),stillBroken=brokenSyllable.test(after);
      if(stillBroken&&!broken)continue;
      const recovers=!/[가-힣]/u.test(before)||prior.confidence<.60||broken&&!stillBroken;
      const gain=row.confidence-prior.confidence;
      if(recovers||expands&&gain>=-.15||gain>(shrinks?.15:0))merged[match]=row;
    }
    return merged.sort((a,b)=>a.box[1]-b.box[1]||a.box[0]-b.box[0]);
  }
  // Dense handwriting on props can yield a few disconnected syllables
  // among dozens of weak symbols. Never assemble these into a new sentence.
  function backgroundFragments(rows,width,height){
    const pieces=rows.filter(r=>!r.effect&&!r.isolated&&!r.display&&!r.onPaper&&!r.outlined&&
      r.box[2]<.16&&r.box[3]*height<width*.062&&!/[?!？！]/u.test(r.text));
    const noise=new Set(pieces.filter(r=>r.confidence<.74&&/[a-zA-Z0-9ㄱ-ㅎ]/u.test(r.text)));
    if(noise.size<6)return;
    const fragments=new Set();
    for(const row of pieces){
      if(row.confidence>=.9&&/[가-힣]{2}/u.test(row.text))continue;
      const [x,y,w,h]=row.box;
      if(w*width>=4.2*h*height)continue;
      let total=0,weak=0;
      for(const other of pieces){
        if(Math.abs(other.box[0]-x)>=.44||Math.abs(other.box[1]-y)*height>=width*.5)continue;
        total++;
        if(noise.has(other))weak++;
        if(total>=12&&weak>=6){fragments.add(row);break;}
      }
    }
    return fragments;
  }
  // Numbered uniforms: two small, separate labels on the same baseline.
  // An isolated family name in this setting is not a verb or a title.
  // Keep the number itself out of the translation and chapter vocabulary.
  function badge(row,rows,width,height){
    if(row.effect||row.ink?.length!==1||!/^[가-힣]{2,3}$/u.test(row.text))return false;
    const [x,y,w,h]=row.box;
    if(w>.28||w*width<1.45*h*height||w*width>3.7*h*height)return false;
    const candidate=rows.find(r=>!r.effect&&!r.onPaper&&!r.outlined&&r.text===row.text&&
      FerryDialogue.coverage(r.box,row.box)>.94);
    if(!candidate)return false;
    return rows.some(r=>{
      if(r.effect||r.onPaper||r.outlined||r.confidence<.72||!/^[$S]?\d{2,6}$/u.test(r.text))return false;
      const [l,t,a,b]=r.box,gap=Math.max(l-x-w,x-l-a);
      if((r.text.length<3||a<w*.6)&&l+a<.99&&l>.01)return false;
      return gap>w*.15&&gap<w*3&&a<w*1.65&&b>=h*.65&&b<=h*1.4&&Math.abs(t+b/2-y-h/2)<=h*.32;
    });
  }
  function regions(rows,width,height){
    const accepted=[],uncertain=[];
    let rescan=false;
    const weak=new Set();
    const refine=row=>{rescan=true;weak.add(row.box);};
    const marks=rows.filter(r=>r.wordmark);
    if(marks.length){
      rows=rows.filter(r=>!marks.some(mark=>FerryDialogue.coverage(r.box,mark.box)>.4));
      if(!rows.some(r=>/[가-힣]/u.test(r.text))){
        accepted.signature=true;
        return accepted;
      }
    }
    // Narrow end cards can contain only a right-aligned credit column.
    // Keep those names out of the story and its translation history.
    if(height<width&&rows.length>=4&&rows.every(r=>r.box[0]>.5)){
      const credits=rows.map(r=>r.text).join(" ");
      if(/원작/u.test(credits)&&/각색/u.test(credits)&&/그림|작화/u.test(credits)&&/제작/u.test(credits)){
        accepted.signature=true;
        return accepted;
      }
    }
    // A colored outline inside a complete caption can also decode as a
    // shorter sound. Prefer the whole line when it contains that fragment.
    const lettering=rows.filter(r=>r.effect&&!rows.some(line=>!line.effect&&line.confidence>=.8&&
      line.box[2]>r.box[2]*1.6&&line.text.replace(/\s/gu,"").length>=r.text.length+2&&
      FerryDialogue.coverage(line.box,r.box)>.8));
    const blocks=rows.filter(row=>row.isolated&&!rows.some(full=>punctuated(full,row)||containsBlock(full,row)));
    const background=backgroundFragments(rows,width,height);
    for(let row of rows){
      if(background?.has(row))continue;
      if(row.effect||lettering.some(word=>FerryDialogue.coverage(word.box,row.box)>.4))continue;
      if(row.isolated&&!blocks.includes(row))continue;
      if(!row.isolated&&blocks.some(block=>row.box[2]<block.box[2]*1.6&&FerryDialogue.coverage(row.box,block.box)>.6))continue;
      const [x,y,w,h]=row.box;
      // Textures and partial inscriptions cut by two edges are unsafe to
      // erase. A single cut can still be recovered with the adjacent strip.
      if((x===0||x+w>=.999)&&(y===0||y+h>=.999)&&w<.23&&h*height<width*.1&&
        !row.outlined&&!row.onPaper&&row.confidence<.94)continue;
      // Tiny lettering under a publisher mark can otherwise block the
      // adjacent speech and keep a successful scan in the retry queue.
      if(h*height<width*.055&&w<.17&&(
        /^뉴(?:엑|액스|토|툰)[가-힣]{0,3}$/u.test(row.text)||
        h*height<width*.03&&/^(?:엑)?스[트툰]$/u.test(row.text)||
        rows.some(other=>/^(?:TOON|TO|ERON)$/iu.test(other.text)&&
          Math.abs(other.box[0]+other.box[2]/2-x-w/2)<.09&&y>other.box[1]&&y-other.box[1]<h*2.2)))continue;
      if(!row.text&&w>.35&&rows.some(other=>other.outlined&&FerryDialogue.coverage(row.box,other.box)>.3))refine(row);
      // At high magnification the circles in a groan can be read as
      // punctuation alone. Check the other scale before discarding them.
      if(/^[•·ㅇoO0.]{2,}$/u.test(row.text)&&row.confidence<.65&&w*width>h*height*1.6)refine(row);
      // A low row of dots is often decoded as a string of zeroes.
      if(/^[oO0.·…]{3,}$/u.test(row.text)){
        const line=accepted.at(-1);
        if(line&&h<line.box[3]*.68&&y-line.box[1]<line.box[3]*1.65&&
          Math.abs(x+w/2-line.box[0]-line.box[2]/2)<line.box[2]*.28){
          line.text+="…";
          line.box[3]=y+h-line.box[1];
        }
        continue;
      }
      // The Korean consonant ㅇ is indistinguishable from an O in many fonts.
      // Require a large printed question and a Korean panel for this reading.
      if(/^[O0ㅇ][?？]$/u.test(row.text)&&row.confidence>=.93&&row.onPaper&&
        h*height>=width*.075&&rows.some(r=>r.confidence>=.85&&/[가-힣]{2}/u.test(r.text))){
        row={...row,text:"ㅇ?"};
      }
      const shorthand=row.confidence>=.86&&/^(?:ㅇ\?|ㅅㅂ|ㄷㄷ|ㅋㅋ|ㅎㅎ|ㄴㄴ|ㅇㅇ)$/u.test(row.text);
      const letters=shorthand?1:row.text.match(/[가-힣]/gu)?.length||0;
      // Vertical speed lines often decode as a row of identical strokes.
      // Retain genuine stammers with punctuation or a confident reading.
      if(!row.outlined&&row.confidence<.74&&/^[이일영]?[이]{2,}$/u.test(row.text)&&h*height<width*.07)continue;
      if(letters>=2&&brokenSyllable.test(row.text))refine(row);
      // Outlined, one-syllable reactions can initially look like a digit and punctuation.
      if(letters<=1&&row.confidence<.90&&/[!?？！]/u.test(row.text)&&
          h*height<=width*.13&&w*width<=h*height*3)refine(row);
      const emphasis=(letters>=2||row.display||letters===1&&row.onPaper&&row.confidence>=.94)&&/[!?？！]/u.test(row.text);
      if(emphasis&&row.confidence<.82)refine(row);
      // A slanted shout can fill a burst balloon. Require both a strong
      // recognition and a light paper background at this size.
      const reaction=letters>=2&&/[.。…]$/u.test(row.text)&&row.confidence>=.9;
      const shout=(emphasis||reaction)&&row.onPaper&&row.confidence>=.86&&w*width>h*height*1.35;
      const largeLine=letters>=2&&row.confidence>=.76&&h*height>width*.22&&h*height<width*.31&&
        rows.some(other=>other!==row&&other.confidence>=.86&&/[가-힣]{2}/u.test(other.text)&&
          Math.abs(other.box[0]+other.box[2]/2-x-w/2)<.10&&
          other.box[3]>=h*.46&&Math.abs(other.box[1]-y)<1.35*h);
      const maxHeight=shout?.42:largeLine?.31:row.outlined?.30:emphasis?.26:.22;
      if(!letters||Math.round(h*height)>Math.round(width*maxHeight)||w*width<.72*h*height)continue;
      if(h*height>width*.13&&row.confidence<.94&&/^([가-힣])\1+$/u.test(row.text))continue;
      if(row.confidence<.60){
        // A repeating border pattern at a panel edge can be decoded as
        // several identical syllables. Keep punctuation and outlined cries.
        if(!row.outlined&&!row.onPaper&&row.confidence<.48&&(x===0||x+w>=.999)&&
          w*width>h*height*4&&/^([가-힣])\1{2,}[가-힣]?$/u.test(row.text))continue;
        // Isolated oversized effects next to a bubble are not another horizontal dialogue line.
        if(letters>=2&&h*height>=width*.10&&row.confidence<.45&&!emphasis)refine(row);
        else if(letters>=2&&(h*height<width*.12||w*width>h*height*1.7))uncertain.push(row.box);
        continue;
      }
      // Separate words on a baseline can arrive in detection order, right to left.
      const neighbor=accepted.find(line=>{
        if(row.paperTone&&line.paperTone&&row.paperTone!==line.paperTone)return false;
        const [l,t,a,b]=line.box;
        const gap=Math.max(l-x-w,x-l-a)*width;
        const unit=Math.min(h,b);
        const repeated=letters===1&&row.text===line.text&&Math.min(row.confidence,line.confidence)>.9;
        return gap>=(repeated?-.4*unit*height:-2)&&gap<unit*height*.7&&Math.abs(t+b/2-y-h/2)<unit*.35;
      });
      if(neighbor){
        const [l,t,a,b]=neighbor.box;
        neighbor.text=x<l?row.text+" "+neighbor.text:neighbor.text+" "+row.text;
        neighbor.box=[Math.min(l,x),Math.min(y,t),Math.max(x+w,l+a)-Math.min(l,x),Math.max(t+b,y+h)-Math.min(y,t)];
        neighbor.confidence=(neighbor.confidence+row.confidence)/2;
      }else accepted.push({...row,box:row.box.slice(),cropped:true,lang:"ko",
        paddleFragment:letters===1&&row.confidence>=(row.text.endsWith("…")?.78:.85),group:"crop-paddle"});
    }
    const result=FerryDialogue.finish(accepted,width,height,()=>"ko","ko");
    for(const word of lettering){
      if(result.some(other=>FerryDialogue.coverage(word.box,other.box)>.5))continue;
      result.push({...word,lang:"ko",cropped:true,ink:[word.box]});
    }
    if(lettering.length)result.sort((a,b)=>a.box[1]-b.box[1]||a.box[0]-b.box[0]);
    // Staff credits use aligned columns. A partial OCR pass would translate
    // the artists' names as dialogue and paint over the neighboring column.
    const credits=result.find(r=>/채색\s*\/\s*배경/u.test(r.text)&&/명암|채색\s*보조/u.test(r.text));
    if(credits||result.some(r=>/각색.*그림.*원작/u.test(r.text))){
      for(let i=result.length-1;i>=0;i--){
        const row=result[i];
        const [x,y,w,h]=row.box;
        const inColumn=credits&&x>.45&&w<.4&&h*height<width*.2&&Math.abs(y-credits.box[1])*height<width*.32;
        if(inColumn||/각색.*그림.*원작/u.test(row.text))result.splice(i,1);
      }
      if(!result.length)result.signature=true;
    }
    // Keep an artist's signature with the contact details immediately below it.
    if(result.length===1&&/^[가-힣]{2,8}$/u.test(result[0].text)){
      const [x,y,w,h]=result[0].box;
      const below=rows.filter(({box:[l,t,a]})=>t>=y+h&&t<y+h*3&&l<x+w&&l+a>x);
      if(below.some(r=>/^@\w/u.test(r.text))&&below.some(r=>/\S@\S+\.\w/u.test(r.text))){
        result.pop();
        result.signature=true;
      }
    }
    for(const r of result){
      r.paddle=true;
      // Handwritten Hangul can be decoded as a digit plus Latin strokes.
      // Preserve mixed-language labels, measurements and actual model
      // numbers. An isolated damaged syllable inside Hangul needs review.
      if(r.sourceLines?.some(line=>/^[가-힣][3E][Hh][,，.?!]$/u.test(line))&&
        r.sourceLines.some(line=>/^[가-힣 ]{4,}[.,!?…]*$/u.test(line))){
        r.incomplete=true;r.uncertainScript=true;refine(r);
      }
      if(!badge(r,rows,width,height))continue;
      r.nameBadge=true;
      const [x,,w]=r.box;
      if(r.confidence<.85||x<.012||x+w>.988)r.incomplete=true;
    }
    // A name next to a sender/recipient header is a proper noun, even
    // when its spelling is also a common verb. Never assume other fields
    // or ordinary three-syllable dialogue are names.
    for(const row of result){
      if(!row.field||row.confidence<.93||!(/^[가-힣]{3}$/u.test(row.text)))continue;
      const [x,y,,h]=row.box;
      const label=result.filter(r=>r.field&&r.confidence>=.9&&r.box[0]<x&&
        Math.abs(r.box[1]+r.box[3]/2-y-h/2)<h*.38).sort((a,b)=>b.box[0]-a.box[0])[0];
      if(label&&/^(?:받는\s*사람|보내는\s*사람|이름|성명)$/u.test(label.text))row.nameBadge=true;
    }
    // A weak duplicate in the middle of a confirmed line is already covered.
    const uncovered=uncertain.filter(box=>!result.some(r=>r.ink.some(line=>FerryDialogue.coverage(box,line)>.65))&&
      !accepted.some(r=>r.confidence>=.9&&FerryDialogue.coverage(box,r.box)>.94&&
        result.some(other=>other.text.includes(r.text.replace(/[,.!?…]$/u,""))&&FerryDialogue.coverage(other.box,r.box)>.7)));
    for(const r of result)if(r.uncertainScript)uncovered.push(r.box);
    result.review=uncovered.length>0;
    if(result.review)result.uncertain=uncovered;
    result.rescan=rescan;
    if(weak.size)result.focus=[...new Set([...weak,...uncovered])];
    return result;
  }
  return {scanner,regions,reconcile,tiles,mergeTiles};
})();
