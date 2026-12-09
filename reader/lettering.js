/* Draw a transparent repair layer over lettering pixels. The original image is always beneath it. */
const FerryLettering=(()=>{
  const cache=new WeakMap(),painted=new WeakMap();
  function candidate(region,others,width,height,scale=1){
    if(!region||region.incomplete||region.uncertainBox||!Number.isFinite(region.confidence)||
      region.confidence<(region.cropped?.56:.73)||!region.text?.trim()||!(width>0&&height>0))return null;
    const b=region.box;if(!Array.isArray(b)||b.length!==4||!b.every(Number.isFinite))return null;
    const [x,y,w,h]=b;if(w<=0||h<=0)return null;
    const glyph=region.ink?.length?Math.min(85,Math.max(5,h*height/region.ink.length)):h*height;
    const margin=Math.min(30,Math.max(3,glyph*.27))*scale;
    const px=margin/width,py=margin/height;
    const box=[x-px,y-py,w+2*px,h+2*py];
    if(box[0]<=0||box[1]<=0||box[0]+box[2]>=1||box[1]+box[3]>=1)return null;
    for(const r of others){
      if(r===region||!r.box||Math.abs(r.box[2])<=0)continue;
      const [a,b,c,d]=r.box;
      if(box[0]<a+c&&box[0]+box[2]>a&&box[1]<b+d&&box[1]+box[3]>b)return null;
    }
    return box;
  }

  const sample=(p,i)=>[p[i],p[i+1],p[i+2]];
  const luminance=color=>(77*color[0]+150*color[1]+29*color[2])/256;
  const median=list=>list.sort((a,b)=>a-b)[Math.floor(list.length/2)];
  function backdrop(data,w,h){
    if(w<10||h<8)return null;
    const ring=[],corners=[[],[],[],[]];
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){
      if(x>2&&x<w-3&&y>2&&y<h-3)continue;
      const i=(y*w+x)*4;if(data[i+3]<247)return null;
      const color=sample(data,i);ring.push(color);
      const top=y<h*.25,low=y>h*.75,left=x<w*.25,right=x>w*.75;
      if(top||low){if(left)corners[low?2:0].push(color);else if(right)corners[low?3:1].push(color);}
    }
    const central=Array.from({length:3},(_,i)=>median(ring.map(c=>c[i])));
    const delta=(a,b)=>Math.max(Math.abs(a[0]-b[0]),Math.abs(a[1]-b[1]),Math.abs(a[2]-b[2]));
    const close=ring.filter(row=>delta(row,central)<=18);
    if(close.length/ring.length<.945)return null;
    const mean=luminance(central);
    if(mean>99&&mean<153)return null;
    const gradients=corners.map(c=>Array.from({length:3},(_,i)=>c.length?median(c.map(v=>v[i])):central[i]));
    if(gradients.some(v=>delta(v,central)>17))return null;
    return {central,gradients,mean};
  }
  function fillColor(data,w,h){
    const bg=backdrop(data,w,h);if(!bg)return null;
    let clear=0,contrast=0;
    for(let i=0;i<data.length;i+=4){
      if(data[i+3]<247)return null;
      const delta=Math.max(...bg.central.map((col,c)=>Math.abs(col-data[i+c])));
      if(delta<18)clear++;
      if(delta>=50)contrast++;
    }
    const pixels=w*h;
    if(clear/pixels<.58||contrast/pixels<.005||contrast/pixels>.35)return null;
    return {background:"rgb("+bg.central.join(",")+")",foreground:bg.mean>150?"#211717":"#fffaf0"};
  }

  function repair(data,w,h,inkBoxes){
    const bg=backdrop(data,w,h);if(!bg||!inkBoxes.length)return null;
    const slots=inkBoxes.map(([x,y,ww,hh])=>[Math.max(0,x-2),Math.max(0,y-3),Math.min(w,x+ww+2),Math.min(h,y+hh+3)]);
    const mask=new Uint8Array(w*h),queue=new Int32Array(w*h),marked=new Uint8Array(w*h),estimated=new Uint8Array(w*h*3);
    const [a,b,c,d]=bg.gradients;
    for(let y=0;y<h;y++){
      const fy=y/Math.max(1,h-1);
      for(let x=0,p=y*w;x<w;x++,p++){
        const fx=x/Math.max(1,w-1),q=p*3,j=p*4;
        for(let k=0;k<3;k++)estimated[q+k]=Math.round((a[k]*(1-fx)+b[k]*fx)*(1-fy)+(c[k]*(1-fx)+d[k]*fx)*fy);
        if(data[j+3]<247)return null;
        const deviation=Math.max(Math.abs(data[j]-estimated[q]),Math.abs(data[j+1]-estimated[q+1]),Math.abs(data[j+2]-estimated[q+2]));
        if(deviation>=23)mask[p]=1;
      }
    }
    let repaint=0;const foreground=[];
    for(let p=0;p<mask.length;p++){
      if(!mask[p])continue;
      let read=0,len=1,left=w,right=-1,top=h,bottom=-1,ink=0;
      queue[0]=p;mask[p]=0;
      while(read<len){
        const at=queue[read++],y=Math.floor(at/w),x=at-y*w;
        left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);
        if(slots.some(([l,t,r,b])=>x>=l&&y>=t&&x<r&&y<b))ink++;
        for(let yy=Math.max(0,y-1);yy<=Math.min(h-1,y+1);yy++)for(let xx=Math.max(0,x-1);xx<=Math.min(w-1,x+1);xx++){
          const next=yy*w+xx;if(mask[next]){mask[next]=0;queue[len++]=next;}
        }
      }
      if(!ink){
        if(len>=10&&bottom-top>=5||len>=Math.max(18,w*h*.015))return null;
        continue;
      }
      // An outline or illustration reaching the repair boundary must stay intact.
      if(left<1||right>=w-1||top<1||bottom>=h-1||ink/len<.64||len>w*h*.20)return null;
      for(let i=0;i<len;i++){
        const at=queue[i],j=at*4,color=sample(data,j);
        if(foreground.length<1024&&Math.abs(luminance(color)-bg.mean)>100)foreground.push(color);
        if(!marked[at]){marked[at]=2;repaint++;}
      }
    }
    if(repaint<Math.max(8,w*h*.0027)||repaint>w*h*.38)return null;
    // Include antialiasing and JPEG fringes immediately around the confirmed glyphs.
    const halo=w>900?3:2;
    for(let y=halo;y<h-halo;y++)for(let x=halo,p=y*w+halo;x<w-halo;x++,p++){
      if(marked[p]!==2)continue;
      for(let yy=-halo;yy<=halo;yy++)for(let xx=-halo;xx<=halo;xx++){
        if(Math.abs(xx)+Math.abs(yy)>halo+1)continue;
        const at=p+yy*w+xx;
        if(!marked[at]&&slots.some(([l,t,r,b])=>x+xx>=l-1&&x+xx<r+1&&y+yy>=t-1&&y+yy<b+1))marked[at]=1;
      }
    }
    const rgba=new Uint8ClampedArray(w*h*4);
    for(let i=0;i<marked.length;i++){
      if(!marked[i])continue;
      const k=i*3,j=i*4;rgba[j]=estimated[k];rgba[j+1]=estimated[k+1];rgba[j+2]=estimated[k+2];rgba[j+3]=255;
    }
    const color=foreground.length?Array.from({length:3},(_,i)=>median(foreground.map(c=>c[i]))):null;
    const foregroundColor=color&&Math.abs(luminance(color)-bg.mean)>112?"rgb("+color.join(",")+")":bg.mean>150?"#201819":"#fffaf0";
    return {rgba,foreground:foregroundColor,background:bg.central};
  }
  function sampleRepair(img,region,box){
    const W=img.naturalWidth,H=img.naturalHeight;
    const x=Math.floor(box[0]*W),y=Math.floor(box[1]*H),w=Math.ceil((box[0]+box[2])*W)-x,h=Math.ceil((box[1]+box[3])*H)-y;
    if(w*h>870000||w<12||h<10)return null;
    const canvas=document.createElement("canvas");canvas.width=w;canvas.height=h;
    const ctx=canvas.getContext("2d",{willReadFrequently:true});ctx.drawImage(img,x,y,w,h,0,0,w,h);
    const lines=(region.ink?.length?region.ink:[region.box]).map(([l,t,a,b])=>[l*W-x,t*H-y,a*W,b*H]);
    const layer=repair(ctx.getImageData(0,0,w,h).data,w,h,lines);canvas.width=canvas.height=1;
    if(!layer)return null;
    return {box:[x/W,y/H,w/W,h/H],w,h,rgba:layer.rgba,
      foreground:layer.foreground,background:layer.background};
  }
  function balloonSpace(img,layer,region,others){
    const W=img.naturalWidth,H=img.naturalHeight;
    const left=Math.round(layer.box[0]*W),top=Math.round(layer.box[1]*H),right=left+layer.w,bottom=top+layer.h;
    const xPad=Math.min(110,Math.floor(layer.w*.45)),yPad=Math.min(145,Math.floor(layer.h*1.45));
    const x=Math.max(0,left-xPad),y=Math.max(0,top-yPad);
    const w=Math.min(W,right+xPad)-x,h=Math.min(H,bottom+yPad)-y;
    if(w*h>900000)return null;
    const c=document.createElement("canvas");c.width=w;c.height=h;
    const ctx=c.getContext("2d",{willReadFrequently:true});ctx.drawImage(img,x,y,w,h,0,0,w,h);
    const color=layer.background,data=ctx.getImageData(0,0,w,h).data;
    c.width=c.height=1;
    const nearby=others.filter(r=>r!==region&&Array.isArray(r.box)&&r.box.length===4&&r.box.every(Number.isFinite))
      .map(r=>{const [a,b,ww,hh]=r.box;return [a*W,b*H,(a+ww)*W,(b+hh)*H];});
    function clear(l,t,r,b){
      if(l<x||r>x+w||t<y||b>y+h||nearby.some(([a,d,ar,db])=>l<ar&&r>a&&t<db&&b>d))return false;
      for(let yy=t;yy<b;yy++)for(let xx=l;xx<r;xx++){
        const i=((yy-y)*w+xx-x)*4;
        if(data[i+3]<247||Math.max(Math.abs(data[i]-color[0]),Math.abs(data[i+1]-color[1]),Math.abs(data[i+2]-color[2]))>18)return false;
      }
      return true;
    }
    if(typeof FerryPanels!=="undefined"){
      const ink=region.ink?.length?region.ink:[region.box];
      const lines=ink.map(([a,b,ww,hh])=>[a*W-x,b*H-y,ww*W,hh*H]);
      const lineHeight=Math.max(...lines.map(line=>line[3]));
      const spots=FerryPanels.spots(data,w,h,luminance(color)<120,true);
      for(const spot of spots){
        for(const [a,b,ww,hh] of FerryPanels.missingLines(spot.lines,lines)){
          const l=x+a,t=y+b,r=l+ww,d=t+hh;
          const overlapLeft=Math.max(l,left),overlapRight=Math.min(r,right);
          if(overlapRight-overlapLeft<Math.min(ww,layer.w)*.34||hh<lineHeight*.35)continue;
          const gap=Math.max(top-d,t-bottom);
          if(gap>Math.min(96,Math.max(lineHeight,hh)))continue;
          // A dark separator across the shared columns identifies a different balloon.
          const gapTop=d<=top?d:bottom,gapBottom=d<=top?top:t;
          let separated=0;
          for(let xx=overlapLeft;xx<overlapRight;xx++){
            for(let yy=gapTop;yy<gapBottom;yy++){
              const i=((yy-y)*w+xx-x)*4;
              if(Math.abs(luminance(sample(data,i))-luminance(color))>80){separated++;break;}
            }
          }
          if(separated<(overlapRight-overlapLeft)*.65)return null;
        }
      }
    }
    let l=left,r=right,t=top,b=bottom;
    // Keep the original dialogue centered while measuring clear space on both sides.
    while(clear(l-3,t,l,b)&&clear(r,t,r+3,b)){l-=2;r+=2;}
    while(clear(l,t-3,r,t)&&clear(l,b,r,b+3)){t-=2;b+=2;}
    return [l/W,t/H,(r-l)/W,(b-t)/H];
  }

  function inspect(img,region,others){
    if(!img?.complete||!img.naturalWidth)return null;
    if(!cache.has(img))cache.set(img,new WeakMap());const values=cache.get(img);
    const src=img.currentSrc||img.src;
    const saved=values.get(region);
    if(saved&&saved.src===src&&saved.others===others)return saved.result;
    let result=null;
    for(const scale of [1,.66,.46]){
      const box=candidate(region,others,img.naturalWidth,img.naturalHeight,scale);
      if(!box)continue;
      try{result=sampleRepair(img,region,box);}catch{break;}
      if(result)break;
    }
    if(result){
      try{
        result.frame=balloonSpace(img,result,region,others);
        if(!result.frame)result=null;
      }catch{result=null;}
    }
    values.set(region,{src,others,result});return result;
  }

  function wrap(ctx,text,width){
    const tokens=String(text).trim().match(/[^\s\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]+|[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]|\s+/gu)||[];
    const lines=[];let line="";
    for(const token of tokens){
      if(ctx.measureText(line+token).width<=width)line+=token;
      else if(token.trim()&&ctx.measureText(token.trim()).width<=width){
        if(line.trim())lines.push(line.trim());line=token.trim();
      }else if(token.trim())return [];
    }
    if(line.trim())lines.push(line.trim());
    return lines;
  }

  function patch(img,region,others){
    const text=region.translated?.trim();
    if(!text||FerryDialogue.equivalent(text,region.text))return null;
    const layer=inspect(img,region,others);if(!layer)return null;
    const [x,y,w,h]=layer.frame,W=img.naturalWidth,H=img.naturalHeight;
    const c=document.createElement("canvas");c.width=Math.round(w*W);c.height=Math.round(h*H);
    const ctx=c.getContext("2d"),image=ctx.createImageData(layer.w,layer.h);
    ctx.textAlign="center";ctx.textBaseline="middle";ctx.fillStyle=layer.foreground;
    if(/[\u0590-\u08ff]/u.test(text))ctx.direction="rtl";
    const max=Math.min(100,Math.floor(c.height*.80),Math.max(12,Math.round(W*.056)));
    const min=Math.max(W>2400?22:11,Math.ceil(W*.023));
    for(let size=max;size>=min;size--){
      ctx.font="650 "+size+"px system-ui, sans-serif";
      const lines=wrap(ctx,text,c.width-5),lineHeight=size*1.12;
      if(!lines.length||lines.length*lineHeight>c.height-4)continue;
      image.data.set(layer.rgba);
      ctx.putImageData(image,Math.round((layer.box[0]-x)*W),Math.round((layer.box[1]-y)*H));
      lines.forEach((line,i)=>ctx.fillText(line,c.width/2,c.height/2+(i-(lines.length-1)/2)*lineHeight));
      const data=c.toDataURL("image/png").slice(22);
      c.width=c.height=1;
      return data.length<=148000?{box:layer.frame,data,width:W,height:H}:null;
    }
    c.width=c.height=1;
    return null;
  }

  function showAnchor(el,region){
    const [x,y,w,h]=region.box;
    Object.assign(el.style,{left:(x+w)*100+"%",top:y*100+"%",width:"",height:"",fontSize:"",color:""});
    el.classList.add("balloon-anchor");el.textContent="↗";
    el.setAttribute("aria-label","Read translation: "+region.translated);el.hidden=false;
  }
  function fit(el,regions){
    const region=regions[Number(el.dataset.line)],art=el.parentElement,img=art.querySelector("img");
    const mask=art.querySelector('canvas[data-ink-line="'+el.dataset.line+'"]');
    if(!mask)return;
    el.hidden=true;mask.hidden=true;
    if(!img?.complete||!img.naturalWidth||!region?.translated?.trim())return;
    const text=region.translated.trim();
    if(FerryDialogue.equivalent(text,region.text))return;
    if(!region.box||!region.box.every(Number.isFinite))return;
    const layer=inspect(img,region,regions);
    if(!layer){showAnchor(el,region);return;}
    const position=([x,y,w,h])=>({left:x*100+"%",top:y*100+"%",width:w*100+"%",height:h*100+"%"});
    el.classList.remove("balloon-anchor");el.textContent=text;el.setAttribute("aria-label",text);
    Object.assign(el.style,position(layer.frame),{color:layer.foreground,visibility:"hidden"});
    el.hidden=false;const W=el.clientWidth,H=el.clientHeight;
    let fits=false;
    if(W>=24&&H>=13)for(let px=Math.min(32,Math.floor(H/1.18));px>=10;px--){
      el.style.fontSize=px+"px";if(el.scrollHeight<=H+1&&el.scrollWidth<=W+1){fits=true;break;}
    }
    if(fits&&painted.get(mask)!==layer){
      try{
        mask.width=layer.w;mask.height=layer.h;
        const ctx=mask.getContext("2d"),image=ctx.createImageData(layer.w,layer.h);
        image.data.set(layer.rgba);ctx.putImageData(image,0,0);painted.set(mask,layer);
      }catch{fits=false;}
    }
    el.style.visibility="";
    if(!fits){showAnchor(el,region);return;}
    Object.assign(mask.style,position(layer.box));mask.hidden=false;
  }
  return {candidate,flatColor:fillColor,repair,inspect,fit,patch};
})();
