/* PP-OCRv5 mobile text detection and Korean CTC recognition, entirely on the device. */
importScripts("vendor/ort.wasm.min.js","panels.js","handwriting.js","hangul.js","effects.js","tilt.js");
// The shipped runtime currently includes the SIMD single-threaded binary;
// keep this explicit until a matching threaded wasm asset is bundled.
ort.env.wasm.numThreads=1;
ort.env.wasm.wasmPaths=new URL("vendor/",self.location.href).href;
ort.env.logLevel="error";
async function open(){
  const create=name=>ort.InferenceSession.create("vendor/"+name+".onnx",{executionProviders:["wasm"]});
  const detector=await create("pp-det");
  const reader=await create("pp-ko");
  const dictionary=await (await fetch("vendor/pp-ko.dict")).text();
  const alphabet=["",...dictionary.trimEnd().split(/\r?\n/)," "];
  return {detector,reader,alphabet};
}
let ready;
async function run(model,tensor){
  const output=await model.run({[model.inputNames[0]]:tensor});
  return output[model.outputNames[0]];
}
// Drop only the interior of white gutters. Each block starts on the
// detector's stride so the remaining text keeps its original pixel alignment.
async function detectText(detector,pixels,width,height,fullPage){
  if(fullPage)return run(detector,tensor(pixels,width,height,true));
  const stride=32,block=width*stride*4;
  // A phone capture frequently ends between detector strides. The previous
  // code treated that partial block as a complete 32-row block, which could
  // feed undefined pixels to the ONNX tensor and shift the restored boxes.
  // Keep the real row count and pad only the temporary detector input.
  const blank=[];
  const sourceBlocks=[];
  for(let offset=0,blockIndex=0;offset<pixels.length;offset+=block,blockIndex++){
    const actualRows=Math.min(stride,height-blockIndex*stride);
    if(actualRows<=0)break;
    let white=true;
    for(let i=offset;i<offset+actualRows*width*4;i+=4){
      if(pixels[i]<228||pixels[i+1]<228||pixels[i+2]<228){white=false;break;}
    }
    blank.push(white);
    sourceBlocks.push({index:blockIndex,rows:actualRows});
  }
  const kept=[];
  for(let y=0;y<blank.length;y++){
    if(blank[y]&&blank[y-1]!==false&&blank[y+1]!==false)continue;
    kept.push(sourceBlocks[y]);
  }
  if(!kept.length)return;
  const packedHeight=kept.length*stride;
  const needsPack=kept.length!==sourceBlocks.length||kept.some(source=>source.rows!==stride);
  if(needsPack){
    const packed=new Uint8ClampedArray(width*packedHeight*4);
    packed.fill(255);
    for(const [slot,source] of kept.entries()){
      const start=source.index*block;
      const end=start+source.rows*width*4;
      packed.set(pixels.subarray(start,end),slot*block);
    }
    pixels=packed;
  }
  // Tall scroll chapters also have wide blank margins, especially around
  // isolated replies. Trim only complete white columns outside all content.
  // Preserve 96px of context on either side and the model's 32px alignment.
  const rows=packedHeight;
  let left=0,right=width;
  if(width>=512){
    let lo=width,hi=0;
    for(let y=0;y<rows;y++){
      const start=y*width*4;
      for(let x=0;x<lo;x++){
        const i=start+x*4;
        if(pixels[i]<228||pixels[i+1]<228||pixels[i+2]<228){lo=x;break;}
      }
      for(let x=width-1;x>=hi;x--){
        const i=start+x*4;
        if(pixels[i]<228||pixels[i+1]<228||pixels[i+2]<228){hi=x+1;break;}
      }
      if(lo<=stride*3&&hi>=width-stride*3)break;
    }
    const l=Math.max(0,Math.floor(lo/stride)-3)*stride,r=Math.min(width,(Math.ceil(hi/stride)+3)*stride);
    if(r>l&&r-l<width*.8){
      left=l;right=r;
      // contrastRetry still needs the full scaled raster if detection
      // misses. Only compact in place when we own a private gutter copy.
      const cropped=needsPack?pixels:new Uint8ClampedArray((right-left)*rows*4);
      for(let y=0;y<rows;y++){
        cropped.set(pixels.subarray(4*(y*width+left),4*(y*width+right)),4*y*(right-left));
      }
      pixels=cropped;
    }
  }
  const span=right-left;
  const map=await run(detector,tensor(pixels,span,rows,true));
  // A partial final block was padded above; restore it even when no gutter was removed.
  if(!needsPack&&span===width)return map;
  // Restore coordinates before finding connected components. Both the line
  // recognizer and the lettering masks use the full, unmodified artwork.
  const restored=new Float32Array(width*height);
  const step=span*stride;
  for(const [i,source] of kept.entries()){
    const y=source.index*stride;
    const actualRows=source.rows;
    if(span===width)restored.set(map.data.subarray(i*step,i*step+actualRows*width),y*width);
    else for(let j=0;j<actualRows;j++){
      const start=i*step+j*span;
      restored.set(map.data.subarray(start,start+span),(y+j)*width+left);
    }
  }
  return {trimmed:true,data:restored,dims:[1,1,height,width]};
}
// Each channel has only 256 possible byte values. Reuse the exact float32
// normalization for every tile, including the small line rereads.
const normalizedBytes=[false,true].map(detect=>{
  const mean=detect?[.485,.456,.406]:[.5,.5,.5],std=detect?[.229,.224,.225]:[.5,.5,.5];
  return mean.map((bias,c)=>Float32Array.from({length:256},(_,v)=>(v/255-bias)*(1/std[c])));
});
function tensor(pixels,width,height,detect){
  const count=width*height,values=new Float32Array(count*3);
  const [blue,green,red]=normalizedBytes[detect?1:0];
  for(let i=0,p=0;i<count;i++,p+=4){
    values[i]=blue[pixels[p+2]];
    values[count+i]=green[pixels[p+1]];
    values[2*count+i]=red[pixels[p]];
  }
  return new ort.Tensor("float32",values,[1,3,height,width]);
}
// A washed-out screenshot can have enough structure for the page heuristics
// but too little contrast for PP-OCR's detector. Keep this fallback cheap and
// rare: only build a grayscale histogram stretch when the first pass found no
// components and the sampled image range is genuinely narrow.
function contrastRetry(pixels){
  let low=255,high=0;
  for(let i=0;i<pixels.length;i+=16){
    const value=(77*pixels[i]+150*pixels[i+1]+29*pixels[i+2])>>8;
    low=Math.min(low,value);high=Math.max(high,value);
  }
  if(high-low>=128||high-low<24)return;
  const from=Math.max(0,low-8),to=Math.min(255,high+8),span=to-from;
  if(span<24)return;
  const enhanced=new Uint8ClampedArray(pixels.length);
  for(let i=0;i<pixels.length;i+=4){
    const value=(77*pixels[i]+150*pixels[i+1]+29*pixels[i+2])>>8;
    const mapped=Math.max(0,Math.min(255,Math.round((value-from)*255/span)));
    enhanced[i]=enhanced[i+1]=enhanced[i+2]=mapped;
    enhanced[i+3]=pixels[i+3];
  }
  return enhanced;
}
// Follow connected text pixels on Paddle's probability map. Only horizontal lines
// are eligible for the Korean recognizer. Other orientations use the existing scanner.
function boxes({data,dims},width,height){
  const [h,w]=dims.slice(-2),queue=new Int32Array(w*h),out=[];
  for(let start=0;start<data.length;start++){
    if(data[start]<.32)continue;
    let l=w,t=h,r=0,b=0,sum=data[start],size=1;
    data[start]=0;queue[0]=start;
    for(let i=0;i<size;i++){
      const index=queue[i],x=index%w,y=Math.floor(index/w);
      l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y);
      for(let yy=Math.max(0,y-1);yy<=Math.min(h-1,y+1);yy++){
        for(let xx=Math.max(0,x-1);xx<=Math.min(w-1,x+1);xx++){
          const next=yy*w+xx;
          if(data[next]<.32)continue;
          sum+=data[next];queue[size++]=next;data[next]=0;
        }
      }
    }
    const rw=r-l+1,rh=b-t+1;
    if(rw<5||rh<4||rw<rh*.7||rh>h*.25||size<rw*rh*.18||sum/size<.55)continue;
    const pad=.75*rw*rh/(rw+rh);
    const x=Math.max(0,Math.floor((l-pad)*width/w)),y=Math.max(0,Math.floor((t-pad)*height/h));
    const right=Math.min(width,Math.ceil((r+1+pad)*width/w));
    const bottom=Math.min(height,Math.ceil((b+1+pad)*height/h));
    out.push([x,y,right-x,bottom-y]);
    if(out.length>=100)break;
  }
  return out;
}
// Paddle adds padding to each component. Adjacent words on a baseline can
// overlap in that padding, so recognize their union before decoding syllables.
function baselines(boxes){
  const lines=[];
  for(const [x,y,w,h] of boxes.sort((a,b)=>a[0]-b[0])){
    const line=lines.find(([l,t,a,b])=>{
      const unit=Math.min(b,h),gap=x-l-a;
      return gap>=-.7*unit&&gap<.36*unit&&unit>=.6*Math.max(b,h)&&
        Math.abs(t+b/2-y-h/2)<unit*.26;
    });
    if(line){
      line[2]=Math.max(line[2],x+w-line[0]);
      line[3]=Math.max(line[1]+line[3],y+h)-Math.min(line[1],y);
      line[1]=Math.min(line[1],y);
    }else lines.push([x,y,w,h]);
  }
  return lines;
}
// A detector can return only the last word or one tall block for a whole
// balloon. Restore the printed rows when a clear group corroborates the box.
function completeGroups(lines,pixels,width,height,groups=[]){
  if(!lines.length)return lines;
  for(const inverted of [false,true]){
    for(const spot of FerryPanels.spots(pixels,width,height,inverted,true)){
      if(!spot.clearMargin)continue;
      if(spot.soft){
        if(!inverted&&spot.rows>=3&&spot.rows<=6&&spot.rect[2]*spot.rect[3]<=200000)groups.push(spot);
        continue;
      }
      if(spot.rows<3){
        // A short outlined sound can register as just its trailing dots.
        const [x,y,w,h]=spot.rect;
        if(!inverted&&h>=width*.09&&w>h&&w<3*h&&w*h<90000&&
            lines.some(([l,t,a,b])=>l>=x&&t>=y&&l+a<=x+w&&t+b<=y+h&&a<w*.45)&&
            !lines.some(([l,t,a,b])=>l<x+w&&l+a>x&&t<y+h&&t+b>y&&a>w*.5)&&
            outlineCrop(pixels,width,height,...spot.rect,true))lines.push(spot.rect);
        continue;
      }
      const heights=spot.lines.map(line=>line[3]),unit=Math.max(...heights);
      if(unit<12)continue;
      const [x,y,w,h]=spot.rect;
      const inside=([l,t,a,b])=>l+a/2>=x&&l+a/2<x+w&&t+b/2>=y&&t+b/2<y+h&&
        a<=w+unit&&b<=h+2*unit;
      const matches=lines.filter(inside);
      if(!matches.length)continue;
      // Component rows can be the detached bars of Hangul, not separate
      // lines. Keep two or more well-separated detector baselines when
      // together they already enclose every ink band on the page.
      if(!inverted&&matches.length<spot.rows){
        // The dots and final mark can extend past the component envelope.
        // Never expand the set of boxes we are allowed to *remove* below.
        const encloses=([l,t,a,b],[u,v,c,d])=>u>=l-2&&u+c<=l+a+2&&v>=t-2&&v+d<=t+b+2;
        const intact=lines.filter(line=>line[2]>=line[3]*1.35&&line[2]<=w+3*unit&&line[3]<=unit*2.9&&
          spot.lines.some(part=>encloses(line,part)));
        if(intact.length>=2&&intact.length<spot.rows&&
          intact.every(([,t,,b],i)=>intact.every(([,v,,d],j)=>i===j||Math.abs(t+b/2-v-d/2)>.72*Math.max(b,d)))&&
          spot.lines.every(part=>intact.some(line=>encloses(line,part))))continue;
      }
      if(!inverted&&spot.rows<=6&&w*h<=200000&&unit>=width*.035)groups.push(spot);
      if(Math.min(...heights)<unit*.62)continue;
      if(matches.length>=spot.rows&&matches.every(line=>line[3]<=unit*2))continue;
      lines=lines.filter(line=>!inside(line));
      for(const [l,t,a,b] of spot.lines){
        const pad=Math.min(l,t,width-l-a,height-t-b,Math.round(b*.16));
        lines.push([l-pad,t-pad,a+pad*2,b+pad*2]);
      }
    }
  }
  return lines.sort((a,b)=>a[1]-b[1]||a[0]-b[0]).slice(0,100);
}
// A detector can split a line at the consonants inside each Hangul block.
// Retry pairs of neighboring ink bands only when the first reading failed.
// Require a confident full line and keep the original coordinates for erasing.
async function recoverBands(groups,rows,pixels,width,height,readLine){
  for(const spot of groups){
    for(let i=0;i<spot.lines.length-1;i++){
      const [x,y,w,h]=spot.lines[i],[l,t,a,b]=spot.lines[i+1];
      if(t-y>h*1.6||Math.min(w,a)<Math.max(w,a)*.44||Math.abs(x+w/2-l-a/2)>Math.max(w,a)*.25)continue;
      const pad=Math.ceil((t+b-y)*.09);
      const left=Math.max(0,Math.min(l,x)-pad),top=Math.max(0,y-pad);
      const W=Math.min(width-left,Math.max(x+w,l+a)-left+pad),H=Math.min(height-top,t+b-top+pad);
      if(W<H*1.3||H>width*.23)continue;
      const parts=rows.filter(({box:[u,v,c,d]})=>(u+c/2)*width>=left&&(u+c/2)*width<left+W&&
        (v+d/2)*height>=top&&(v+d/2)*height<top+H);
      if(!parts.length||parts.some(r=>r.effect||r.box[3]*height>H*1.2||
        r.confidence>=.78&&/[가-힣]{2}/u.test(r.text)))continue;
      // Remove pale artwork and watermark strokes for OCR, leaving their
      // actual colors on the original page for the lettering renderer.
      const crop=new OffscreenCanvas(W,H),ctx=crop.getContext("2d");
      const binary=ctx.createImageData(W,H);
      let dark=0;
      for(let j=0;j<H;j++)for(let k=0;k<W;k++){
        const pos=4*((top+j)*width+left+k);
        const ink=Math.max(pixels[pos],pixels[pos+1],pixels[pos+2])<=130;
        if(ink)dark++;
        const dest=4*(j*W+k);
        binary.data[dest]=binary.data[dest+1]=binary.data[dest+2]=ink?0:255;
        binary.data[dest+3]=255;
      }
      if(dark<W*H*.045||dark>W*H*.4)continue;
      ctx.putImageData(binary,0,0);
      const merged=await readLine(0,0,W,H,1.35,0,crop);
      if(merged.confidence<.8||!/[가-힣]{2}/u.test(merged.text))continue;
      const check=await readLine(0,0,W,H,1.6,0,crop);
      if(check.confidence<.8||check.text!==merged.text)continue;
      for(const row of parts)rows.splice(rows.indexOf(row),1);
      rows.push({...merged,box:[left/width,top/height,W/width,H/height]});
      i++;
    }
  }
}
// Oversized questions can be detected as several empty boxes. Ignore
// narrow rails at the page edges and tolerate antialiased horizontal bars.
function displayBands(data,width,height){
  const bands=[];
  let start=0,top=-1,left=width,right=0,ink=0,soft=0;
  const gap=Math.ceil(width*.016),rail=Math.max(2,Math.floor(width*.012));
  for(let y=0;y<height;y+=2){
    let l=width,r=0,dark=0,gray=0;
    for(let x=rail;x<width-rail;x+=2){
      const tone=data[(y*width+x)*4+1];
      if(tone<45){l=Math.min(l,x);r=x;dark++;}
      else if(tone<225)gray++;
    }
    soft=gray>width*.04?soft+1:0;
    if(dark+gray>width*.44||soft>2||soft&&top<0){
      start=y+2;top=-1;soft=0;
    }else if(dark>=2||top>=0&&gray>width*.04){
      if(top===-1){top=y;left=width;right=0;ink=0;}
      left=Math.min(left,l);right=Math.max(right,r);ink+=dark*4;
    }else{
      const h=y-top,w=right-left+2;
      if(top>=start+gap&&h>width*.14&&h<width*.37&&w>h*1.35&&left>width*.05&&right<width*.95&&
        ink>w*h*.1&&ink<w*h*.5&&bands.length<3)bands.push([left,top,w,h]);
      start=top>=0?y:start;top=-1;
    }
  }
  return bands;
}
// A pair of printed dots immediately before a question mark is a pause.
// Check the independent ink columns because CTC can collapse either dot.
function displayPause(data,width,[x,y,w,h],text){
  if(!/[가-힣][.·]?[?？]$/u.test(text))return text;
  const parts=[];
  for(let col=x+w-1;col>=x&&col>x+w-h*1.7;col--){
    let top=y+h,bottom=y;
    for(let row=y;row<y+h;row++){
      if(data[4*(row*width+col)+1]>120)continue;
      top=Math.min(top,row);bottom=row+1;
    }
    if(bottom<=top)continue;
    const part=parts.at(-1);
    if(part?.l===col+1){
      part.l=col;part.t=Math.min(part.t,top);part.b=Math.max(part.b,bottom);
    }else parts.push({l:col,r:col+1,t:top,b:bottom});
  }
  const [mark,...other]=parts;
  if(!mark||mark.b-mark.t<h*.55)return text;
  let dots=0;
  for(const p of other){
    if(p.t<y+h*.66||p.b-p.t>h*.25||p.r-p.l>h*.25||p.r-p.l<h*.04)break;
    dots++;
  }
  return dots>=2?text.replace(/[.·]?([?？])$/u,"…$1"):text;
}
// Recover faintly connected letters and dots beside a detected line. Only
// follow ink on solid black or white paper, stopping at an empty gutter.
function printBounds(data,width,height,x,y,w,h){
  if(h<18||h>width*.29||w<h*.72)return;
  const gray=(a,b)=>data[(b*width+a)*4+1];
  let dark=0,light=0;
  for(let b=y;b<y+h;b++)for(let a=x;a<x+w;a++){
    const tone=gray(a,b);
    if(tone<24)dark++;
    if(tone>231)light++;
  }
  if(Math.max(dark,light)<w*h*.57||dark+light<w*h*.86)return;
  const ink=dark>light?(a,b)=>gray(a,b)>130:(a,b)=>gray(a,b)<125;
  const occupied=b=>{
    for(let a=x;a<x+w;a++)if(ink(a,b))return true;
    return false;
  };
  let top=y+Math.floor(h*.24),bottom=y+Math.ceil(h*.76);
  while(top>0&&top>y-h*.12&&occupied(top-1))top--;
  while(bottom<height&&bottom<y+h*1.12&&occupied(bottom))bottom++;
  // The horizontal vowel stroke of 으 is detached from the circle above it.
  // Include a nearby thin bar, but stop before a new row of letters.
  for(let bar=bottom;bar<Math.min(height,bottom+h*.27,y+h);bar++){
    let count=0;
    for(let a=x;a<x+w;a++)if(ink(a,bar))count++;
    if(count>w*.55&&w>h*1.6){
      bottom=bar+Math.round(h*.32);
      break;
    }
  }
  const pad=Math.round(h*.1),mid=x+w/2;
  const upper=Math.max(0,top-pad),lower=Math.min(height,bottom+pad);
  const start=Math.max(0,x-4*h),end=Math.min(width,x+w+4*h);
  const parts=[];
  for(let a=start;a<end;a++){
    let t=bottom+pad,b=top-pad;
    for(let j=upper;j<lower;j++){
      if(ink(a,j)){t=Math.min(t,j);b=j+1;}
    }
    if(t>=b)continue;
    const part=parts.at(-1);
    if(part&&part.r===a){
      part.r=a+1;part.t=Math.min(part.t,t);part.b=Math.max(part.b,b);
    }else parts.push({l:a,r:a+1,t,b});
  }
  const seed=parts.findIndex(p=>p.r>x&&p.l<x+w);
  if(seed<0)return;
  const enclosed=p=>p.t>upper&&p.b<lower;
  let first=seed,last=seed;
  while(first>0&&enclosed(parts[first-1])&&parts[first].l-parts[first-1].r<=h*.44)first--;
  while(last+1<parts.length&&(parts[last+1].l<x+w||
      enclosed(parts[last+1])&&parts[last+1].l-parts[last].r<=h*.44))last++;
  const run=parts.slice(first,last+1);
  // A solid decorative heart can be as tall as the word beside it. It is
  // not a syllable. Check both lobes, the notch and the taper; leave the
  // original drawing outside the text mask rather than OCR'ing it as √.
  const endMark=run.at(-1),before=run.at(-2);
  let decorated=false;
  if(before&&light>dark&&endMark.l-before.r>h*.055&&endMark.l>=mid){
    const {l,r,t,b}=endMark,a=r-l,d=b-t;
    if(d>=h*.4&&a>=d*.6&&a<=d*1.35){
      const sample=(u,v)=>ink(l+Math.floor(u*a),t+Math.floor(v*d));
      const span=v=>{
        let n=0;
        for(let i=l;i<r;i++)if(ink(i,t+Math.floor(v*d)))n++;
        return n/a;
      };
      if(sample(.25,.06)&&!sample(.5,.06)&&sample(.75,.06)&&
        span(.27)>.84&&span(.52)>.58&&span(.89)<.38&&sample(.5,.89)){
        run.pop();
        decorated=true;
      }
    }
  }
  if(h>width*.22&&!decorated&&(w<h*2.7||run.length<3))return;
  const left=run[0].l,right=run.at(-1).r;
  top=Math.min(...run.map(p=>p.t));bottom=Math.max(...run.map(p=>p.b));
  if(left>mid||right<mid||right-left<w*.54||bottom-top<h*.4||bottom-top>h*1.1)return;
  if(!run.every(enclosed))return;
  const margin=decorated?0:Math.min(left,top,width-right,height-bottom,Math.round((bottom-top)*.12));
  const dot=p=>p.b-p.t<h*.28&&p.r-p.l<h*.28&&p.t>top+(bottom-top)*.6;
  // Some comics set the ellipsis at the midline, including before a
  // final !. Three equally sized, evenly spaced dots must be visible.
  const emphasis=run.at(-1).b-run.at(-1).t>(bottom-top)*.6;
  const dots=emphasis?run.slice(-4,-1):run.slice(-3);
  const centered=dots.length===3&&run[0]!==dots[0]&&dots.every((p,i)=>{
    const a=p.r-p.l,b=p.b-p.t,unit=bottom-top;
    return b>=.06*unit&&b<=.2*unit&&a>=.65*b&&a<=1.5*b&&
      Math.abs((p.t+p.b-top-bottom)/2)<unit*.14&&Math.abs(p.t-dots[0].t)<b*.25&&
      Math.abs(b-dots[0].b+dots[0].t)<b*.35&&(!i||p.l-dots[i-1].l<=a*3.6);
  })&&Math.abs(dots[2].l-2*dots[1].l+dots[0].l)<(dots[1].r-dots[1].l)*.5;
  const pauses=[];
  let word=left;
  for(let i=1;i<=run.length-3;i++){
    if(!dot(run[i])||!dot(run[i+1])||!dot(run[i+2]))continue;
    pauses.push(Math.max(1,Math.round((run[i-1].r-word)/(bottom-top))));
    i+=2;
    word=run[i+1]?.l;
  }
  const leading=run.length>3&&run.slice(0,3).every(dot)&&!dot(run[3]);
  // Keep the gaps between whole glyph groups. At the recognition size the
  // spaces in a short line can collapse to one pixel and disappear.
  const spans=[];
  for(const p of run){
    if(dot(p)||centered&&dots.includes(p))continue;
    const last=spans.at(-1);
    if(last&&p.l-last.r<(bottom-top)*.25)last.r=p.r;
    else spans.push({l:p.l,r:p.r});
  }
  return {box:[left-margin,top-margin,right-left+2*margin,bottom-top+2*margin],
    spans:spans.map(p=>p.r-p.l),leading,pauses,decorated,innerPause:centered&&emphasis,
    trailing:word===undefined||centered&&!emphasis};
}
function restoreSpacing(text,print){
  if(!print||print.spans.length<2||!/^[가-힣]{3,22}[,.!?…]*$/u.test(text))return text;
  const count=text.match(/[가-힣]/gu).length;
  if(print.spans.length===count)return text;
  const pitch=print.spans.reduce((sum,w)=>sum+w,0)/count;
  if(pitch<print.box[3]*.45||pitch>print.box[3]*.85)return text;
  let at=0;
  const words=[];
  for(const w of print.spans){
    const letters=Math.round(w/pitch);
    if(!letters||Math.abs(w/pitch-letters)>.25)return text;
    words.push(text.slice(at,at+letters));
    at+=letters;
  }
  return at===count?words.join(" ")+text.slice(count):text;
}
function restorePauses(text,print){
  if(print?.innerPause)text=text.replace(/([가-힣])[.·…\s]*([!?？！])$/u,"$1…$2");
  if(print?.leading&&/^[.·…]*[가-힣]/u.test(text))text=text.replace(/^[.·…]*/u,"…");
  if(!print?.trailing||!/[가-힣][.·…]*$/u.test(text))return text;
  const syllables=text.replace(/[\s.·…]/gu,"");
  if(print.pauses.length<2||!/^[가-힣]+$/u.test(syllables)||
      print.pauses.reduce((sum,n)=>sum+n,0)!==syllables.length)return text.replace(/[.·…]*$/u,"…");
  let offset=0;
  return print.pauses.map(n=>{
    const part=syllables.slice(offset,offset+n);
    offset+=n;
    return part+"…";
  }).join(" ");
}
function outlineCrop(pixels,width,height,x,y,w,h,onPaper=false){
  const pad=Math.min(Math.round(h*(onPaper?.05:.25)),x,y,width-w-x,height-y-h);
  const l=x-pad,t=y-pad,a=w+pad*2,b=h+pad*2;
  if(a*b>180000)return;
  const canvas=new OffscreenCanvas(a,b),ctx=canvas.getContext("2d");
  const patch=ctx.createImageData(a,b),data=patch.data;
  for(let row=0;row<b;row++){
    const start=((t+row)*width+l)*4;
    data.set(pixels.subarray(start,start+a*4),row*a*4);
  }
  const strokes=FerryPanels.outlinedStrokes(data,a,b,onPaper?[pad,pad,w,h]:[0,0,a,b],onPaper);
  if(!strokes)return;
  const {left,top,right,bottom,light}=strokes;
  if(bottom-top>h||right-left>w)return;
  // On very dark art a bright isolated mark may only be the beginning
  // of a much larger sound effect. Require a stronger reading there.
  let lit=0;
  for(let i=1;i<data.length;i+=16)if(data[i]>65)lit++;
  const dark=lit<a*b*.1;
  data.fill(255);
  for(const pos of light)data.fill(0,pos*4,pos*4+3);
  ctx.putImageData(patch,0,0);
  const margin=Math.min(left,top,a-right-1,b-bottom-1,onPaper?8:4);
  const box=[l+left-margin,t+top-margin,right-left+1+2*margin,bottom-top+1+2*margin];
  return {canvas,box,cx:(left+right)/2,cy:(top+bottom)/2,dark};
}
function decode({data,dims},alphabet){
  const classes=dims.at(-1);
  if(Math.abs(classes-alphabet.length)>1)throw Error("Korean OCR dictionary mismatch.");
  let text="",sum=0,count=0,previous=0;
  for(let i=0;i<data.length;i+=classes){
    let best=0;
    for(let c=1;c<classes;c++)if(data[i+c]>data[i+best])best=c;
    if(best&&best!==previous){
      text+=alphabet[best]||"";
      count++;sum+=data[i+best];
    }
    previous=best;
  }
  return {text:text.normalize("NFC").trim(),confidence:sum/(count||1)};
}
// White lettering with a colored glow can be split into several partial
// detections. Look for the colored edge immediately beside the white core.
function glowingLine(data,width,[x,y,w,h]){
  if(h<20||w<h*1.35||x<3||x+w+3>width)return false;
  let white=0,edge=0,dark=0;
  for(let row=y;row<y+h;row+=2){
    for(let col=x;col<x+w;col+=2){
      const p=4*(row*width+col);
      if(Math.max(data[p],data[p+1],data[p+2])<110)dark++;
      if(Math.min(data[p],data[p+1],data[p+2])<190)continue;
      white++;
      for(const q of [p-12,p+12]){
        const low=Math.min(data[q],data[q+1],data[q+2]);
        if(low<115&&Math.max(data[q],data[q+1],data[q+2])-low>50){edge++;break;}
      }
    }
  }
  return dark>w*h*.1&&white>w*h*.012&&edge>white*.16;
}
// A two-beat impact can come back with two different vowels (쿵콩).
// Require the two actual syllable silhouettes to match the same sound
// independently. A normal two-syllable word must not be completed by guess.
function repeatedImpact(data,width,box,reading){
  const [x,y,w,h]=box;
  // Detector padding can double the printed height of a small two-beat
  // block. The independent silhouette reader still bounds the actual ink.
  if(h<10||h>64||w<h*1.25||w>h*2.6||!/^[가-힣]{2}$/u.test(reading.text))return;
  const [a,b]=reading.text;
  const sameInitial=Math.floor((a.charCodeAt(0)-0xac00)/588)===Math.floor((b.charCodeAt(0)-0xac00)/588);
  if(!sameInitial&&!FerryEffects.isSound(a)&&!FerryEffects.isSound(b))return;
  const split=Math.round(x+w/2);
  const left=[x,y,split-x,h],right=[split,y,x+w-split,h];
  let first=FerryTilt.compactPrint(data,width,left,"ko",a,true);
  let second=FerryTilt.compactPrint(data,width,right,"ko",b,true);
  // A language prior can turn two different impacts into a familiar
  // repeat, or replace the first onset. Only change a near-exact glyph.
  // A bit of hinting noise is fine on the unchanged, unambiguous peer.
  const strong=(hit,original)=>hit.lead>.015&&(hit.confidence>.995||
    hit.text===original&&hit.confidence>=.98&&hit.lead>.15);
  if(first&&second&&first.text!==second.text&&(first.text===a||second.text===b)&&
    (FerryEffects.isSound(first.text)||FerryEffects.isSound(second.text))&&
    strong(first,a)&&strong(second,b)){
    return {text:first.text+second.text,confidence:Math.min(first.confidence,second.confidence)};
  }
  if(!sameInitial||a===b&&FerryEffects.isSound(a))return;
  // When OCR disagrees but one shape is nearly exact, let that syllable
  // break a visual tie on its neighbor. Never overwrite a distinct shape,
  // and require both silhouettes to independently score at least 99%.
  if(a!==b&&(!first||!second)){
    const peer=first||second;
    if(!peer||peer.confidence<.99||!reading.text.includes(peer.text)||!FerryEffects.isSound(peer.text))return;
    const match=FerryTilt.compactPrint(data,width,first?right:left,"ko",peer.text);
    if(!match||match.text!==peer.text||match.confidence<.99)return;
    if(first)second=match;else first=match;
  }
  if(!first||second?.text!==first.text||!FerryEffects.isSound(first.text))return;
  const score=Math.min(first.confidence,second.confidence);
  if(score<.96){
    // On fractional baselines the same font can place the two beats on
    // different subpixels. Accept that variation only with equal measured
    // glyphs and two clear winners, one of which is a near-exact match.
    if(score<.9||Math.max(first.confidence,second.confidence)<.96||reading.confidence>=.95||
       !(first.lead>.22&&second.lead>.22)||!first.box||!second.box)return;
    const [x0,y0,w0,h0]=first.box,[x1,y1,w1,h1]=second.box;
    if(h0<18||Math.abs(w0-w1)>1||Math.abs(h0-h1)>1||Math.abs(y0-y1)>1||
       x1-x0<w0||x1-x0>w0*1.35)return;
    return {text:first.text.repeat(2),confidence:score};
  }
  if(!reading.text.includes(first.text)&&score<.995){
    // Grey antialiasing can shift a stroke by a pixel. Only accept that
    // variation when both shapes decisively beat their nearest rivals.
    if(score<.97||reading.confidence>=.9||!(first.lead>.12&&second.lead>.12))return;
  }
  return {text:first.text.repeat(2),confidence:score};
}
// Two touching balloons can share a short neck of paper. Verify the
// inward curve on BOTH sides, with quiet white paper at the join, before
// treating centered lines as separate speakers.
// A letter or form can have several columns of short text separated by
// horizontal rules. Grouping vertically erases those rules and translates
// different fields as a single phrase. Require a continuous dark divider
// on light paper across more than just the text in either cell.
function separateFields(rows,pixels,width,height){
  if(rows.length<3)return;
  for(const r of rows){
    if(r.effect||r.outlined||r.confidence<.75||!/[가-힣]/u.test(r.text))continue;
    const [x,y,w,h]=r.box,size=h*height;
    if(size<12||size>width*.095||w>.38)continue;
    const left=Math.max(0,Math.floor(x*width-size)),right=Math.min(width,Math.ceil((x+w)*width+size));
    if(right-left<size*3)continue;
    const light=(l,t)=>pixels[(t*width+l)*4+1];
    const rule=(start,end)=>{
      for(let t=Math.max(3,Math.floor(start));t<=Math.min(height-4,end);t++){
        let ink=0;
        for(let i=left;i<right;i+=2){
          const v=light(i,t);
          if(v<175&&light(i,t-3)-v>51&&light(i,t+3)-v>51)ink++;
        }
        if(ink*2>=(right-left)*.85)return true;
      }
      return false;
    };
    if(rule((y-.48*h)*height,(y+.18*h)*height)&&rule((y+.82*h)*height,(y+1.52*h)*height)){
      r.field=true;
    }
  }
}
function separateBalloons(rows,pixels,width,height){
  separateFields(rows,pixels,width,height);
  for(let i=1;i<rows.length;i++){
    const upper=rows[i-1],lower=rows[i];
    if(upper.paperTone!=="light"||lower.paperTone!=="light"||upper.effect||lower.effect)continue;
    const [x,y,w,h]=upper.box,[a,b,c,d]=lower.box;
    const size=Math.round(Math.min(h,d)*height);
    if(size<15||size>100||Math.abs(x+w/2-a-c/2)*width>size*.6||
      Math.abs(b-y-h)*height>size*.55||Math.max(w,c)*width>size*5)continue;
    const center=Math.round((x+w/2+a+c/2)*width/2),reach=Math.min(center,width-center-1,size*5);
    const start=Math.round((y+h/2)*height),end=Math.round((b+d/2)*height);
    if(end-start<size*.88||end-start>size*2.3||reach<size*1.6)continue;
    const span=row=>{
      let left=reach,right=-reach,white=0;
      for(let dx=-reach;dx<=reach;dx++){
        const k=4*(row*width+center+dx);
        if(Math.min(pixels[k],pixels[k+1],pixels[k+2])<246)continue;
        left=Math.min(left,dx);right=dx;white++;
      }
      return {left,right,white};
    };
    const top=span(start),bottom=span(end);
    for(let k=start+Math.floor(size*.33);k<end-size*.32;k++){
      const {left,right,white}=span(k);
      if(left>=-size*.7||right<=size*.7||white<(right-left)*.96)continue;
      if(left-Math.max(top.left,bottom.left)<size*.3||Math.min(top.right,bottom.right)-right<size*.3)continue;
      lower.newBalloon=true;
      break;
    }
  }
}
// Distinguish captions on white paper from lettering on a dark prop.
// The gap between two such surfaces can be smaller than the line height.
function paperStyle(data,width,height,x,y,w,h){
  if(h<width*.025)return;
  // At high magnification the detector can split a distressed wordmark
  // into several fragments. Test the surrounding band at full width too.
  if(x<=width*.05&&w>=width*.3&&w<width*.94&&h>=width*.17&&h<=width*.27&&
      y>width*.3&&y+h+width*.3<height){
    const pad=Math.ceil(h*.23);
    const band=paperStyle(data,width,height,0,Math.floor(y)-pad,width,Math.ceil(h)+2*pad);
    if(band?.wordmark)return band;
  }
  let light=0,dark=0,total=0;
  for(let j=Math.floor(y);j<y+h;j+=3)for(let i=Math.floor(x);i<x+w;i+=3){
    const p=(j*width+i)*4;
    if(Math.min(data[p],data[p+1],data[p+2])>230)light++;
    if(Math.max(data[p],data[p+1],data[p+2])<70)dark++;
    total++;
  }
  if(light>total*.64)return {paperTone:"light"};
  if(dark>total*.64)return {paperTone:"dark"};
  // An edge-to-edge, heavy title mark with large empty gutters should
  // not trigger fallback OCR of a few disconnected decorative strokes.
  const gap=Math.ceil(width*.18);
  if(w<width*.94||h<width*.20||h>width*.45||height<width*1.25||
    y<gap||y+h+gap>=height||dark<total*.36||light<total*.34||light+dark<total*.85)return;
  // A dense illustration in the middle of an otherwise empty strip
  // does not qualify. Verify ink near both edges and throughout the band.
  for(let k=0;k<8;k++){
    const left=Math.floor(k*width/8),right=Math.floor((k+1)*width/8);
    let ink=0,n=0;
    for(let i=left;i<right;i+=4)for(let j=Math.floor(y);j<y+h;j+=4){
      if(data[4*(j*width+i)+1]<65)ink++;
      n++;
    }
    if(ink<n*.16)return;
  }
  for(let i=0;i<width;i+=4)for(let j=1;j<=gap;j+=4){
    const t=4*(Math.floor(y-j)*width+i),b=4*(Math.floor(y+h+j)*width+i);
    if(Math.min(data[t],data[t+1],data[t+2],data[b],data[b+1],data[b+2])<225)return;
  }
  return {wordmark:true};
}
async function recognize(image,detail,allowGlow,artwork,fullPage=false,area){
    const {width,height}=image;
    const scale=Math.min(1.6,(detail?1728:1472)/Math.max(width,height));
    const size=n=>Math.max(32,Math.round(n*scale/32)*32);
    const canvas=new OffscreenCanvas(size(width),size(height));
    const ctx=canvas.getContext("2d",{willReadFrequently:true});
    ctx.drawImage(image,0,0,canvas.width,canvas.height);
    const scaled=ctx.getImageData(0,0,canvas.width,canvas.height).data;
    if(!FerryPanels.hasContent(scaled,canvas.width,canvas.height))return [];
    const {detector,reader,alphabet}=await (ready??=open());
    let map=await detectText(detector,scaled,canvas.width,canvas.height,fullPage);
    let detected=map?baselines(boxes(map,width,height)):[];
    if(!detected.length&&!fullPage){
      const enhanced=contrastRetry(scaled);
      if(enhanced){
        map=await detectText(detector,enhanced,canvas.width,canvas.height,false);
        detected=map?baselines(boxes(map,width,height)):[];
      }
    }
    const rows=[];
    canvas.width=width;canvas.height=height;
    ctx.drawImage(image,0,0);
    const pixels=ctx.getImageData(0,0,width,height).data;
    const groups=[];
    // Keep contextual pixels for detection, but do not run the neural
    // reader on other balloons in the margin of a targeted retry. The
    // caller retains the full-page readings of everything outside 'area'.
    const near=([x,y,w,h])=>!area||x+w>=area[0]-h*.5&&x<=area[0]+area[2]+h*.5&&
      y+h>=area[1]-h*.25&&y<=area[1]+area[3]+h*.25;
    const lines=completeGroups(detected,pixels,width,height,groups).filter(near);
    const glowing=allowGlow?lines.filter(line=>glowingLine(pixels,width,line)):[];
    canvas.height=48;
    async function readLine(x,y,w,h,stretch=1,angle=0,source=image){
      const resized=Math.min(960,Math.max(16,Math.round(w*48*stretch/h)));
      const aligned=Math.ceil(resized/8)*8;
      if(canvas.width!==aligned)canvas.width=aligned;
      else ctx.resetTransform();
      ctx.fillStyle=source===image?"#808080":"#fff";ctx.fillRect(0,0,canvas.width,48);
      if(angle||source!==image){
        ctx.translate(resized/2,24);ctx.scale(resized/w,48/h);ctx.rotate(-angle);
        ctx.drawImage(source,-x-w/2,-y-h/2);
      }else ctx.drawImage(image,x,y,w,h,0,0,resized,48);
      const crop=ctx.getImageData(0,0,canvas.width,48).data;
      return decode(await run(reader,tensor(crop,canvas.width,48,false)),alphabet);
    }
    const compact=text=>text.replace(/\s/gu,"");
    for(const line of lines){
      let [x,y,w,h]=line;
      const handwriting=allowGlow&&handLettering(pixels,width,height,line);
      if(handwriting){rows.push(handwriting);continue;}
      const print=printBounds(pixels,width,height,x,y,w,h);
      if(print){
        const close=allowGlow&&handLettering(pixels,width,height,print.box);
        if(close){rows.push(close);continue;}
      }
      let reading=await readLine(...line),expanded;
      // Similar initials such as ㄷ and ㅌ can collapse at normal pitch.
      // Re-read short, uncertain lines at two widths and require agreement
      // on both the spelling and punctuation before changing a syllable.
      if(reading.confidence>=.75&&reading.confidence<.97&&w>h*1.6&&
        /^[가-힣]{2,6}[,?!…]$/u.test(reading.text)){
        const wide=expanded=await readLine(...line,1.6);
        if(wide.confidence>=.96&&wide.confidence>reading.confidence+.03&&
          wide.text.length===reading.text.length&&wide.text.at(-1)===reading.text.at(-1)&&
          Array.from(reading.text).filter((c,i)=>wide.text[i]!==c).length===1){
          const second=await readLine(...line,1.3);
          if(second.text===wide.text&&second.confidence>=.88)reading=wide;
        }
      }
      // Tightening the crop can change a name's final vowel and drop
      // its period. Verify readable punctuation at a wider pitch first.
      if(reading.confidence>=.7&&reading.confidence<.92&&/[가-힣]{2}[.!?]$/u.test(reading.text)){
        const wide=expanded||await readLine(...line,1.6);
        if(wide.confidence>=.93&&compact(wide.text)===compact(reading.text))reading=wide;
      }
      if(print){
        const [l,t,a,b]=print.box;
        const extendsInk=l<x-2||l+a>x+w+2;
        if(extendsInk||reading.confidence<.96||reading.text.includes("()")){
          const precise=await readLine(l,t,a,b);
          const gain=precise.confidence-reading.confidence;
          const recovers=reading.text.includes("()")&&compact(precise.text).length>compact(reading.text).length;
          if(precise.confidence>=.6&&(gain>0||gain>-.12&&(recovers||extendsInk&&precise.text.length>=reading.text.length))){
            if(compact(reading.text)===compact(precise.text)&&reading.text.length>precise.text.length)precise.text=reading.text;
            reading=precise;
          }
        }
        [x,y,w,h]=print.box;
      }
      // Outlined handwriting often slopes across the panel. Undo the tilt
      // for recognition only. Keep the mask aligned with the printed artwork.
      const shortQuestion=/^[가-힣][?!]$/u.test(reading.text);
      if((!print||shortQuestion)&&reading.confidence<.92&&h>=width*.10&&h<=width*.28&&w>h&&w<h*4){
        const cropWidth=w*.96,cropHeight=(h-w*.16)*.75;
        const left=x+(w-cropWidth)/2,top=y+(h-cropHeight)/2;
        for(const angle of [-.17,.17]){
          const tilted=await readLine(left,top,cropWidth,cropHeight,1,angle);
          if(tilted.confidence<.9||tilted.confidence<reading.confidence+.05||
              (shortQuestion?tilted.text!==reading.text:(tilted.text.match(/[가-힣]/gu)?.length||0)<2))continue;
          reading=tilted;
          x=left;w=cropWidth;
          const inkHeight=Math.min(h,cropHeight+w*.2);
          y+=(h-inkHeight)/2;h=inkHeight;
        }
      }
      // Handwritten Hangul occasionally splits into a digit and a Latin
      // capital. Check two different vertical crops at a wider pitch. The
      // tight crop can clip a comma, so keep the original punctuation.
      if(/^[가-힣][3E][Hh][,，.?!]$/u.test(reading.text)&&w>h&&w<3*h&&h>=15){
        const pad=Math.round(h*.09);
        if(x>=pad&&y>=pad&&x+w+pad<=width&&y+h+pad<=height){
          const tight=await readLine(x-pad,y+pad,w+2*pad,h-2*pad,1.6);
          const word=compact(tight.text).replace(/[,，.?!]$/u,"");
          if(tight.confidence>=.93&&/^[가-힣]{2}$/u.test(word)&&word[0]===reading.text[0]){
            const full=await readLine(x,y-pad,w,h+2*pad,1.6);
            if(full.confidence>=.88&&word===compact(full.text).replace(/[,，.?!]$/u,""))
              reading={text:word+reading.text.at(-1),confidence:Math.min(tight.confidence,full.confidence)};
          }
        }
      }
      // Neighboring baselines sometimes overlap by half a glyph. Compare
      // the same line at two heights and pitches, without the next row's
      // strokes. A very weak first read needs three agreeing crops.
      if(reading.confidence<.74&&h>=24&&h<=92&&w>h*1.45&&w<h*4&&/[가-힣]{2}/u.test(reading.text)&&
          lines.some(([l,t,a,b])=>Math.abs(x+w/2-l-a/2)<h*.55&&Math.abs(t-y)>h*.45&&
            Math.min(t+b,y+h)-Math.max(t,y)>h*.25)){
        const votes=new Map();
        for(const [inset,pitch] of [[.15,1.3],[.23,1.3],[.19,1.6],[.23,1.6]]){
          const dy=Math.round(inset*h);
          const guess=await readLine(x,y+dy,w,h-2*dy,pitch);
          const key=compact(guess.text);
          if(!/^[가-힣]{2,8}[,?!…]?$/u.test(key)||guess.confidence<.45)continue;
          const vote=votes.get(key)||{count:0,best:guess};
          if(guess.confidence>vote.best.confidence)vote.best=guess;
          votes.set(key,vote);
          if(++vote.count>=2&&vote.best.confidence>=.8)break;
        }
        for(const {count,best} of votes.values()){
          if(best.confidence<reading.confidence+.10||count<2||
             best.confidence<.8&&(count<3||best.confidence<.65))continue;
          reading=best;
          const dy=Math.round(h*.16);y+=dy;h-=2*dy;
          break;
        }
      }
      let outlined=false;
      // Short cries on white paper often lose the vertical vowel when
      // compressed. Compare readings at a wider pitch before discarding them.
      if(print&&h>=width*.08&&h<=width*.18&&w>=h*.72&&w<=h*1.6&&
        reading.confidence<.94&&/^[가-힣][.…·~]*$/u.test(reading.text)){
        const wide=await readLine(x,y,w,h,1.66);
        const tilted=await readLine(x,y,w,h,1.66,w<h*1.2?.16:-.16);
        const best=tilted.confidence>wide.confidence?tilted:wide;
        if(best.confidence>=.85&&best.confidence>reading.confidence&&Math.min(wide.confidence,tilted.confidence)>=.55&&
           wide.text[0]===tilted.text[0]&&/^[가-힣][.…·~]*$/u.test(best.text))reading=best;
      }
      if(/[가-힣]~$/u.test(reading.text)&&reading.confidence>=.7&&reading.confidence<.9&&h>width*.06&&w<1.6*h){
        const wide=await readLine(x,y,w,h,1.6);
        if(wide.confidence>=.9&&wide.text===reading.text)reading=wide;
      }
      if(!print&&reading.confidence<.8&&h>=width*.10&&h<=width*.25&&w>h*1.35){
        const crop=outlineCrop(pixels,width,height,...line);
        if(crop){
          const a=line[2]*.98,b=line[3]*(crop.box[3]<line[3]*.75?.56:.85);
          const plain=await readLine(crop.cx-a/2,crop.cy-b/2,a,b,1,0,crop.canvas);
          if(plain.confidence>=.92&&/[가-힣]{2}/u.test(plain.text)){
            reading=plain;
            outlined=true;
            if(crop.box[1]<y||crop.box[1]+crop.box[3]>y+h)[x,y,w,h]=crop.box;
          }
        }
      }
      // Fine handwriting on artwork needs its white inner strokes separated
      // from the black outline too. Restrict the small pass to weak Hangul.
      const smallOutline=h>=Math.max(24,width*.045)&&h<width*.09&&reading.confidence<.84&&
        /[가-힣]/u.test(reading.text)&&w<h*5;
      if(!outlined&&(smallOutline||h>=width*.09)&&h<=width*.31&&w>h*1.2){
        const crop=outlineCrop(pixels,width,height,Math.floor(x),Math.floor(y),Math.floor(w),Math.floor(h),true);
        if(crop){
          const [l,t,a,b]=crop.box;
          if(reading.confidence<.9||!/[가-힣]{2}/u.test(reading.text)){
            for(const angle of [0,-.18,.18]){
              const cropHeight=b-Math.abs(angle)*a*.6;
              const plain=await readLine(crop.cx-a/2,crop.cy-cropHeight/2,a,cropHeight,1,angle,crop.canvas);
              if(plain.confidence>=.78&&plain.confidence>reading.confidence&&/[가-힣]{2}/u.test(plain.text))reading=plain;
            }
          }
          const minimum=smallOutline?.86:crop.dark&&h>width*.22?.92:.75;
          if(reading.confidence>=minimum&&/[가-힣]{2}/u.test(reading.text)){
            outlined=true;
            [x,y,w,h]=[l,t,a,b];
          }
        }
      }
      if(print?.innerPause&&reading.confidence<.92&&w>h*2.6){
        // In a drawn-out cry CTC can collapse a repeated syllable before
        // the ellipsis. Compare two pitches of the full printed line.
        const wide=await readLine(x,y,w,h,1.6);
        const longer=compact(wide.text),shorter=compact(reading.text);
        const dropped=longer.slice(0,-2)+longer.at(-1)===shorter;
        const partial=/[ㄱ-ㅎ][!?]$/u.test(shorter)&&longer.slice(0,-2)===shorter.slice(0,-2)&&
          longer.at(-1)===shorter.at(-1)&&longer.at(-2)?.normalize("NFKD")[0]===shorter.at(-2).normalize("NFKD");
        if(wide.confidence>=.9&&/^[가-힣]{3,8}[!?]$/u.test(longer)&&(dropped||partial)){
          const check=await readLine(x,y,w,h,partial?1.7:1.9);
          if(check.confidence>=.9&&compact(check.text)===longer)reading=wide;
        }
      }else if(print&&reading.confidence<.92&&w>h*2.6){
        const tight=await readLine(line[0]+line[2]*.01,line[1]+line[3]*.19,line[2]*.98,line[3]*.62);
        if(tight.confidence>reading.confidence&&compact(tight.text).length===compact(reading.text).length&&
            compact(tight.text).replace(/[가-힣]/gu,"_")===compact(reading.text).replace(/[가-힣]/gu,"_"))reading=tight;
      }
      // Narrow type compresses adjacent Hangul strokes. Verify dense lines at a wider pitch.
      const count=reading.text.match(/[가-힣]/gu)?.length||0;
      if(count>=7&&w<count*h*.83){
        const wider=await readLine(x,y,w,h,1.32);
        const original=compact(reading.text),alternative=compact(wider.text);
        if(original===alternative&&wider.text.length>reading.text.length){
          reading.text=wider.text;
        }else if(wider.confidence>reading.confidence+.015&&
            alternative.replace(/[가-힣]/gu,"_")===original.replace(/[가-힣]/gu,"_")){
          reading=wider;
        }
      }
      // A dense two-syllable word can confuse final consonants. Accept a
      // different reading only if both wider pitches agree.
      if(print&&count===2&&w<=h*1.65&&reading.confidence<.86&&/^[가-힣]{2}$/u.test(reading.text)){
        const wide=await readLine(x,y,w,h,1.7);
        if(wide.confidence>=.85&&wide.confidence>reading.confidence&&wide.text!==reading.text&&/^[가-힣]{2}$/u.test(wide.text)){
          const second=await readLine(x,y,w,h,1.9);
          if(second.text===wide.text&&second.confidence>=.8)reading=wide;
        }
      }
      // Tiny Hangul circles can collapse into digits at the detector's
      // original pitch. Give the reader blank space to distinguish them,
      // and require agreement with the actual upright stroke silhouette.
      if(w>=h*.72&&w<=h*1.35&&h>=12&&h<=80&&(reading.confidence<.9||reading.text==="광")){
        const [l,t,a,b]=line,pad=Math.ceil(b*.30);
        let guess=reading;
        if(b<28&&reading.confidence<.65&&/^[oO08.·]{1,3}$/u.test(reading.text)&&
           l>pad&&t>pad&&l+a+pad<width&&t+b+pad<height){
          guess=await readLine(l-pad,t-pad,a+pad*2,b+pad*2);
        }
        if(/^[가-힣]$/u.test(guess.text)){
          const hit=FerryTilt.compactPrint(pixels,width,line,"ko",guess.text);
          if(hit&&(guess.text===hit.text||guess.text==="광"&&hit.text==="쾅"&&hit.confidence>=.94)){
            reading={...guess,text:hit.text,confidence:Math.max(guess.confidence,hit.confidence)};
          }
        }
      }
      reading=repeatedImpact(pixels,width,line,reading)||reading;
      reading.text=restorePauses(restoreSpacing(reading.text,print),print);
      const display=!!print?.decorated&&reading.confidence>=.9&&/^[가-힣]{2,}$/u.test(reading.text);
      const style=/[가-힣!?？！.。…]/u.test(reading.text)?paperStyle(pixels,width,height,x,y,w,h):undefined;
      const onPaper=display||h>=width*.075&&h<=width*.42&&/[!?？！.。…]/u.test(reading.text)&&style?.paperTone==="light";
      // Small, centered stammers can reach the recognizer as a single square.
      // Require a printed comma after the first syllable to confirm the split.
      if(reading.confidence<.65&&w>=h*.72&&w<=h*1.3&&h>width*.08&&h<width*.23&&
        /^[가-힣]$/u.test(reading.text)){
        const upper=await readLine(x,y,w,h/2);
        if(upper.confidence>=.8&&/^[가-힣],$/u.test(upper.text)){
          const lower=await readLine(x,y+h/2,w,h/2,1.35);
          if(lower.confidence>=.92&&/^[가-힣][.…]*$/u.test(lower.text)){
            reading={text:upper.text+" "+lower.text,confidence:(upper.confidence+lower.confidence)/2};
          }
        }
      }
      rows.push({...reading,outlined,onPaper,...style,...(display?{display:true}:{}),box:[x/width,y/height,w/width,h/height]});
    }
    if(groups.length){
      await recoverBands(groups,rows,pixels,width,height,readLine);
      rows.sort((a,b)=>a.box[1]-b.box[1]);
    }
    separateBalloons(rows,pixels,width,height);
    // A weak, isolated reaction can lose punctuation when the detector sees
    // less paper. Check the original framing before rejecting the only line.
    if(map?.trimmed&&allowGlow&&rows.some(r=>/[가-힣]/u.test(r.text))){
      const usable=rows.some(r=>r.confidence>=.85&&/[가-힣]/u.test(r.text)||
        r.confidence>=.6&&/[가-힣].*[가-힣]/u.test(r.text));
      if(!usable)return recognize(image,detail,true,artwork,true,area);
    }
    if(allowGlow){
      for(const [x,y,w,h] of displayBands(pixels,width,height)){
        if(!near([x,y,w,h]))continue;
        const inside=({box:[l,t,a,b]})=>(l+a/2)*width>=x&&(l+a/2)*width<=x+w&&
          (t+b/2)*height>=y&&(t+b/2)*height<=y+h;
        const existing=rows.filter(inside);
        const known=existing.find(row=>row.confidence>=.91&&/[가-힣][?!]$/u.test(row.text)&&row.box[2]>=w/width*.88);
        const one=await readLine(x,y,w,h);
        // Enlarged letters often touch the sides of detector boxes,
        // collapsing a word boundary. Reuse the independent ink reading.
        if(one.confidence>=.97&&/^[가-힣]+(?: [가-힣]+)+$/u.test(one.text)){
          for(const row of existing){
            if(row.text.length<one.text.length&&compact(row.text)===compact(one.text))row.text=one.text;
          }
        }
        if(one.confidence<.94||!/[가-힣][.·…]{0,3}[?!]$/u.test(one.text))continue;
        const two=known?.text===one.text?known:await readLine(x,y,w,h,1.3);
        if(two.confidence<.91||two.text!==one.text)continue;
        if(existing.some(row=>row.confidence>=.9&&/[가-힣]/u.test(row.text)&&
          !compact(one.text).includes(compact(row.text).replace(/[.…!?]+$/u,""))))continue;
        for(const row of existing)rows.splice(rows.indexOf(row),1);
        one.text=displayPause(pixels,width,[x,y,w,h],one.text);
        rows.push({...one,onPaper:true,display:true,box:[x/width,y/height,w/width,h/height]});
      }
      // The standard pass remains usable on devices with limited canvas memory.
      if(!area)rows.push(...await FerryTilt.detect(pixels,width,height,lines,readLine).catch(()=>[]));
      if(artwork)rows.push(...artwork);
      else{
        rows.push(...await FerryEffects.detect(pixels,width,height,readLine,rows).catch(()=>[]));
        for(const kind of ["glow","rose"])rows.push(...colorProposals(pixels,width,height,kind));
      }
    }
    if(glowing.length<2)return rows;
    const clean=new OffscreenCanvas(width,height),cleanCtx=clean.getContext("2d");
    const binary=cleanCtx.createImageData(width,height);
    for(let p=0;p<pixels.length;p+=4){
      const color=Math.min(pixels[p],pixels[p+1],pixels[p+2])>185?0:255;
      binary.data[p]=binary.data[p+1]=binary.data[p+2]=color;
      binary.data[p+3]=255;
    }
    cleanCtx.putImageData(binary,0,0);
    // Keep the first pass usable if the extra detector pass runs out of memory.
    const extra=await recognize(clean,detail,false,undefined,false,area).catch(()=>[]);
    for(const row of extra){
      if(row.confidence<.8||!/[가-힣]{2}/u.test(row.text))continue;
      const [x,y,w,h]=row.box;
      const sameLine=([a,b,c,d])=>Math.abs(y+h/2-b-d/2)<Math.min(h,d)*.38&&
        Math.min(x+w,a+c)-Math.max(x,a)>.65*Math.min(w,c);
      const originals=rows.filter(other=>sameLine(other.box));
      if(!originals.length||originals.some(other=>other.box[2]>w*1.15))continue;
      if(!glowing.some(([l,t,a,b])=>sameLine([l/width,t/height,a/width,b/height])))continue;
      for(const original of originals)rows.splice(rows.indexOf(original),1);
      rows.push({...row,glowing:true});
    }
    return rows.sort((a,b)=>a.box[1]-b.box[1]);
}
self.onmessage=async({data:{image,detail,artwork,area}})=>{
  try{
    const rows=await recognize(image,detail,true,artwork,false,area);
    self.postMessage({rows});
  }catch(error){self.postMessage({error:error.message});}
  finally{image.close();}
};
