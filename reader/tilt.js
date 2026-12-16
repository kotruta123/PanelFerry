// Read slanted display type by fitting a baseline through luminous stroke
// edges. Keep coordinates in the original page for the replacement mask.
const FerryTilt=(()=>{
  const redInk=(r,g,b)=>r>174&&r-g>84&&r-b>72&&Math.abs(g-b)<54;
  const brownInk=(r,g,b)=>r>=90&&r<176&&g>=46&&g<123&&b<100&&r-g>=24&&r-g<=77&&g-b>=7;
  const RED=1,LABEL=2,SIGN=3,FOIL=4;
  function coloredRows(pixels,width,height,impactOnly=false){
    // Separate strong red ink from dark type on yellow or sepia caption paper.
    // An inexpensive survey avoids allocating a second mask for monochrome art.
    const warm=i=>pixels[i]>170&&pixels[i+1]>132&&pixels[i]-pixels[i+2]>44&&pixels[i+1]-pixels[i+2]>24;
    const red=i=>redInk(pixels[i],pixels[i+1],pixels[i+2]);
    let paper=0,crimson=0;
    for(let y=2;y<height;y+=5)for(let i=4*(y*width+2),end=4*(y+1)*width;i<end;i+=20){
      if(warm(i))paper++;
      if(red(i))crimson++;
    }
    if((impactOnly||paper<width*.18)&&crimson<width*.026)return [];
    const mask=new Uint8Array(width*height);
    for(let n=0,i=0;n<mask.length;n++,i+=4){
      const r=pixels[i],g=pixels[i+1],b=pixels[i+2];
      if(crimson>=width*.026&&red(i))mask[n]=RED;
      else if(!impactOnly&&paper>=width*.18){
        if(r<115&&g<110&&b<108&&Math.abs(r-g)<26)mask[n]=LABEL;
        else if(brownInk(r,g,b))mask[n]=SIGN;
      }
    }
    const glyphs=[],queue=new Int32Array(mask.length);
    for(let n=0;n<mask.length;n++){
      const kind=mask[n];
      if(!kind)continue;
      let l=width,r=0,t=height,b=0,count=1;
      queue[0]=n;mask[n]=0;
      for(let k=0;k<count;k++){
        const index=queue[k],x=index%width,y=(index-x)/width;
        l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y);
        for(let j=Math.max(0,y-1);j<=Math.min(height-1,y+1);j++){
          for(let i=Math.max(0,x-1);i<=Math.min(width-1,x+1);i++){
            const next=j*width+i;
            if(mask[next]===kind){mask[next]=0;queue[count++]=next;}
          }
        }
      }
      r++;b++;
      const w=r-l,h=b-t;
      if(l<3||t<3||r>width-3||b>height-3||count<14||h<(impactOnly?3:7)||h>width*(kind===RED?.26:.08)||
         w>h*(impactOnly?10:4)||count<w*h*(impactOnly?.10:.16))continue;
      if(kind!==RED){
        let samples=0;
        for(let x=l;x<r;x+=2){
          if(warm(4*((t-3)*width+x)))samples++;
          if(warm(4*((b+2)*width+x)))samples++;
        }
        if(samples<Math.ceil(w/2)*1.10)continue;
      }
      glyphs.push({kind,l,t,r,b,w,h,count,x:(l+r)/2,y:(t+b)/2});
    }
    if(impactOnly)return impactGroups(glyphs,width);
    // Cluster glyphs along candidate slopes, then fit each baseline to the
    // letters themselves. Short leading and trailing exclamations skew the fit.
    const proposals=[];
    for(const kind of [RED,LABEL,SIGN]){
      const letters=glyphs.filter(g=>g.kind===kind).sort((a,b)=>a.l-b.l);
      if(letters.length<3||letters.length>480)continue;
      for(const slope of kind===LABEL?[0]:[-.48,-.4,-.32,-.24,-.16,-.08,0,.08,.16,.24,.32,.4,.48]){
        const rows=[];
        for(const g of letters){
          const y=g.y-slope*g.x;
          const line=rows.findLast(c=>g.l-c.r<c.h*(kind===SIGN?.65:1.1)&&g.l>=c.r-g.h*.46&&
            Math.abs(c.y-y)<=Math.max(c.h,g.h)*.39&&Math.max(c.h,g.h)<2.5*Math.min(c.h,g.h));
          if(!line){rows.push({kind,l:g.l,r:g.r,t:g.t,b:g.b,h:g.h,y,glyphs:[g]});continue;}
          line.glyphs.push(g);
          line.r=Math.max(line.r,g.r);line.t=Math.min(line.t,g.t);line.b=Math.max(line.b,g.b);
          line.y+=(y-line.y)/line.glyphs.length;
          line.h+=(g.h-line.h)/line.glyphs.length;
        }
        for(const row of rows){
          const {l,r,t,b,h,glyphs}=row,w=r-l;
          if(glyphs.length<(kind===RED?3:kind===LABEL?6:2)||w<Math.max(width*.07,h*(kind===RED?2.3:kind===SIGN?4:5)))continue;
          if(glyphs.reduce((n,g)=>n+g.count,0)<w*h*.17)continue;
          let x=0,y=0,xx=0,xy=0;
          const tall=kind===RED?glyphs.filter(g=>g.h>=.85*h):glyphs;
          if(tall.length<2)continue;
          for(const g of tall){x+=g.x;y+=g.y;xx+=g.x*g.x;xy+=g.x*g.y;}
          const n=tall.length,fit=(xy-x*y/n)/(xx-x*x/n);
          const mid=(l+r)/2,center=y/n+fit*(mid-x/n);
          if(!Number.isFinite(fit)||Math.abs(fit)>.58||kind===SIGN&&Math.abs(fit)<.10)continue;
          proposals.push({kind,x:mid,y:center,slope:fit,w,h,rect:[l,t,r,b],n});
        }
      }
    }
    const result=[];
    for(const row of proposals.sort((a,b)=>b.n-a.n||b.w-a.w)){
      if(result.some(other=>other.kind===row.kind&&Math.abs(other.x-row.x)<other.w*.55&&
        Math.abs(other.y-row.y+other.slope*(row.x-other.x))<other.h*.75))continue;
      if(row.n<4&&row.kind===SIGN&&!result.some(r=>r.kind===SIGN&&Math.abs(r.slope-row.slope)<.09&&
          Math.abs(r.x-row.x)<r.w/2&&Math.abs(r.y-row.y)<row.h*2))continue;
      result.push(row);
    }
    return result;
  }

  // An isolated Han sound can consist of a single connected glyph. Retain
  // detached strokes and kana voicing marks before testing the dark rim.
  function impactGroups(glyphs,width){
    if(glyphs.length>240)return [];
    const groups=[],gap=width*.038;
    for(let {l,t,r,b,count} of glyphs){
      let parts=1;
      for(let i=groups.length-1;i>=0;i--){
        const g=groups[i];
        if(Math.max(g.l-r,l-g.r,g.t-b,t-g.b)>gap)continue;
        l=Math.min(l,g.l);r=Math.max(r,g.r);t=Math.min(t,g.t);b=Math.max(b,g.b);
        count+=g.count;parts+=g.parts;groups.splice(i,1);
      }
      groups.push({l,t,r,b,count,parts});
    }
    return groups.filter(({l,t,r,b,count})=>r-l>width*.035&&b-t>width*.035&&b-t<width*.32&&
      r-l>(b-t)*.58&&r-l<(b-t)*3.2&&count>(r-l)*(b-t)*.1&&count<width*width*.05)
      .map(({l,t,r,b,parts})=>({kind:RED,x:(l+r)/2,y:(t+b)/2,w:r-l,h:b-t,slope:0,parts,rect:[l,t,r,b]}));
  }

  // Compare normalized stroke maps at different rotations. Render the
  // short vocabulary with platform fonts once, when colored CJK art occurs.
  const impactFonts=new Map();
  function strokeMap(points,angle){
    const cos=Math.cos(angle),sin=Math.sin(angle);
    let l=Infinity,r=-Infinity,t=Infinity,b=-Infinity;
    for(const [x,y] of points){
      const a=x*cos+y*sin,d=y*cos-x*sin;
      l=Math.min(l,a);r=Math.max(r,a);t=Math.min(t,d);b=Math.max(b,d);
    }
    const w=r-l+1,h=b-t+1,grid=new Float32Array(256);
    for(const [x,y] of points){
      const col=Math.floor((x*cos+y*sin-l)*16/w),row=Math.floor((y*cos-x*sin-t)*16/h);
      grid[16*row+col]+=256/points.length;
    }
    return {grid,aspect:w/h,h};
  }
  function referenceImpacts(language,size=64){
    const key=language+":"+size;
    if(impactFonts.has(key))return impactFonts.get(key);
    const jp=language==="ja",ko=language==="ko";
    const fonts=jp?'"Noto Sans CJK JP","Hiragino Sans","Yu Gothic",sans-serif':ko?
      '"Noto Sans CJK KR","Apple SD Gothic Neo","Malgun Gothic",sans-serif':
      '"Noto Sans CJK SC","PingFang SC","Microsoft YaHei",sans-serif';
    const words=jp?["ドン","トン","バン","ガン","ボン","ドカ","ゴゴ","ドキ","ピク","ゴン","ポン","ドサ","スッ","ハッ","ピッ","カチ"]:
      ko?Array.from("쾅광쿵콩퍽톡툭탁휙헉악앗꾹응음네예왜어아"):
      [..."咚砰啪轰轟嘭嗖咔咣哐啵唰", "咔哒","哗啦","嘩啦","轰隆","轟隆","咚咚","砰砰","嗡嗡","吱呀"];
    const crop=typeof document==="undefined"?new OffscreenCanvas(1,1):document.createElement("canvas");
    crop.width=size*3;crop.height=size*2;
    const ctx=crop.getContext("2d",{willReadFrequently:true}),refs=[];
    const styles=["bold "+size+"px "+fonts];
    if(size===64)styles.push("italic 900 64px "+fonts);
    if(!jp&&!ko)styles.push('bold '+size+'px "SimSun",serif');
    for(const style of styles){
      ctx.font=style;
      ctx.textBaseline="middle";
      ctx.textAlign="center";
      for(const text of words){
        ctx.clearRect(0,0,crop.width,crop.height);ctx.fillText(text,Math.floor(crop.width/2),size);
        const pixels=ctx.getImageData(0,0,crop.width,crop.height).data,points=[];
        for(let i=0;i<pixels.length/4;i++)if(pixels[i*4+3]>127)points.push([i%crop.width,Math.floor(i/crop.width)]);
        if(points.length)refs.push({text,...strokeMap(points,0)});
      }
    }
    if(impactFonts.size>=16)impactFonts.delete(impactFonts.keys().next().value);
    impactFonts.set(key,refs);
    return refs;
  }
  function readImpact(data,width,row,language,plain=false,guess,paired=false){
    const [l,t,r,b]=row.rect,points=[];
    let left=r,top=b,right=l,bottom=t;
    for(let y=t;y<b;y++)for(let x=l;x<r;x++){
      const i=4*(y*width+x);
      if(plain?data[i+1]<130:redInk(data[i],data[i+1],data[i+2])){
        points.push([x,y]);
        left=Math.min(x,left);top=Math.min(y,top);right=Math.max(x+1,right);bottom=Math.max(y+1,bottom);
      }
    }
    if(points.length<24||points.length>(r-l)*(b-t)*.65)return;
    const height=bottom-top;
    if(plain&&(height<9||height>64||right-left>height*2.7))return;
    // At thumbnail sizes font hinting moves a whole stroke by a pixel.
    // Include the measured height: hinted CJK ink can fill the full em.
    const refs=plain?[0,1,2,3,4].flatMap(d=>referenceImpacts(language,Math.min(64,height+d))):referenceImpacts(language);
    const scores=new Map();
    const turns=plain?0:10;
    for(let n=-turns;n<=turns;n++){
      const angle=n*.05,shape=strokeMap(points,angle);
      for(const ref of refs){
        // ド has two detached voicing strokes. Their small area can
        // otherwise let ト win even when the rest of the line is clear.
        if(!plain&&(ref.text==="ドン"&&row.parts<5||ref.text==="トン"&&row.parts!==3))continue;
        if(Math.abs(shape.aspect/ref.aspect-1)>.20)continue;
        let error=0;
        for(let i=0;i<shape.grid.length;i++)error+=Math.abs(shape.grid[i]-ref.grid[i]);
        const confidence=1-error/(2*shape.grid.length);
        if(confidence>(scores.get(ref.text)?.confidence||0)){
          scores.set(ref.text,{text:ref.text,confidence,slope:Math.tan(angle),depth:shape.h});
        }
      }
    }
    const [best,second]=[...scores.values()].sort((a,b)=>b.confidence-a.confidence);
    // At thumbnail scale two Korean vowels can differ by one pixel.
    // A repeat may resolve the tie only when both independent silhouettes
    // are essentially exact. The paired caller verifies the second beat.
    const confirmed=guess===best?.text&&best?.confidence>.94||paired&&best?.confidence>=.995;
    const margin=confirmed?.015:.05;
    if(best?.confidence>=.81&&(!second||best.confidence>second.confidence+margin)){
      if(paired)best.lead=best.confidence-(second?.confidence||0);
      return {...best,box:[left,top,right-left,height]};
    }
  }

  // A single, square ideograph can be rejected by the line recognizer.
  // Match only the small onomatopoeia vocabulary on clear paper. Replies
  // never come from the shape alone: the neural OCR must agree as well.
  function compactPrint(data,width,rect,language,guess,paired=false){
    const [x,y,w,h]=rect;
    if(w>155||h<10||h>96||w<h*.5||w>h*4)return;
    const hit=readImpact(data,width,{rect:[x,y,x+w,y+h]},language,true,guess,paired);
    if(!hit||hit.confidence<.85)return;
    if(hit.text===guess||typeof FerryEffects!=="undefined"&&FerryEffects.isSound?.(hit.text))return hit;
  }

  function checkPrint(row,data,width){
    const {kind,x,y,h,slope,rect:[l,t,r,b]}=row;
    if(kind===LABEL)return 0;
    if(kind===RED){
      // A red garment can contain glyph-sized patches. Verify a dark stroke
      // around the colored cores before paying for another recognition pass.
      let edge=0,outline=0;
      for(let j=t;j<b;j++)for(let i=l;i<r;i++){
        const index=(j*width+i)*4;
        if(!redInk(data[index],data[index+1],data[index+2]))continue;
        for(const delta of [-8,8,-8*width,8*width]){
          const p=index+delta;
          if(redInk(data[p],data[p+1],data[p+2]))continue;
          edge++;
          if(data[p]<110&&data[p+1]<90&&data[p+2]<85)outline++;
        }
      }
      return outline>edge*.46?slope:null;
    }
    // Tight serif type can fuse several glyphs. Refine the tilt using the
    // projection with the strongest separation of text from its surroundings.
    const points=[];
    for(let j=t;j<b;j++)for(let i=l;i<r;i++){
      const p=(j*width+i)*4;
      if(Math.abs(j-y-slope*(i-x))<h*.87&&brownInk(data[p],data[p+1],data[p+2]))points.push([i-x,j-y]);
    }
    let best=0,pitch=slope;
    const offset=Math.ceil(r-l+2*h),histogram=new Uint16Array(2*offset+1);
    for(let delta=-8;delta<=8;delta++){
      const trial=slope+delta/100;
      histogram.fill(0);
      for(const [x,y] of points)histogram[offset+Math.round(y-trial*x)]++;
      const score=histogram.reduce((score,pixels)=>score+pixels*pixels,0);
      if(score>best){best=score;pitch=trial;}
    }
    return pitch;
  }

  async function readPrint(canvas,data,language,read){
    const {width,height}=canvas,found=[];
    const cjk=language==="ja"||language==="zh"||language==="zh-Hant"||language==="ko";
    for(const row of coloredRows(data,width,height,cjk).slice(0,14)){
      const {kind,x,y,w,h,rect:[l,t,r,b]}=row;
      const slope=checkPrint(row,data,width);
      if(slope===null)continue;
      if(cjk){
        const hit=readImpact(data,width,row,language);
        if(hit&&(language!=="ko"||FerryEffects.isSound?.(hit.text))){
          const box=[l/width,t/height,w/width,h/height];
          const graphic={print:kind,slope:hit.slope,center:.5,depth:hit.depth/h};
          found.push({text:hit.text,confidence:hit.confidence,lang:language,box,ink:[box],cropped:true,graphic,effect:"tilted"});
        }
        continue;
      }
      const angle=Math.atan(slope),length=w/Math.cos(angle);
      const scale=kind===SIGN?3:1;
      const crop=document.createElement("canvas");
      crop.width=Math.round((length+(kind===RED?32:14))*scale);
      crop.height=Math.round((h*1.10+16)*scale);
      const ctx=crop.getContext("2d",{willReadFrequently:true});
      ctx.translate(crop.width/2,crop.height/2);
      ctx.scale(scale,scale);
      if(kind===SIGN)ctx.transform(1,0,-.25,1,0,0);
      ctx.rotate(-angle);
      ctx.drawImage(canvas,-x,-y);
      const image=ctx.getImageData(0,0,crop.width,crop.height),pixels=image.data;
      const bound=kind===SIGN?h*.59:h*1.12;
      for(let i=0;i<pixels.length;i+=4){
        const r=pixels[i],g=pixels[i+1];
        const outside=Math.abs(Math.floor(i/4/crop.width)-crop.height/2)>bound*scale||
          kind===SIGN&&Math.abs((i/4)%crop.width-crop.width/2)>(length/2+1)*scale;
        const shade=outside?255:kind===LABEL?2*(r-56):kind===SIGN?3*(g-90):r-g>95?0:255;
        pixels[i]=pixels[i+1]=pixels[i+2]=shade;
      }
      ctx.putImageData(image,0,0);
      let {text,confidence}=await read(crop,kind===RED?"13":"7");
      if(kind===RED&&confidence>=50&&confidence<78&&typeof FerryEffects!=="undefined"&&FerryEffects.isSound?.(text)){
        const second=await read(crop,"7");
        if(second.text.trim()===text.trim())confidence=Math.max(confidence,second.confidence);
      }
      crop.width=crop.height=1;
      let value=text.trim();
      if(kind===RED){
        if(confidence<78||!/^¡?[A-ZÁÉÍÓÚÜÑ]{3,15}[!.?]{0,3}$/u.test(value))continue;
      }else{
        if(confidence<82||!/\p{L}{2,}.*\s+\p{L}{2,}/u.test(value)||/[^\p{Script=Latin}\d .,!?¡¿:’'\-]/u.test(value))continue;
        // Closely set decorative type often merges the zeros with the currency.
        value=value.replace(/\b(\d+)\s+([O0]{3})(?=[A-Z][a-z])/gu,"$1 000 ");
        if(language==="es")value=value.replace(/^ALA\s+(?=MEJOR\b|PEOR\b)/u,"A LA ");
      }
      const right=kind===LABEL?Math.min(width,r+7):r;
      const box=[l/width,t/height,(right-l)/width,(b-t)/height];
      const graphic={print:kind,slope,center:(y-t)/(b-t),depth:h/(b-t)};
      found.push({text:value,confidence:confidence/100,lang:language,box,ink:[box],cropped:true,graphic,
        ...(kind===RED?{effect:"tilted"}:{})});
    }
    return found;
  }

  function separate(a,b,width,height){
    // The enclosing rectangles of adjacent slanted lines may overlap at the
    // corners. Compare the actual baselines at both ends of the shared span.
    const baseline=(row,x)=>{
      const [l,t,w,h]=row.box;
      const {center,slope}=row.graphic;
      return (t+h*center)*height+(x-l-w/2)*width*slope;
    };
    const left=Math.max(a.box[0],b.box[0]),right=Math.min(a.box[0]+a.box[2],b.box[0]+b.box[2]);
    const start=baseline(a,left)-baseline(b,left),end=baseline(a,right)-baseline(b,right);
    const gap=(a.graphic.depth*a.box[3]+b.graphic.depth*b.box[3])*height*.46;
    return start*end>0&&Math.min(Math.abs(start),Math.abs(end))>gap;
  }

  function restoreRuling(data,w,h,mask,limit,rgba){
    // Continue parallel speed lines through the repair only when opposite
    // margins agree on the same direction, spacing and edge polarity.
    if(h<48||w<90)return;
    const edge=(x,y)=>{
      const i=4*(y*w+x),delta=data[i+4]-data[i-4];
      return Math.abs(delta)>27?Math.sign(delta):0;
    };
    const top=[];
    for(let x=2;x<w-2;x++){
      const sign=edge(x,0);
      if(sign)top.push([x,sign]);
    }
    if(top.length<7||top.length>w*.23)return;
    let best=0,slope=0;
    for(let shift=-Math.floor(h*.55);shift<h*.55;shift++){
      const pitch=shift/(h-1);
      let votes=0;
      for(const [x,sign] of top){
        if(x+shift<2||x+shift>=w-2)continue;
        if([12,h-13,h-1].every(y=>{
          const xx=Math.round(x+y*pitch);
          return edge(xx,y)===sign||edge(xx-1,y)===sign||edge(xx+1,y)===sign;
        }))votes++;
      }
      if(votes>best){best=votes;slope=pitch;}
    }
    if(best<Math.max(6,top.length*.69))return;
    for(let i=0;i<mask.length;i++){
      if(mask[i]>=limit)continue;
      const x=i%w,y=Math.floor(i/w);
      // Some strokes enter through the side of the crop.
      const left=Math.min(w-2,Math.max(0,x-y*slope));
      const right=Math.min(w-2,Math.max(0,x+(h-y-1)*slope));
      const top=slope?Math.round(y+(left-x)/slope):0;
      const bottom=slope?Math.round(y+(right-x)/slope):h-1;
      if(top>=bottom||top<0||bottom>=h)continue;
      const a=4*(top*w+Math.floor(left)),b=4*(bottom*w+Math.floor(right));
      if(mask[a/4]<limit||mask[b/4]<limit)continue;
      for(let c=0;c<3;c++){
        const before=data[a+c]+(left%1)*(data[a+c+4]-data[a+c]);
        const after=data[b+c]+(right%1)*(data[b+c+4]-data[b+c]);
        rgba[i*4+c]=before+(after-before)*(y-top)/(bottom-top);
      }
    }
  }

  // Measure the outline of a red impact on all four sides. The previous
  // fixed feather left dark corners on wide rims or spread the rim color
  // back into the lettering. Grow only along confirmed connected dark ink.
  function traceRim(data,w,h,mask,radius){
    const widths=[],limit=Math.ceil(radius*1.6),neighbors=[-1,1,-w,w];
    const dark=i=>data[4*i]<110&&data[4*i+1]<90&&data[4*i+2]<85;
    for(let i=w+1;i<mask.length-w-1;i++){
      if(mask[i]!==0)continue;
      for(const step of neighbors){
        if(!dark(i+step))continue;
        const x=i%w,y=Math.floor(i/w);
        const reach=step===1?w-1-x:step===-1?x:step===w?h-1-y:y;
        let n=1;
        while(n<reach&&n<=limit&&dark(i+n*step))n++;
        if(n>1&&n<=reach&&n<=limit+1&&!dark(i+n*step)&&mask[i+n*step])widths.push(n-1);
      }
    }
    if(widths.length<Math.max(14,w*.20))return radius;
    const rim=widths.sort((a,b)=>a-b)[Math.floor(widths.length*.5)];
    if(rim<2)return radius;
    const queue=new Int32Array(mask.length);
    let read=0,total=0;
    for(let i=0;i<mask.length;i++)if(mask[i]===0)queue[total++]=i;
    for(let depth=0;depth<rim;depth++){
      const end=total;
      while(read<end){
        const p=queue[read++],x=p%w;
        if(!x||x===w-1||p<w||p>=mask.length-w)continue;
        for(let y=p-w;y<=p+w;y+=w)for(let i=y-1;i<=y+1;i++){
          if(mask[i]&&dark(i)){mask[i]=0;queue[total++]=i;}
        }
      }
    }
    return Math.max(2,radius-rim+1);
  }
  function printedLayer(data,w,h,graphic,box,restorePaper,spread){
    const [x,y,length,rows]=box,{print,slope}=graphic;
    const center=y+rows*graphic.center,depth=rows*graphic.depth;
    const mask=new Uint8Array(w*h).fill(254);
    let radius=Math.max(2,Math.round(depth*(print===RED?.14:.087)));
    let count=0,r=0,g=0,b=0;
    for(let i=0;i<mask.length;i++){
      const xx=i%w,yy=Math.floor(i/w),p=4*i;
      if(xx<x-2||xx>x+length+2||
          Math.abs(yy-center-(xx-x-length/2)*slope)>depth*(print===SIGN?.68:1.04))continue;
      const a=data[p],green=data[p+1],blue=data[p+2];
      const hit=print===RED?redInk(a,green,blue):print===LABEL?Math.max(a,green,blue)<147:brownInk(a,green,blue);
      if(!hit)continue;
      mask[i]=0;count++;r+=a;g+=green;b+=blue;
    }
    if(count<length*depth*.08)return null;
    if(print===RED)radius=traceRim(data,w,h,mask,radius);
    spread(mask,w);
    const background=Array.from({length:h},(_,j)=>data.subarray(j*w*4,j*w*4+3));
    const rgba=restorePaper(data,w,h,mask,radius,background,true,true);
    if(print===RED)restoreRuling(data,w,h,mask,2*radius,rgba);
    for(let i=0;i<mask.length;i++)rgba[i*4+3]=255*(radius*2-mask[i])/radius;
    const foreground="rgb("+[r,g,b].map(v=>Math.round(v/count)).join(",")+")";
    return {rgba,print,center,depth,length,angle:Math.atan(slope),foreground};
  }

  // Pale spaced lettering on a shaded cover. Both glyphs must be fully
  // surrounded by the same dark surface. Never bridge a stripe or an edge.
  function foilLayer(data,w,h,box,restorePaper,spread){
    const [left,top,length,height]=box;
    if(length<height*1.6||length>height*3.5||height<12||height>72)return;
    const mask=new Uint8Array(w*h).fill(254);
    const groups=[[],[]],colors=[0,0,0];
    let low=255,high=0,count=0;
    for(let i=0;i<mask.length;i++){
      const x=i%w,y=Math.floor(i/w),j=i*4;
      const r=data[j],g=data[j+1],b=data[j+2];
      if(g<63&&b<67&&r>42&&r<163&&r>g+10){
        if(g<36){low=Math.min(low,r);high=Math.max(high,r);}
        continue;
      }
      if(x<4||x>=w-4||y<4||y>=h-4||r+8<g||g<46||b>g+28)return;
      mask[i]=0;
      if(g<138)continue;
      groups[Number(x>=left+length/2)].push([x,y]);
      colors[0]+=r;colors[1]+=g;colors[2]+=b;count++;
    }
    if(high-low>81||count<length*height*.08||count>length*height*.44)return;
    const centers=[];
    for(const points of groups){
      if(points.length<count*.28)return;
      const xs=points.map(p=>p[0]),ys=points.map(p=>p[1]);
      const a=Math.min(...xs),b=Math.max(...xs),t=Math.min(...ys),d=Math.max(...ys);
      if(b-a<height*.58||b-a>height*1.45||d-t<height*.46||d-t>height*.99)return;
      centers.push([(a+b)/2,(t+d)/2,d-t]);
    }
    const [a,b]=centers,slope=(b[1]-a[1])/(b[0]-a[0]);
    if(Math.abs(slope)<.08||Math.abs(slope)>.42||Math.abs(a[2]-b[2])>height*.22)return;
    const center=(a[1]+b[1])/2,depth=Math.min(a[2],b[2]);
    if(Math.abs(center-top-height/2)>height*.18||Math.abs((a[0]+b[0])/2-w/2)>height*.28)return;
    spread(mask,w);
    const radius=Math.max(2,Math.round(height*.065));
    const background=Array.from({length:h},(_,j)=>data.subarray(j*w*4,j*w*4+3));
    const rgba=restorePaper(data,w,h,mask,radius,background,true,true);
    for(let i=0;i<mask.length;i++)rgba[i*4+3]=255*(radius*2-mask[i])/radius;
    const foreground="rgb("+colors.map(v=>Math.round(v/count)).join(",")+")";
    return {rgba,print:FOIL,center,depth,length,angle:Math.atan(slope),foreground};
  }

  function paintPrinted(canvas,ctx,layer,text){
    const {w,center,angle,print,depth,length,foreground}=layer;
    const impact=print===RED;
    const serif=print===SIGN||print===FOIL;
    const style=impact?"italic 900 ":serif?"600 ":"italic 500 ";
    const font=serif?"px Georgia, serif":"px system-ui, sans-serif";
    const extent=length/Math.cos(angle);
    const max=Math.floor(depth*(impact?1.32:print===LABEL?1.48:1.05));
    ctx.font=style+max+font;
    const size=Math.max(6,Math.round(max*Math.max(.7,Math.min(1,extent/ctx.measureText(text).width))));
    ctx.font=style+size+font;
    ctx.translate(w/2,center);ctx.rotate(angle);
    ctx.scale(Math.min(1,extent/ctx.measureText(text).width),1);
    if(impact){
      ctx.strokeStyle="#391b21";ctx.lineWidth=size*.09;ctx.lineJoin="round";
      ctx.strokeText(text,0,0);
    }
    ctx.fillStyle=foreground;ctx.fillText(text,0,0);
    return canvas;
  }

  function hue(r,g,b){
    if(g>b+50&&g>r+55&&g>80&&b<105)return 1;
    if(b>r+85&&b>g+65&&g<90&&r<110)return 2;
    if(b>g+55&&r>g+60&&g<103&&b>85&&r>80)return 3;
    return 0;
  }
  function proposals(data,width,height){
    const hits=[[],[],[],[]],step=Math.max(2,Math.floor(width/220));
    const gap=Math.round(width*.045);
    for(let y=step*2;y<height-step*2;y+=step){
      for(let x=step*2;x<width-step*2;x+=step){
        const p=4*(y*width+x);
        if(Math.max(data[p],data[p+1],data[p+2])<180||Math.min(data[p],data[p+1],data[p+2])<55)continue;
        let kind=0;
        for(const z of [-8*step,8*step,-8*width*step,8*width*step]){
          kind=hue(data[p+z],data[p+z+1],data[p+z+2]);
          if(kind)break;
        }
        if(!kind)continue;
        const groups=hits[kind];
        let last=groups.at(-1);
        if(!last||y-last.bottom>gap){
          last={points:[],kind};groups.push(last);
        }
        last.points.push([x,y]);last.bottom=y;
      }
    }
    const result=[];
    for(const {points,kind} of hits.flat()){
      if(points.length*step*step<width*width*.009)continue;
      let left=width,right=0,top=height,bottom=0,xx=0,xy=0,ax=0,ay=0;
      for(const [x,y] of points){
        left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);
        ax+=x;ay+=y;xx+=x*x;xy+=x*y;
      }
      const n=points.length;
      const slope=(xy-ax*ay/n)/(xx-ax*ax/n);
      const angle=Math.atan(slope);
      if(right-left<width*.5||Math.abs(angle)<.14||Math.abs(angle)>.64)continue;
      const x=(left+right)/2;
      const y=ay/n+slope*(x-ax/n);
      const cos=Math.cos(angle);
      const distances=points.map(([a,b])=>(b-y-slope*(a-x))*cos).sort((a,b)=>a-b);
      const low=distances[Math.floor(n*.012)],high=distances[Math.floor(n*.988)];
      const pad=Math.round(width*.04);
      const lineW=Math.round((right-left)/cos+pad);
      const lineH=Math.round(high-low+pad*1.6);
      if(lineH>width*.49||lineH<width*.12)continue;
      const rect=[Math.max(1,left-pad),Math.max(1,top-pad),Math.min(width-1,right+pad),Math.min(height-1,bottom+pad)];
      result.push({kind,x,y:y+(low+high)*.5,angle,lineW,lineH,rect});
    }
    return result;
  }
  function cropInk(data,width,height,kind){
    const mask=new Uint8Array(width*height);
    for(let i=0;i<mask.length;i++){
      const p=i*4,r=data[p],g=data[p+1],b=data[p+2];
      if(kind===1?g>197&&r>79&&g-b>60:kind===2?b>167&&r>125&&g>117&&Math.abs(r-g)<26:
        r>139&&b>127&&r-g>27&&b-g>21&&b>=r-42||Math.min(r,g,b)>185)mask[i]=1;
    }
    return mask;
  }
  async function detect(pixels,width,height,lines,readLine){
    const result=await readPrint({width,height},pixels,"ko");
    if(!lines.some(([, ,w,h])=>h>width*.18&&w>width*.2))return result;
    for(const p of proposals(pixels,width,height).slice(0,4)){
      const {x,y,lineW:w,lineH:h,angle,kind,rect}=p;
      const [left,top,right,bottom]=rect;
      if(!lines.some(([l,t,a,b])=>l+a/2>left&&l+a/2<right&&t+b/2>top&&t+b/2<bottom))continue;
      const votes=new Map();
      let chosen;
      // Use two pitch settings for independent readings. Small vertical
      // offsets recover the ends of words written in perspective.
      for(const [stretch,offset] of kind===1?[]:[[1.15,0],[.9,0],[1.4,.08],[1.4,-.08],[1.15,-.08]]){
        const r=await readLine(x-w/2,y-h/2+h*offset,w,h,stretch,angle);
        const key=r.text.replace(/\s/gu,"");
        if(r.confidence<.74||!/^[가-힣]{3,16}[!?.…]*$/u.test(key))continue;
        const prior=votes.get(key);
        if(prior&&Math.max(r.confidence,prior.confidence)>.85){
          chosen=r.confidence>prior.confidence?r:prior;
          break;
        }
        votes.set(key,r);
      }
      // High contrast stroke cores can survive glare which confuses
      // the normal scan. Verify two widths on the separated ink.
      if(!chosen){
        const source=new OffscreenCanvas(width,height);
        const ctx=source.getContext("2d"),image=ctx.createImageData(width,height);
        const ink=cropInk(pixels,width,height,kind);
        image.data.fill(255);
        for(let i=0;i<ink.length;i++)if(ink[i])image.data.fill(0,i*4,i*4+3);
        ctx.putImageData(image,0,0);
        const a=await readLine(x-w/2,y-h/2,w,h,.9,angle,source);
        if(a.confidence<.92||!/[가-힣]{3}/u.test(a.text.replace(/\s/gu,"")))continue;
        const b=await readLine(x-w/2,y-h/2,w,h,1.15,angle,source);
        if(b.confidence<.86||a.text.replace(/\s/gu,"")!==b.text.replace(/\s/gu,""))continue;
        chosen=a;
      }
      const box=[left/width,top/height,(right-left)/width,(bottom-top)/height];
      const graphic={kind,angle,width,depth:h,baseline:y-top+(left+(right-left)/2-x)*Math.tan(angle)};
      result.push({...chosen,text:chosen.text.replace(/의주문/gu,"의 주문"),box,effect:"tilted",graphic});
    }
    return result;
  }

  function layer(data,w,h,graphic,box,restorePaper,spread){
    if(graphic.print)return printedLayer(data,w,h,graphic,box,restorePaper,spread);
    const {kind,width,angle,depth,baseline}=graphic;
    const mask=new Uint8Array(w*h),ink=cropInk(data,w,h,kind);
    const [x,y,a]=box,slope=Math.tan(angle);
    const center=y+baseline,range=(kind===2?.40:.66)*depth/Math.cos(angle);
    const radius=Math.max(4,Math.round(width*.009));
    // Locate the colored rim first. Following it towards the core also
    // catches tapered strokes at the dark end of a color gradient.
    const rim=new Uint8Array(w*h);
    rim.fill(254);mask.fill(254);
    for(let i=0;i<rim.length;i++){
      const p=4*i;
      const r=data[p],g=data[p+1],b=data[p+2];
      if(hue(r,g,b)===kind||kind===2&&r<60&&g<50&&b>r+55&&b>g+55)rim[i]=0;
    }
    spread(rim,w);
    let count=0;
    for(let i=0;i<ink.length;i++){
      if(rim[i]>radius*3)continue;
      const px=i%w,py=Math.floor(i/w);
      if(Math.abs(py-center-slope*(px-x-a/2))>range)continue;
      const p=4*i,r=data[p],g=data[p+1],b=data[p+2];
      if(!ink[i]&&!(kind===1?g>156&&g>r+55:kind===2?b>135&&r>79&&g>76&&Math.abs(r-g)<26:
        r>110&&b>109&&r-g>30&&b-g>30))continue;
      mask[i]=0;count++;
    }
    if(count<w*h*.008)return null;
    spread(mask,w);
    for(let i=0;i<mask.length;i++){
      if(!rim[i]&&mask[i]<=radius*1.6)mask[i]=0;
    }
    spread(mask,w);
    const rows=Array.from({length:h},(_,j)=>data.subarray(j*w*4,j*w*4+3));
    const rgba=restorePaper(data,w,h,mask,radius,rows,true,true);
    for(let i=0;i<mask.length;i++)rgba[i*4+3]=255*(radius*2-mask[i])/radius;
    return {rgba,kind,angle,center,foreground:"#fff"};
  }

  function paint(canvas,ctx,layer,text){
    const {w,h,rgba,angle,kind,center}=layer;
    const img=ctx.createImageData(w,h);
    img.data.set(rgba);ctx.putImageData(img,0,0);
    if(layer.print)return paintPrinted(canvas,ctx,layer,text);
    const width=w*.87/Math.cos(angle);
    const color=["","#7cff27","#959aff","#ff66f6"][kind];
    const rim=["","#039735","#2224bd","#851099"][kind];
    ctx.translate(w/2,center);ctx.rotate(angle);
    const size=Math.round(Math.min(w*.17,h*.32));
    ctx.font="italic 850 "+size+"px system-ui, sans-serif";
    ctx.scale(Math.min(1,width/ctx.measureText(text).width),1);
    const fill=ctx.createLinearGradient(0,-size*.42,0,size*.35);
    fill.addColorStop(0,kind===1?"#ffff9a":"#ffffff");fill.addColorStop(1,color);
    ctx.shadowColor=rim;ctx.shadowBlur=size*.22;
    ctx.strokeStyle=rim;ctx.lineWidth=size*.085;ctx.lineJoin="round";
    ctx.strokeText(text,0,0);
    ctx.shadowBlur=0;ctx.fillStyle=fill;ctx.fillText(text,0,0);
    return canvas;
  }
  return {detect,layer,paint,readPrint,compactPrint,separate,foilLayer};
})();
