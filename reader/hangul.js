/* Recover a missed syllable in a short, horizontal Hangul line on clean paper. */
const FerryHangul = (() => {
  const size=24,cell=size*size,record=cell+2;
  let loading;
  const paper=(data,i)=>(77*data[i]+150*data[i+1]+29*data[i+2])/256;
  function ink(data,width,x,y,inverted){
    const value=paper(data,(y*width+x)*4);
    return Math.max(0,Math.min(255,((inverted?value:255-value)-110)*2));
  }
  function stretched(data,width,rect,inverted){
    const [l,t,r,b]=rect,out=new Float32Array(cell);
    for(let y=0;y<size;y++)for(let x=0;x<size;x++){
      const x0=l+x*(r-l)/size,x1=l+(x+1)*(r-l)/size,y0=t+y*(b-t)/size,y1=t+(y+1)*(b-t)/size;
      let sum=0;
      for(let row=Math.floor(y0);row<y1;row++)for(let col=Math.floor(x0);col<x1;col++){
        const weight=(Math.min(x1,col+1)-Math.max(x0,col))*(Math.min(y1,row+1)-Math.max(y0,row));
        sum+=weight*ink(data,width,col,row,inverted);
      }
      out[y*size+x]=sum/((x1-x0)*(y1-y0));
    }
    return out;
  }
  function energy(array,start=0){
    let gray=0,across=0,down=0;
    for(let y=0,i=0;y<size;y++)for(let x=0;x<size;x++,i++){
      const value=array[start+i];gray+=value*value;
      if(x!==0)across+=(value-array[start+i-1])**2;
      if(y!==0)down+=(value-array[start+i-size])**2;
    }
    return [Math.sqrt(gray)||1,Math.sqrt(across)||1,Math.sqrt(down)||1];
  }
  function fonts(){
    if(!loading)loading=fetch("vendor/hangul-raster.bin").then(async r=>{
      if(!r.ok)throw Error("Short lettering data is unavailable.");
      const array=new Uint8Array(await r.arrayBuffer());
      const count=array[0]+array[1]*256;
      if(count!==4700||array.length!==2+count*record)throw Error("Invalid lettering data.");
      const norms=Array.from({length:count},(_,i)=>energy(array,4+i*record));
      return {array,norms};
    }).catch(()=>null);
    return loading;
  }
  function closest(sample,font){
    const {array,norms}=font,n=energy(sample),scores=new Map();
    for(let k=0,j=2;k<norms.length;k++,j+=record){
      let gray=0,across=0,down=0;
      const first=j+2;
      for(let y=0,i=0;y<size;y++)for(let x=0;x<size;x++,i++){
        const a=sample[i],b=array[first+i];
        gray+=a*b;
        if(x!==0)across+=(a-sample[i-1])*(b-array[first+i-1]);
        if(y!==0)down+=(a-sample[i-size])*(b-array[first+i-size]);
      }
      const score=.70*gray/(norms[k][0]*n[0])+.15*across/(norms[k][1]*n[1])+.15*down/(norms[k][2]*n[2]);
      const char=String.fromCharCode(array[j]+array[j+1]*256);
      if(score>(scores.get(char)||0))scores.set(char,score);
    }
    return [...scores].sort((a,b)=>b[1]-a[1]).slice(0,2);
  }

  // Compare a slanted, single-syllable silhouette against upright type.
  // The neural reader must independently agree on the character.
  async function matchBrush(crop,text){
    const font=await fonts();
    if(!font)return;
    const {width:w,height:h}=crop;
    const corrected=new OffscreenCanvas(w,h),ctx=corrected.getContext("2d");
    ctx.fillStyle="#fff";ctx.fillRect(0,0,w,h);
    ctx.transform(1,0,.19,1,-.095*h,0);
    ctx.drawImage(crop,0,0);
    const data=ctx.getImageData(0,0,w,h).data;
    const [first,second]=closest(stretched(data,w,[0,0,w,h],false),font);
    if(first?.[0]===text)return first[1];
    if(second?.[0]===text&&first[1]-second[1]<.015)return second[1];
  }

  // A low-confidence OCR line can still have evenly spaced, individually legible syllables.
  async function readSyllables(data,width,height,line,inverted){
    const [x,y,w,h]=line;
    if(h<18||h>110||w<h*1.6||w>h*6||x<1||y<1||x+w>=width||y+h>=height)return null;
    const columns=[];
    for(let col=x;col<x+w;col++){
      let top=y+h,bottom=y;
      for(let row=y;row<y+h;row++)if(ink(data,width,col,row,inverted)>95){
        top=Math.min(top,row);bottom=row+1;
      }
      if(bottom>top)columns.push({col,top,bottom});
    }
    if(!columns.length)return null;
    const last=columns.at(-1),dot=columns.filter(c=>c.col>=last.col-h*.18);
    const period=dot.every(c=>c.top>y+h*.69)&&dot.length>=2;
    if(period)columns.splice(-dot.length);
    if(!columns.length)return null;
    const start=columns[0].col,end=columns.at(-1).col+1;
    const count=Math.round((end-start)/h);
    if(count<2||count>5)return null;
    const pitch=(end-start)/count;
    if(pitch<h*.81||pitch>h*1.12)return null;
    const glyphs=[];
    let left=start;
    for(let i=1;i<=count;i++){
      let right=end;
      if(i<count){
        const center=start+i*pitch;
        const gap=columns.filter((c,k)=>k&&c.col>columns[k-1].col+1&&Math.abs(c.col-center)<pitch*.2)
          .sort((a,b)=>Math.abs(a.col-center)-Math.abs(b.col-center))[0];
        if(!gap)return null;
        right=gap.col;
      }
      const part=columns.filter(c=>c.col>=left&&c.col<right);
      if(!part.length)return null;
      const top=Math.min(...part.map(c=>c.top)),bottom=Math.max(...part.map(c=>c.bottom));
      if(bottom-top<h*.72||part.at(-1).col-left<h*.58)return null;
      glyphs.push([left,top,part.at(-1).col+1,bottom]);left=right;
    }
    const font=await fonts();if(!font)return null;
    const matches=glyphs.map(box=>closest(stretched(data,width,box,inverted),font));
    if(matches.some(([a,b])=>!b||a[1]<.69||a[1]-b[1]<.016))return null;
    return matches.map(([best])=>best[0]).join("")+(period?".":"");
  }

  async function recover(data,width,height,box,text,spot,confidence){
    const raw=String(text).trim().replace(/\s+(?=[~～…!.?！？。:])/gu,"");
    const guess=raw.match(/^([가-힣]{1,2})([~～…!.?！？。:]*)$/u);
    if(!guess||guess[1].length===2&&confidence>=.81)return null;
    const [a,b,c,d]=box,h=d-b;
    if(h<14||h>110||c-a>h*3.5)return null;
    const rect=spot?.rect,inverted=!!spot?.inverted;
    const y0=Math.max(1,Math.floor(rect?Math.min(b-3,rect[1]):b-h*.18));
    const y1=Math.min(height-1,Math.ceil(rect?Math.max(d+3,rect[1]+rect[3]):d+h*.18));
    const x0=Math.max(1,Math.ceil(spot?.left||0),Math.floor(rect?Math.min(a,rect[0]):a-h*1.32));
    const x1=Math.min(width-1,Math.floor(spot?.right||width),Math.ceil(Math.max(c+h*.33,rect?rect[0]+rect[2]:c)));
    if(y1-y0>h*1.85||x1-x0>h*4.4||x1<=x0)return null;
    const runs=[];
    for(let x=x0,left=-1;x<=x1;x++){
      let active=false;
      for(let y=y0;x<x1&&y<y1;y++)if(ink(data,width,x,y,inverted)>75){active=true;break;}
      if(active&&left<0)left=x;
      if(!active&&left>=0){runs.push([left,x]);left=-1;}
    }
    if(runs.length<2||runs.length>9)return null;
    const [left,right]=runs[0],next=runs[1][0];
    if(right-left<h*.55||right-left>h*1.49||next-right<Math.max(3,h*.075))return null;
    function bounds([l,r]){
      let top=y1,bottom=y0;
      for(let y=y0;y<y1;y++)for(let x=l;x<r;x++)if(ink(data,width,x,y,inverted)>35){
        top=Math.min(top,y);bottom=Math.max(bottom,y+1);
      }
      return [l,top,r,bottom];
    }
    const first=bounds([left,right]),[,top,,bottom]=first;
    if(bottom-top<h*.67||bottom-top>h*1.5)return null;
    let clear=0,count=0;
    for(let x=right;x<next;x++)for(let y=top;y<bottom;y++){
      const p=paper(data,(y*width+x)*4);
      if(inverted?p<50:p>205)clear++;count++;
    }
    if(clear/count<.86)return null;
    const secondParts=runs.slice(1).map(bounds).filter(r=>r[3]-r[1]>h*.49);
    if(!secondParts.length||secondParts.length>3)return null;
    const second=[secondParts[0][0],Math.min(...secondParts.map(r=>r[1])),secondParts.at(-1)[2],Math.max(...secondParts.map(r=>r[3]))];
    if(second[2]-second[0]<h*.48||second[2]-second[0]>h*1.22||second[3]-second[1]<h*.67||
      Math.abs((top+bottom)-(second[1]+second[3]))>h*.42)return null;
    const font=await fonts();if(!font)return null;
    const best=closest(stretched(data,width,first,inverted),font),end=closest(stretched(data,width,second,inverted),font);
    if(best.length!==2||end.length!==2)return null;
    const parts=char=>Math.floor((char.charCodeAt(0)-0xAC00)/28);
    const agrees=guess[1].endsWith(end[0][0])||guess[1].length===1&&parts(guess[1])===parts(best[0][0]);
    if(best[0][1]<.68||best[0][1]-best[1][1]<.019||end[0][1]<.82||end[0][1]-end[1][1]<(agrees?.012:.035)||
       !/[다요까죠네야어지마군렴든니아냐게]/u.test(end[0][0]))return null;
    const corrected=best[0][0]+end[0][0]+guess[2];
    if(raw===corrected)return null;
    const mark=runs.at(-1)?.[1]||c;
    return {text:corrected,box:[Math.min(left,a),Math.min(top,b,second[1]),Math.max(c,second[2],mark),Math.max(bottom,d,second[3])]};
  }
  function sameLineInk(data,width,a,b,inverted){
    const aw=a[2]-a[0],ah=a[3]-a[1],bw=b[2]-b[0],bh=b[3]-b[1];
    if(Math.abs(aw-bw)>.08*aw||Math.abs(ah-bh)>.1*ah||Math.abs(a[0]-b[0])>.18*ah)return false;
    const distance=Math.abs(a[1]-b[1]);
    if(distance<.85*ah||distance>1.7*ah)return false;
    let intersection=0,union=0;
    for(let y=0;y<32;y++)for(let x=0;x<140;x++){
      const ox=(x+.5)/140,oy=(y+.5)/32;
      const A=ink(data,width,Math.floor(a[0]+ox*aw),Math.floor(a[1]+oy*ah),inverted)>95;
      const B=ink(data,width,Math.floor(b[0]+ox*bw),Math.floor(b[1]+oy*bh),inverted)>95;
      if(A||B)union++;
      if(A&&B)intersection++;
    }
    return union>120&&intersection/union>=.87;
  }
  function trailingInk(data,width,box,spot){
    const [,t,r,b]=box,h=b-t,[x,,w]=spot.rect;
    const left=Math.ceil(r+h*.08),right=Math.min(width,Math.floor(x+w-2));
    if(right-left<h*.45)return false;
    let rows=0,pixels=0;
    for(let y=Math.ceil(t);y<Math.floor(b);y++){
      let hits=0;
      for(let x=left;x<right;x++)if(ink(data,width,x,y,spot.inverted)>95)hits++;
      if(hits>=h*.07)rows++;
      pixels+=hits;
    }
    return rows>=h*.55&&pixels>=h*h*.21;
  }
  function includePunctuation(data,width,height,box,inverted){
    const [a,b,c,d]=box,h=d-b;
    if(h<13||h>112)return box;
    const right=Math.floor(c),limit=Math.min(width-2,Math.ceil(c+h*.65));
    const top=Math.max(1,Math.floor(b+h*.12)),bottom=Math.min(height-1,Math.ceil(d-h*.07));
    let l=limit,r=right,t=bottom,low=top,points=0;
    for(let y=top;y<bottom;y++)for(let x=right;x<limit;x++)if(ink(data,width,x,y,inverted)>90){
      l=Math.min(l,x);r=Math.max(r,x+1);t=Math.min(t,y);low=Math.max(low,y+1);points++;
    }
    if(points<Math.max(10,h*.19)||r>=limit-1||l>right+h*.23||low-t>h*.50)return box;
    let clean=0,total=0;
    for(let y=t-2;y<low+2;y++)for(let x=r;x<Math.min(width-1,r+5);x++){
      if(y<0||y>=height)continue;
      const color=paper(data,(y*width+x)*4);
      if(inverted?color<55:color>205)clean++;
      total++;
    }
    return clean/total>=.85?[a,b,Math.max(c,r+1),d]:box;
  }
  return {recover,readSyllables,sameLineInk,trailingInk,includePunctuation,matchBrush};
})();
