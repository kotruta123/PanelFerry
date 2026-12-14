// Pictorial sound effects can be wider than speech, sharply sloped,
// surrounded by a glow, or printed as gradient-filled outlines.
const FerryEffects=(()=>{
  // Identify stroke cores. Fine contour lines are too narrow to support
  // a bright stroke on at least three sides at normal panel scale.
  function cores(data,w,h,kind,scale){
    const map=new Uint8Array(w*h),d=Math.max(1,Math.round(scale*.0035));
    const bright=i=>data[i]>200&&data[i+1]>153&&data[i+2]>155;
    const pink=i=>data[i]>180&&data[i]-data[i+1]>86&&data[i+2]-data[i+1]>13;
    for(let y=d;y<h-d;y++)for(let x=d;x<w-d;x++){
      const p=y*w+x,i=p*4;
      const r=data[i],g=data[i+1],b=data[i+2];
      if(kind==="neon"){
        if(r<228||g<181||b<195)continue;
        if(bright(i-d*4)+bright(i+d*4)+bright(i-d*w*4)+bright(i+d*w*4)<3)continue;
      }else if(kind==="ruby"){
        if(r<225||g<170||b<175)continue;
        const n=Math.min(x,w-1-x,y,h-1-y,d*4);
        if(!pink(i+4*n)&&!pink(i-4*n)&&!pink(i+w*4*n)&&!pink(i-w*4*n))continue;
      }else if(kind==="ink"){
        if(r<186||r-g<92||b-g<17||g>116)continue;
      }else if(kind==="dark"){
        if(r>125||g>76||r-b<8||r-g<4)continue;
      }else if(kind==="blue"){
        if(b<38||b-r<33||g-r<6||b>162||r>67||g>117)continue;
      }else if(kind==="violet"){
        if(r-g<17||b-g<18||b<39||g>105||r-b>25)continue;
      }else if(r<150||g<132||b<126||Math.max(r,g,b)-Math.min(r,g,b)>75)continue;
      map[p]=1;
    }
    return map;
  }

  function mark(map,w,queue,start,label){
    let l=start%w,r=l,t=Math.floor(start/w),b=t,count=1;
    map[start]=label;queue[0]=start;
    for(let j=0;j<count;j++){
      const i=queue[j],x=i%w,y=Math.floor(i/w);
      l=Math.min(l,x);r=Math.max(r,x);b=Math.max(b,y);
      for(let row=i-w;row<=i+w;row+=w)for(let k=row-1;k<=row+1;k++){
        if(map[k]===1){map[k]=label;queue[count++]=k;}
      }
    }
    return {l,t,r,b,count};
  }

  // Group adjacent strokes without requiring a horizontal baseline.
  function candidates(mask,w,kind,queue,scale=w){
    const groups=[],narrow=[],gap=scale*.034,verticalGap=kind==="edge"?0:gap;
    let label=2;
    const small=kind==="dark";
    const minArea=scale*scale*({ruby:.0006,dark:.00011,neon:.0006,ink:.002,edge:.002}[kind]||.00045);
    const minSide=scale*(small?.018:.043),minHeight=scale*(small?.022:.05);
    for(let start=0;start<mask.length;start++){
      if(mask[start]!==1)continue;
      let {l,t,r,b,count}=mark(mask,w,queue,start,label);
      const a=r-l+1,d=b-t+1;
      if(count<minArea||count>a*d*(kind==="edge"?.25:.62)||a<minSide||d<minHeight||a>scale*.72||d>scale*1.25){
        // A detached vowel and ellipsis can each be smaller than a whole glyph.
        if(kind==="neon"&&label<250&&a>=scale*.012&&d>=scale*.015&&a<scale*.05&&d<scale*.2&&count>=scale*scale*.00012){
          narrow.push({l,t,r,b,parts:[label++]});
        }else for(let i=0;i<count;i++)mask[queue[i]]=0;
        continue;
      }
      if(label>=252)break;
      const parts=[label++];
      if(kind!=="ink")for(let i=groups.length-1;i>=0;i--){
        const other=groups[i];
        if(l>other.r+gap||r<other.l-gap||t>other.b+verticalGap||b<other.t-verticalGap)continue;
        if(Math.max(r,other.r)-Math.min(l,other.l)>.81*scale)continue;
        l=Math.min(l,other.l);r=Math.max(r,other.r);
        t=Math.min(t,other.t);b=Math.max(b,other.b);
        parts.push(...other.parts);
        groups.splice(i,1);
      }
      groups.push({l,t,r,b,parts});
    }
    // Recover thin vertical strokes only along an established baseline.
    const pieces=narrow.length?narrow.concat(groups).sort((a,b)=>a.l-b.l):[];
    if(pieces.length)groups.sort((a,b)=>a.l-b.l);
    for(const word of groups){
      const height=word.b-word.t+1;
      if(!pieces.length||word.parts.length<2||word.r-word.l<1.35*height)continue;
      const middle=(word.t+word.b)/2;
      for(const next of pieces){
        if(next.l<=word.l||next.r-word.l>scale*.81||next.l-word.r>height*.5||next.b-next.t>height*1.6)continue;
        if(Math.abs((next.t+next.b)/2-middle)>height*.36)continue;
        word.r=Math.max(word.r,next.r);word.t=Math.min(word.t,next.t);word.b=Math.max(word.b,next.b);
        word.parts.push(...next.parts);
      }
    }
    return groups.filter(({l,t,r,b})=>r-l>scale*.09&&b-t>scale*.06);
  }
  function descriptor(mask,w,{l,t,r,b,parts}){
    const a=r-l+1,d=b-t+1;
    const grid=new Uint32Array(160);
    let count=0;
    for(let y=t;y<=b;y++)for(let x=l;x<=r;x++){
      if(!parts.includes(mask[y*w+x]))continue;
      grid[Math.floor((y-t)*10/d)*16+Math.floor((x-l)*16/a)]++;
      count++;
    }
    const density=count/(a*d);
    const vector=Array.from(grid,n=>Math.min(3,Math.round(n*160/count)));
    return {aspect:a/d,density,vector};
  }

  // Normalized 16 x 10 stroke densities handle heavily stretched lettering
  // where isolated syllables are unreadable to the horizontal decoder.
  const shapes=[
    ["털썩","edge",0.24,1.02,"0100111200000000222210210000000211232220010200212102121022121110322113211212131022222203231113100132212131112110022310100121220001100000000030000000000000003000"],
    ["깨물","ruby",0.28,1,"0000003120000000000011230000000002232233000012301203031201321130302103210031231120300221001332210000000012233330000000000222232200000000003232100000000000320000"],
    ["웅성","violet",0,1.42,"1213100000001100300310000000310030221100130131003222100032313100122300003310310021133300333133320020031030022113020003100012001302001100003100310111000000121100"],
    ["크히히히…","neon",0,4.9,"0000010110020000000102112102000002122231230200001311223123020000011312312302000013022232222220222201021111020000033112211202000032000201100200000000010110010000"],
    ["주섬","violet",-.1,1.23,"0012222000000000032231000000000200132332000200120031012220311231003223000333213023101300210210300000210020012331000031000031003000001000003112200000000000232100"],
    ["허억","neon",0.39,1.25,"0000000310000000001000030000000001302113000003000133303300000300133233220000130032301021033132010032301131132123000100013010133100000000221131300000000000011020"],
    ["씨익","edge",0.45,0.87,"0011000230000000012223122000000002121222001200232322223212002222313201302000132000200120212323320000000003333312000000000221122000000000000132000000000000032000"],
    ["크크","dark",0,1.39,"0123333000000000331000200001232111223310023100200310000000122220000133100020002113310011000222103101233001310132013210300102221103100020001200110000002000000010"],
    ["주섬","violet",-0.13,1.29,"0000010000000030001320000000003023332210003002302022222211323020003002210323102101212300030001330121030011012203130003001013000300000300000222220000010000003100"],
    ["딸깍","violet",0.18,1.71,"0000022000000000001112200000000023310232000000301300023000023230020132110132323102132133232122200131132211332212000020210020123300000000000013210000000000002010"],
    ["스아아","neon",0.69,0.76,"0023000000000000003122100000000001012000000000003333000001000000100003332320000000003303233000000000322121000000000000000001313200000000003232320000000000312210"],
    ["후우","neon",0.61,0.73,"0001300000000000000220001000000000033221000000001222233100000000021000030001100021000131132223302333332230000130122231003333333210003000122230000000000110013000"],
    ["터벅","blue",0.21,1.23,"0000001000000000000110200001111002320231010232103322112113231200032210211323021112222022232232321121002222222222011000110211112000000000000020200000000000001110"],
    ["터벅","blue",0.21,1.27,"0000001100000000000010120000101001221132010032303321231203133130023210120332323002231002033322330230000203123222010000000022003100000000000000200000000000000010"],
    ["스으","neon",0.39,1.11,"0003100000000000003331000000000002333330000000001300012000000000300000000023000010000000333330000000000130232033000000023332331000000000123100000000001320000000"],
    ["끼익","violet",0.54,1.24,"0002003000000000033333300000000021323310000000000033130000100000011102222230000000000310330000000000032323200000000000223310000000000000121330000000000000002332"],
    ["허억","violet",0,1.47,"0020000100000010012010030000003002330023012123301333331203133030330012021200303003000303120030330210210203332203003320000012200300000000000000120000000000000001"],
    ["허억","neon",0.64,0.74,"0032000003000000003331012300000023311232230000000320003023000000003332100100003000000001333323300000000300030230000000033222123300000000112200330000000000000030"],
    ["스멀","neon",-0.34,1,"0000000000001300000000000010330000000000233323000020000332302300023331013322330003111200323133121300012100331220220121000013300001310000000200003200000000000000"],
    ["스윽","neon",0.48,.91,"0002300000000000000333300000000000310121000000000230002211333000010122001302302213310000233322103000000013323330000000013232023000000000000003100000000000000300"],
    ["업","ink",.3,.55,"0000000000002320000000000002203000011110001300302120111332112110303100003000320030200002300032101112222322000302000000022221330300000000312133130000000012322122"],
    ["터","ink",-0.3,.63,"0000000000001220000000000000202100000000000210020001112222122002111111221132110231120121122103210001212231230132000033112330003300001333310000130000023100000003"],
    ["빠악","edge",0.54,.58,"0000000121000000100001022000000022122023211100003221223320000110311000333000212111111001221133100000000212133212000000002222232100000000021133100000000000003332"]
  ];
  function classify({aspect,vector},kind){
    let best;
    for(const [text,ink,angle,ratio,template] of shapes){
      if(kind!==ink||Math.abs(aspect/ratio-1)>.18)continue;
      let error=0,sum=0;
      for(let i=0;i<vector.length;i++){
        error+=Math.abs(vector[i]-Number(template[i]));
        sum+=vector[i]+Number(template[i]);
      }
      const score=1-error/sum;
      if(score>=.72&&(!best||score>best.confidence))best={text,angle,confidence:score};
    }
    return best;
  }

  // A glow should be distinct from the art on both ends. White paper
  // inside a hollow letter, and a fragment inside a longer line, fail here.
  function isolated(data,w,{l,t,r,b}){
    const margin=Math.ceil((b-t+1)*.65);
    for(const [left,right] of [[Math.max(0,l-margin),l],[r+1,Math.min(w,r+1+margin)]]){
      if(right-left<margin*.35)return false;
      let bright=0;
      for(let y=t;y<=b;y++)for(let x=left;x<right;x++){
        const p=4*(y*w+x);
        if(data[p]>212&&data[p+1]>168&&data[p+2]>174)bright++;
      }
      if(bright>(b-t+1)*(right-left)*.04)return false;
    }
    return true;
  }
  // Decode previously unseen luminous glyphs on a clean white background.
  // Agreement at two pitches helps reject bright highlights in the artwork.
  async function decode(mask,w,region,readLine){
    const {l,t,r,b,parts}=region;
    const width=r-l+1,height=b-t+1;
    const source=new OffscreenCanvas(width,height),ctx=source.getContext("2d");
    const image=ctx.createImageData(width,height);
    image.data.fill(255);
    for(let y=t;y<=b;y++)for(let x=l;x<=r;x++){
      if(!parts.includes(mask[y*w+x]))continue;
      const i=4*((y-t)*width+x-l);
      image.data.fill(0,i,i+3);
    }
    ctx.putImageData(image,0,0);
    const first=await readLine(0,0,width,height,1,0,source);
    if(first.confidence<.91||!/^[가-힣]{2,5}[.!…]*$/u.test(first.text))return;
    const second=await readLine(0,0,width,height,1.3,0,source);
    if(second.confidence>.85&&first.text===second.text)return {...first,angle:0};
  }

  function nearInk(kind,red,green,blue){
    if(kind==="neon")return Math.min(red,green,blue)>180&&blue>198||
      red>145&&green>105&&blue>204&&blue-red>17&&red-green>9;
    if(kind==="ruby")return red>212&&green>174&&blue>180;
    if(kind==="blue")return blue-red>28&&green-red>7&&blue<186&&red<88&&green<152;
    if(kind==="ink")return red>98&&red-green>94&&green<30&&blue-green>15;
    return Math.max(red,green,blue)<44||red-green>9&&blue-green>10&&green<144;
  }

  // Detection uses strict cores to reject contours in the artwork. Recover
  // connected tips of brush strokes and dark ends of color gradients before
  // masking. Keep just the matching strokes, even when a panel is reloaded.
  function expand(data,w,h,kind,map,group,width){
    const {l,t,r,b,parts}=group;
    const queue=[],pad=Math.ceil(width*.10);
    const left=Math.max(1,l-pad),top=Math.max(1,t-pad);
    const right=Math.min(w-2,r+pad),bottom=Math.min(h-2,b+pad);
    const out=new Uint8Array(w*h);
    for(let y=t;y<=b;y++)for(let x=l;x<=r;x++){
      const i=y*w+x;
      if(parts.includes(map[i])){queue.push(i);out[i]=1;}
    }
    let x1=l,y1=t,x2=r,y2=b;
    if(kind==="neon"&&parts.length>=2){
      // A violet aura may be brighter than the thin final strokes. Seed
      // their tips only inside an existing cluster of luminous letters.
      for(let y=t;y<=b;y++)for(let x=l;x<=r;x++){
        const i=y*w+x,p=4*i;
        if(!out[i]&&data[p]>199&&data[p+1]>166&&data[p+2]>235){
          out[i]=1;queue.push(i);
        }
      }
    }
    if(["neon","blue","violet","ink","ruby"].includes(kind)){
      for(let j=0;j<queue.length;j++){
        const p=queue[j];
        for(let row=p-w;row<=p+w;row+=w)for(let q=row-1;q<=row+1;q++){
          if(out[q])continue;
          const i=4*q;
          if(!nearInk(kind,data[i],data[i+1],data[i+2]))continue;
          const x=q%w,y=Math.floor(q/w);
          if(x<left||x>right||y<top||y>bottom)continue;
          x1=Math.min(x,x1);x2=Math.max(x,x2);
          y1=Math.min(y,y1);y2=Math.max(y,y2);
          queue.push(q);out[q]=1;
        }
      }
    }
    return {out,x1,y1,x2,y2};
  }

  function darkInk(data,w,h){
    const map=new Uint8Array(w*h);
    for(let i=0;i<map.length;i++){
      const p=4*i;
      if(data[p]<95&&data[p+1]<95&&data[p+2]<95)map[i]=1;
    }
    // Keep neighboring rows separate in the connected component scan.
    for(let i=0;i<map.length;i+=w)map[i]=map[i+w-1]=0;
    return map;
  }

  // A black brushstroke in a sound effect sits inside a narrow white rim.
  // Distinguish it from ordinary black print on white paper by sampling
  // both the immediate perimeter and the artwork just outside the rim.
  function brushGroups(data,w,h,queue){
    const map=darkInk(data,w,h),groups=[];
    const d=Math.max(2,Math.round(w*.004)),rim=Math.round(w*.012);
    const gap=Math.round(w*.037);
    const bright=i=>data[4*i]>201&&data[4*i+1]>201&&data[4*i+2]>201;
    const steps=[1,-1,w,-w];
    const bounds=[];
    let label=2;
    for(let start=0;start<map.length;start++){
      if(map[start]!==1)continue;
      let {l,t,r,b,count}=mark(map,w,queue,start,label);
      const a=r-l+1,c=b-t+1;
      let edge=0,light=0,dark=0,colored=0;
      // Avoid merging in the ruler or hairline at a cut panel edge.
      if(l>1&&t>0&&r<w-2&&b<h-1&&count>w*w*.00012&&a>w*.008&&c>w*.012&&a<w*.60&&c<w*.60){
        for(let j=0;j<count;j++){
          const i=queue[j],p=i*4;
          if(Math.max(data[p],data[p+1],data[p+2])-Math.min(data[p],data[p+1],data[p+2])>16)colored++;
          for(const s of steps){
            if(map[i+s]===label)continue;
            edge++;
            if(bright(i+d*s)){
              light++;
              if(!bright(i+rim*s)&&!map[i+rim*s])dark++;
            }
          }
        }
      }
      if(!edge||light/edge<.58||colored>count*.25){
        for(let j=0;j<count;j++)map[queue[j]]=0;
        continue;
      }
      bounds[label]=[l,t,r,b,start];
      const parts=[label++];
      if(label>250)break;
      for(let j=groups.length-1;j>=0;j--){
        const other=groups[j];
        if(l>other.r+gap||r<other.l-gap||t>other.b+gap||b<other.t-gap)continue;
        if(Math.max(r,other.r)-Math.min(l,other.l)>.78*w)continue;
        l=Math.min(l,other.l);r=Math.max(r,other.r);t=Math.min(t,other.t);b=Math.max(b,other.b);
        parts.push(...other.parts);
        edge+=other.edge;light+=other.light;dark+=other.dark;
        groups.splice(j,1);
      }
      groups.push({l,t,r,b,parts,edge,light,dark});
    }
    return {map,bounds,groups:groups.filter(g=>{
      const a=g.r-g.l+1,c=g.b-g.t+1;
      return g.parts.length>=2&&g.parts.length<=18&&a>w*.085&&c>w*.07&&
        a<w*.68&&c<w*.5&&a>c*.62&&a<c*3.1&&g.dark>g.edge*(c>w*.24?.055:.16)&&
        g.dark<g.edge*.56&&g.light>g.edge*.79;
    })};
  }

  // Only submit a joined strip to neural OCR when an outlined word
  // actually spans the join. Ordinary panel edges need no extra read.
  function crossesBrush(data,w,h){
    const {map,bounds,groups}=brushGroups(data,w,h,new Int32Array(w*h));
    return groups.some(g=>g.t<h/2-3&&g.b>h/2+3&&brushWord(g,map,w,bounds));
  }

  function brushWord(group,map,w,bounds){
    const {l,t,r,b,parts}=group;
    const a=r-l+1,c=b-t+1;
    let left=0,right=0,nl=0,nr=0,count=0;
    for(let y=t;y<=b;y++)for(let x=l;x<=r;x++){
      if(!parts.includes(map[y*w+x]))continue;
      count++;
      if(x<l+.38*a){left+=y;nl++;}
      if(x>r-.38*a){right+=y;nr++;}
    }
    if(!nl||!nr||count<a*c*.13||count>a*c*.43)return;
    const angle=Math.atan((right/nr-left/nl)/(.62*a));
    // Three small diagonal taps after a longer cry count as an ellipsis.
    const dots=parts.map(k=>bounds[k]).filter(([x,y,u,v])=>
      x>l+a*.46&&y>t+c*.62&&u-x<c*.20&&v-y<c*.24);
    const ellipsis=dots.length===3&&a<c*1.35;
    return {...group,count,angle,ellipsis,readWidth:ellipsis?Math.min(...dots.map(p=>p[0]))-l+Math.round(.08*c):a};
  }

  // On hand lettering the horizontal recognizer can mistake a shared
  // vowel or consonant for its neighbor. Only repair known sound forms
  // when the original has a confirmed white outline.
  function brushText(text,ellipsis){
    const word=text.replace(/\s+/gu,"");
    if(ellipsis&&/^(?:슥|슬|즉)[.…]*$/u.test(word))return "슥…";
    if(/^힐[쯤꿈끔폼]$/u.test(word))return "힐끔";
    if(/^[멤멍멈]칫$/u.test(word))return "멈칫";
    if(/^저[박벽백]$/u.test(word))return "저벅";
    if(word==="성금")return "성큼";
    return word;
  }

  async function decodeBrush(map,w,word,readLine){
    const {l,t,b,parts,angle,readWidth:a,ellipsis}=word;
    const c=b-t+1;
    const crop=new OffscreenCanvas(a,c),ctx=crop.getContext("2d");
    const pixels=ctx.createImageData(a,c);
    pixels.data.fill(255);
    for(let y=t;y<=b;y++)for(let x=l;x<l+a;x++){
      if(!parts.includes(map[y*w+x]))continue;
      const i=4*((y-t)*a+x-l);
      pixels.data.fill(0,i,i+3);
    }
    ctx.putImageData(pixels,0,0);
    const votes=new Map();
    const settings=ellipsis?[[2.1,0],[2.25,0],[2.6,0]]:[[1.3,0],[1.7,0],[1.7,-.17],[1.3,-.17]];
    if(w<500&&!ellipsis)settings.push([1.3,0,true],[1.7,0,true],[2.1,0,true]);
    for(const [stretch,rotation,small] of settings){
      const width=Math.round(a+c*(small?.1:ellipsis||angle>.15?.2:Math.abs(rotation)*.27));
      const height=Math.round(small?c*.93:c-Math.abs(rotation)*a*.6);
      const reading=await readLine((a-width)/2,(c-height)/2,width,height,stretch,rotation,crop);
      const text=brushText(reading.text,ellipsis);
      if(!/^[가-힣]{1,5}[!?…]*$/u.test(text)||reading.confidence<.64)continue;
      const prior=votes.get(text);
      if(prior&&Math.max(prior,reading.confidence)>=.74){
        return {text,angle,confidence:Math.max(prior,reading.confidence)};
      }
      votes.set(text,reading.confidence);
    }
  }

  async function outlinedWords(data,w,h,queue,readLine){
    const {map,bounds,groups}=brushGroups(data,w,h,queue);
    const found=[];
    let attempts=0;
    for(const group of groups){
      if(attempts>=5)break;
      const word=brushWord(group,map,w,bounds);
      if(!word)continue;
      attempts++;
      const reading=await decodeBrush(map,w,word,readLine);
      if(!reading)continue;
      found.push({...word,...reading});
    }
    const rows=[];
    found.sort((a,b)=>a.l-b.l);
    while(found.length){
      const word=found.shift();
      const {l}=word;
      const pair=[word];
      // An expansive impact can have a syllable on either side of a
      // character. Require both readings before replacing the pair.
      if(word.text.length===1){
        const height=word.b-word.t+1;
        const right=found.find(other=>other.text.length===1&&other.l>word.r&&other.l-word.r<height&&
          height>w*.2&&Math.abs((other.t+other.b)-(word.t+word.b))<height&&
          Math.abs(other.b-other.t-height)<height*.35);
        if(!right)continue;
        pair.push(right);
        found.splice(found.indexOf(right),1);
      }
      const top=Math.min(...pair.map(p=>p.t)),bottom=Math.max(...pair.map(p=>p.b)),right=pair.at(-1).r;
      const seeds=pair.flatMap(p=>p.parts.map(id=>{
        const start=bounds[id][4];
        return [start%w-l,Math.floor(start/w)-top];
      }));
      const ink=pair.map(p=>[p.l-l,p.t-top,p.r-p.l+1,p.b-p.t+1,p.angle]);
      const count=pair.reduce((sum,p)=>sum+p.count,0);
      const graphic={kind:"brush",width:w,seeds,count,ink};
      const box=[l/w,top/h,(right-l+1)/w,(bottom-top+1)/h];
      rows.push({text:pair.map(p=>p.text).join(""),confidence:Math.min(...pair.map(p=>p.confidence)),box,effect:"illustrated",graphic});
    }
    return rows;
  }
  function brushContour(data,w,h,graphic,box){
    const map=darkInk(data,w,h),queue=new Int32Array(w*h);
    let count=0;
    for(const [x,y] of graphic.seeds){
      const start=Math.round(box[1]+y)*w+Math.round(box[0]+x);
      if(map[start]!==1)return null;
      count+=mark(map,w,queue,start,2).count;
    }
    if(Math.abs(count-graphic.count)>graphic.count*.12)return null;
    for(let i=0;i<map.length;i++)map[i]=map[i]===2?1:0;
    return map;
  }

  async function detect(data,w,h,readLine){
    const step=Math.max(2,Math.floor(w/160));
    let warm=0,cool=0,dark=0;
    for(let y=0;y<h;y+=step)for(let x=0;x<w;x+=step){
      const i=(y*w+x)*4;
      const r=data[i],g=data[i+1],b=data[i+2];
      if(r>130&&r-g>70)warm++;
      if(b>48&&b-g>20&&g<110)cool++;
      if(r<125&&g<76&&r-b>=8&&r-g>=4)dark++;
    }
    const kinds=[];
    if(warm>40||cool>50)kinds.push("neon");
    if(warm>40)kinds.push("ink","edge","ruby");
    if(cool>50)kinds.push("blue","violet");
    if(dark>24)kinds.push("dark");
    if(!kinds.length&&!readLine)return [];
    const queue=new Int32Array(w*h);
    const out=readLine?await outlinedWords(data,w,h,queue,readLine):[];
    let attempts=0;
    for(const kind of kinds){
      const mask=cores(data,w,h,kind,w);
      for(const group of candidates(mask,w,kind,queue)){
        const {l,t,r,b,parts}=group;
        const {density,aspect,vector}=descriptor(mask,w,group);
        if(density<.04||density>.35)continue;
        let reading=classify({aspect,vector},kind);
        if(!reading&&readLine&&kind==="neon"&&parts.length>=3&&density>.09&&aspect>=1&&attempts<2&&isolated(data,w,group)){
          attempts++;
          reading=await decode(mask,w,group,readLine);
        }
        if(!reading)continue;
        const {text,confidence,angle}=reading;
        const {x1,y1,x2,y2}=expand(data,w,h,kind,mask,group,w);
        const box=[x1/w,y1/h,(x2-x1+1)/w,(y2-y1+1)/h];
        const core=[l-x1,t-y1,r-l+1,b-t+1];
        out.push({text,confidence,box,effect:"illustrated",graphic:{kind,angle,width:w,core}});
      }
    }
    return out;
  }
  // Outlined lettering has a bright rim and a colored interior. Closing
  // small JPEG gaps lets a flood from the edge distinguish the two sides.
  function fillStrokes(mask,w,h,gap){
    const stack=new Int32Array(w*h);
    let used=0;
    function open(p){
      if(mask[p]<=gap||mask[p]===255)return;
      mask[p]=255;stack[used++]=p;
    }
    for(let x=0;x<w;x++){open(x);open((h-1)*w+x);}
    for(let y=0;y<h;y++){open(y*w);open(y*w+w-1);}
    while(used){
      const p=stack[--used];
      if(p%w)open(p-1);
      if((p+1)%w)open(p+1);
      if(p>=w)open(p-w);
      if(p+w<w*h)open(p+w);
    }
    for(let i=0;i<mask.length;i++)mask[i]=mask[i]===255?0:1;
  }
  // Continue the predominant hatch direction through textured repairs.
  // Favor matching samples on both sides, fading out as the gap widens.
  function texture(data,w,h,mask,limit,rgba){
    const costs=new Float64Array(17),pairs=new Uint32Array(17);
    for(let i=8;i<mask.length-8*w-8;i+=3){
      if(mask[i]<limit||Math.abs(data[i*4+1]-data[i*4+13])<22)continue;
      for(let dx=-8;dx<=8;dx++){
        const j=i+8*w+dx;
        if(mask[j]<limit)continue;
        costs[dx+8]+=Math.abs(data[i*4+1]-data[j*4+1]);
        pairs[dx+8]++;
      }
    }
    const scores=costs.map((s,i)=>pairs[i]>80?s/pairs[i]:Infinity);
    const best=Math.min(...scores);
    const mean=scores.reduce((sum,cost)=>sum+cost)/scores.length;
    if(best>45||best>.82*mean)return;
    const slope=(scores.indexOf(best)-8)/8;
    for(let p=0;p<mask.length;p++){
      if(mask[p]>=limit)continue;
      const x=p%w,y=Math.floor(p/w),offset=Math.round(slope*y);
      function end(direction){
        for(let d=direction;Math.abs(d)<=72;d+=direction){
          const dx=Math.round(slope*(y+d))-offset;
          if(x+dx<0||x+dx>=w||y+d<0||y+d>=h)return;
          if(mask[p+w*d+dx]>=limit)return (p+w*d+dx)*4;
        }
      }
      const top=end(-1),bottom=end(1);
      if(top===undefined&&bottom===undefined)continue;
      const t=top??bottom,b=bottom??top;
      const similarity=Math.max(0,1-Math.abs(data[t+1]-data[b+1])/120);
      const distance=Math.min(Math.abs(p*4-t),Math.abs(b-p*4))/(w*4);
      const blend=.82*similarity*Math.max(0,1-distance/84);
      for(let c=0;c<3;c++){
        const value=(data[t+c]+data[b+c])/2;
        rgba[p*4+c]=(1-blend)*rgba[p*4+c]+blend*value;
      }
    }
  }

  // Close the entire outline before splitting it back into separate images.
  function contour(data,w,h,graphic,box,spread){
    if(graphic?.kind==="brush")return brushContour(data,w,h,graphic,box);
    if(!graphic?.core)return null;
    const {kind,width}=graphic;
    const map=cores(data,w,h,kind,width);
    const groups=candidates(map,w,kind,new Int32Array(w*h),width);
    const [left,top,a,b]=graphic.core;
    const x=box[0]+left,y=box[1]+top;
    const word=groups.find(({l,t,r,b:bottom})=>Math.abs(l-x)+Math.abs(t-y)+Math.abs(r-x-a)+Math.abs(bottom-y-b)<width*.04);
    if(!word)return null;
    const {out:mask}=expand(data,w,h,kind,map,word,width);
    if(kind==="edge"||kind==="ink"){
      for(let i=0;i<mask.length;i++)mask[i]=mask[i]?0:254;
      spread(mask,w);
      fillStrokes(mask,w,h,Math.max(2,Math.round(width*.005)));
    }
    return mask;
  }

  // Brush letters frequently straddle the top or side of an illustrated
  // panel. Reconstruct the margin and rule from their unmasked ends,
  // keeping their colors out of the samples used to restore the artwork.
  function paperEdge(data,w,h,mask,radius,vertical=false){
    const tones=[];
    const length=vertical?w:h,breadth=vertical?h:w;
    let rule=-1;
    for(let y=0;y<length;y++){
      const row=[];
      for(let x=0;x<breadth;x++){
        const i=vertical?x*w+y:y*w+x;
        if(mask[i]>=2*radius)row.push(data[i*4+1]);
      }
      if(row.length<breadth*.09)return;
      row.sort((a,b)=>a-b);
      const median=row[Math.floor(row.length/2)];
      if(rule===-1&&median<190)rule=y;
      if(rule!==-1){
        if(y-rule>radius*1.6)return;
        if(row[Math.floor(row.length*.70)]>45){
          if(y-rule>=2)return tones;
          if(y>rule)return;
        }
      }
      tones.push(median);
    }
  }

  function grain(data,w,h,mask,limit,rgba,start){
    // Reuse high-frequency samples from either side of the erased strokes.
    const samples=new Int16Array(w);
    for(let y=start;y<h;y++){
      let total=0;
      for(let x=1;x<w-1;x++){
        const i=y*w+x;
        if(mask[i-1]<limit||mask[i]<limit||mask[i+1]<limit)continue;
        const p=4*i+1;
        const detail=data[p]-(data[p-4]+data[p+4])*.5;
        if(Math.abs(detail)<42)samples[total++]=detail;
      }
      if(total<24)continue;
      let state=Math.imul(y,2654435761);
      for(let x=0;x<w;x++){
        const i=y*w+x;
        if(mask[i]>=limit)continue;
        state=(Math.imul(state,1664525)+1013904223)>>>0;
        const detail=samples[(state>>>8)%total]*1.3;
        for(let c=0;c<3;c++)rgba[i*4+c]+=detail;
      }
    }
  }
  function bridgeBrush(data,w,h,mask,limit,rgba,start,bridgeEdges){
    const src=data.subarray(start*w*4),edge=mask.subarray(start*w),out=rgba.subarray(start*w*4);
    const copy=out.slice();
    bridgeEdges(src,w,h-start,edge,limit,copy);
    for(let i=w+1;i<edge.length-w-1;i++){
      if(edge[i]>=limit-1)continue;
      for(let c=0;c<3;c++){
        const d=4*i+c;
        const blended=(copy[d-4]+copy[d+4]+copy[d-4*w]+copy[d+4*w]+2*copy[d])/6;
        out[d]=blended*.72+out[d]*.28;
      }
    }
  }

  function layer(data,w,h,graphic,box,restorePaper,spread,joined,bridgeEdges){
    const strokes=joined||contour(data,w,h,graphic,box,spread);
    if(!strokes||strokes.length!==w*h)return null;
    const {kind,angle,width}=graphic;
    const mask=Uint8Array.from(strokes,value=>value?0:254);
    spread(mask,w);
    const radius=Math.max(3,Math.round(width*({brush:.011,neon:.014,ruby:.011,ink:.009,edge:.008}[kind]||.012)));
    const rows=Array.from({length:h},(_,y)=>data.slice(y*w*4,y*w*4+3));
    // On dark panels the red glow can extend well beyond the outline.
    if(kind==="ink"&&rows.reduce((sum,c)=>sum+c[1],0)<h*72){
      for(let y=2*radius;y<h-2*radius;y++)for(let x=2*radius;x<w-2*radius;x++){
        const i=y*w+x;
        if(mask[i]>radius*3)continue;
        const r=data[4*i],g=data[4*i+1],b=data[4*i+2];
        if(g<40&&r<115&&r-g>26&&r-b>15)mask[i]=0;
      }
      spread(mask,w);
    }
    const edge=kind==="brush"&&paperEdge(data,w,h,mask,radius);
    const start=edge?edge.length:0;
    let rgba;
    if(edge){
      rgba=new Uint8ClampedArray(data.length);
      rgba.set(restorePaper(data.subarray(start*w*4),w,h-start,mask.subarray(start*w),radius,rows.slice(start),true,true),start*w*4);
      for(let y=0;y<start;y++)for(let x=0;x<w;x++){
        const i=y*w+x;
        if(mask[i]<radius*2)rgba.fill(edge[y],i*4,i*4+3);
      }
      if(graphic.ink.length===2)grain(data,w,h,mask,2*radius,rgba,start);
      else if(bridgeEdges)bridgeBrush(data,w,h,mask,2*radius,rgba,start,bridgeEdges);
    }else{
      const side=kind==="brush"&&paperEdge(data,w,h,mask,radius,true);
      const samples=side?mask.slice():mask;
      if(side)for(let y=0;y<h;y++)samples.fill(0,y*w,y*w+side.length);
      rgba=restorePaper(data,w,h,samples,radius,rows,true,true);
      if(side)for(let y=0;y<h;y++)for(let x=0;x<side.length;x++){
        const i=y*w+x;
        if(mask[i]<radius*2)rgba.fill(side[x],i*4,i*4+3);
      }
    }
    if(kind==="ink"||kind==="edge")texture(data,w,h,mask,2*radius,rgba);
    const colors=[0,0,0];
    let count=0;
    for(let i=0;i<mask.length;i++){
      if(mask[i]>=2*radius)continue;
      rgba[i*4+3]=255*(radius*2-mask[i])/radius;
      if(kind==="neon"?mask[i]===Math.round(radius*.55):mask[i]===0){
        for(let c=0;c<3;c++)colors[c]+=data[i*4+c];
        count++;
      }
    }
    const rgb=colors.map(c=>Math.round(c/Math.max(1,count)));
    const accent=kind==="ruby"?"#d80941":"rgb("+rgb.join(",")+")";
    if(kind==="brush"){
      const ink=graphic.ink.map(([x,y,a,b,slope])=>[x+box[0],y+box[1],a,b,slope]);
      return {rgba,kind,ink,foreground:"#060606"};
    }
    return {rgba,angle,kind,accent,foreground:"#fff"};
  }

  function paintBrush(ctx,{ink,w:width,h:height},text){
    let [l,t,w,h,angle]=ink[0];
    let xCenter=l+w/2,yCenter=t+h/2;
    if(ink.length===2){
      // Latin and Cyrillic words need a continuous baseline. Follow the
      // centers of the syllables but leave the character below visible.
      const [x,y,a,b]=ink[1];
      angle=Math.atan2(y+b/2-yCenter,x+a/2-xCenter);
      w=x+a-l;
      h=Math.min(h,b)*.82;
      xCenter=l+w/2;
      yCenter=(yCenter+y+b/2)/2-h*.23;
    }
    const trailing=/(?:…|\.\.\.)$/u.test(text);
    if(trailing)yCenter+=h*.12;
    const size=Math.round(Math.min(w,h));
    ctx.save();
    ctx.font="italic 900 "+size+"px system-ui, sans-serif";
    ctx.textBaseline="alphabetic";
    const m=ctx.measureText(text);
    const a=m.actualBoundingBoxLeft+m.actualBoundingBoxRight;
    const b=m.actualBoundingBoxAscent+m.actualBoundingBoxDescent;
    const x=(m.actualBoundingBoxLeft-m.actualBoundingBoxRight)/2;
    const y=(m.actualBoundingBoxAscent-m.actualBoundingBoxDescent)/2;
    const scale=Math.min(w/a,h/b),vertical=Math.min(scale*(trailing?2.95:2.15),h*.79/b);
    // Include the rotated rim when lettering against a physical page edge.
    const sine=Math.abs(Math.sin(angle)),cosine=Math.cos(angle);
    const wide=(a+size*.09+b*.08)*scale,tall=(b+size*.09)*vertical;
    const dx=(wide*cosine+tall*sine)/2,dy=(tall*cosine+wide*sine)/2;
    const fit=Math.min(1,width/(dx*2),height/(dy*2));
    xCenter=Math.max(dx*fit,Math.min(width-dx*fit,xCenter));
    yCenter=Math.max(dy*fit,Math.min(height-dy*fit,yCenter));
    ctx.translate(xCenter,yCenter);ctx.rotate(angle);
    ctx.scale(scale*fit,vertical*fit);
    ctx.transform(1,0,-.08,1,0,0);
    ctx.lineJoin="round";
    ctx.lineWidth=size*.09;
    ctx.strokeStyle="#fff";ctx.fillStyle="#050505";
    ctx.strokeText(text,x,y);
    ctx.fillText(text,x,y);
    ctx.restore();
  }

  function paint(canvas,ctx,layer,text){
    const {w,h,kind,angle}=layer;
    const pixels=ctx.createImageData(w,h);
    pixels.data.set(layer.rgba);ctx.putImageData(pixels,0,0);
    if(kind==="brush"){
      paintBrush(ctx,layer,text);
      return canvas;
    }
    ctx.translate(w/2,h/2);ctx.rotate(angle);
    const size=Math.round(Math.min(w,h)*.6);
    ctx.font="italic 900 "+size+"px system-ui, sans-serif";
    ctx.textBaseline="alphabetic";
    const m=ctx.measureText(text);
    const a=m.actualBoundingBoxLeft+m.actualBoundingBoxRight;
    const b=m.actualBoundingBoxAscent+m.actualBoundingBoxDescent;
    if(!a||!b)return null;
    const vertical=kind==="ink"?3.2:kind==="edge"?2.1:1.15;
    const sine=Math.abs(Math.sin(angle)),cosine=Math.cos(angle);
    const scale=.90*Math.min(w/(a*cosine+vertical*b*sine),h/(a*sine+vertical*b*cosine));
    ctx.scale(scale,scale*vertical);
    const x=(m.actualBoundingBoxLeft-m.actualBoundingBoxRight)/2;
    const y=(m.actualBoundingBoxAscent-m.actualBoundingBoxDescent)/2;
    const rim=kind==="edge",glow=kind==="neon"||kind==="ruby";
    ctx.shadowColor=glow?layer.accent:kind==="ink"?"#f40052":"#fff";
    ctx.shadowBlur=Math.max(3,size*scale*(glow?.18:.08));
    ctx.lineJoin="round";
    ctx.lineWidth=size*(rim?.045:.07);
    ctx.strokeStyle=glow?layer.accent:kind==="ink"?"#dc0343":"#fff";
    ctx.strokeText(text,x,y);
    ctx.shadowBlur=0;
    if(glow)ctx.fillStyle="#fff9ff";
    else if(!rim&&kind!=="ink")ctx.fillStyle=layer.accent;
    else{
      const gradient=ctx.createLinearGradient(0,-b/2,0,b/2);
      gradient.addColorStop(0,rim?"#1b050b":"#fff");
      gradient.addColorStop(1,rim?"#b41524":"#ee0039");
      ctx.fillStyle=gradient;
    }
    ctx.fillText(text,x,y);
    return canvas;
  }
  return {detect,crossesBrush,contour,layer,paint};
})();
