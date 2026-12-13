// Read slanted display type by fitting a baseline through luminous stroke
// edges. Keep coordinates in the original page for the replacement mask.
const FerryTilt=(()=>{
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
    if(!lines.some(([, ,w,h])=>h>width*.18&&w>width*.2))return [];
    const result=[];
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
  return {detect,layer,paint};
})();
