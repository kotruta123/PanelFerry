/* PP-OCRv5 mobile text detection and Korean CTC recognition, entirely on the device. */
importScripts("vendor/ort.wasm.min.js");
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
const ready=open();
async function run(model,tensor){
  const output=await model.run({[model.inputNames[0]]:tensor});
  return output[model.outputNames[0]];
}
function tensor(ctx,width,height,detect){
  const pixels=ctx.getImageData(0,0,width,height).data;
  const count=width*height,values=new Float32Array(count*3);
  const mean=detect?[.485,.456,.406]:[.5,.5,.5],std=detect?[.229,.224,.225]:[.5,.5,.5];
  for(let c=0;c<3;c++){
    const offset=c*count,bias=mean[c],factor=1/std[c];
    for(let i=0;i<count;i++)values[offset+i]=(pixels[i*4+2-c]/255-bias)*factor;
  }
  return new ort.Tensor("float32",values,[1,3,height,width]);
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
self.onmessage=async({data:{image,detail}})=>{
  try{
    const {detector,reader,alphabet}=await ready;
    const {width,height}=image;
    const scale=Math.min(1.6,(detail?1728:1472)/Math.max(width,height));
    const size=n=>Math.max(32,Math.round(n*scale/32)*32);
    const canvas=new OffscreenCanvas(size(width),size(height));
    const ctx=canvas.getContext("2d",{willReadFrequently:true});
    ctx.drawImage(image,0,0,canvas.width,canvas.height);
    const map=await run(detector,tensor(ctx,canvas.width,canvas.height,true));
    const lines=boxes(map,width,height),rows=[];
    canvas.height=48;
    async function readLine(x,y,w,h,stretch=1){
      const resized=Math.min(960,Math.max(16,Math.round(w*48*stretch/h)));
      canvas.width=Math.ceil(resized/8)*8;
      ctx.fillStyle="#808080";ctx.fillRect(0,0,canvas.width,48);
      ctx.drawImage(image,x,y,w,h,0,0,resized,48);
      return decode(await run(reader,tensor(ctx,canvas.width,48,false)),alphabet);
    }
    for(const [x,y,w,h] of lines){
      let reading=await readLine(x,y,w,h);
      // Narrow type compresses adjacent Hangul strokes. Verify dense lines at a wider pitch.
      const count=reading.text.match(/[가-힣]/gu)?.length||0;
      if(count>=7&&w<count*h*.83){
        const wider=await readLine(x,y,w,h,1.32);
        const compact=text=>text.replace(/\s/gu,"");
        const original=compact(reading.text),alternative=compact(wider.text);
        if(original===alternative&&wider.text.length>reading.text.length){
          reading.text=wider.text;
        }else if(wider.confidence>reading.confidence+.015&&
            alternative.replace(/[가-힣]/gu,"_")===original.replace(/[가-힣]/gu,"_")){
          reading=wider;
        }
      }
      rows.push({...reading,box:[x/width,y/height,w/width,h/height]});
    }
    self.postMessage({rows});
  }catch(error){self.postMessage({error:error.message});}
  finally{image.close();}
};
