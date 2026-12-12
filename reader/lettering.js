/* Draw a transparent repair layer over lettering pixels. The original image is always beneath it. */
const FerryLettering=(()=>{
  const cache=new WeakMap(),painted=new WeakMap();
  const validBox=box=>Array.isArray(box)&&box.length===4&&box.every(v=>Number.isFinite(v)&&v>=0&&v<=1)&&
    box[2]>0&&box[3]>0&&box[0]+box[2]<=1.000001&&box[1]+box[3]<=1.000001;
  function candidate(region,others,width,height,scale=1){
    if(!region||region.incomplete||region.uncertainBox||!Number.isFinite(region.confidence)||
      region.confidence<(region.cropped?.56:.73)||!region.text?.trim()||!(width>0&&height>0))return null;
    if(!validBox(region.box))return null;
    const [x,y,w,h]=region.box;
    const glyph=region.ink?.length?Math.min(85,Math.max(5,h*height/region.ink.length)):h*height;
    const margin=Math.min(30,Math.max(3,glyph*.27))*scale;
    const px=region.paddle?Math.min(margin/width,x*.9,(1-x-w)*.9):margin/width;
    const py=region.paddle?Math.min(margin/height,y*.9,(1-y-h)*.9):margin/height;
    const box=[x-px,y-py,w+2*px,h+2*py];
    if(box[0]<=0||box[1]<=0||box[0]+box[2]>=1||box[1]+box[3]>=1)return null;
    for(const r of others){
      if(r===region||!validBox(r.box))continue;
      const [a,b,c,d]=r.box;
      if(box[0]<a+c&&box[0]+box[2]>a&&box[1]<b+d&&box[1]+box[3]>b)return null;
    }
    return box;
  }

  const sample=(p,i)=>[p[i],p[i+1],p[i+2]];
  const luminance=color=>(77*color[0]+150*color[1]+29*color[2])/256;
  const median=list=>list.sort((a,b)=>a-b)[Math.floor(list.length/2)];
  const deviation=(a,b)=>Math.max(Math.abs(a[0]-b[0]),Math.abs(a[1]-b[1]),Math.abs(a[2]-b[2]));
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
    const close=ring.filter(row=>deviation(row,central)<=18);
    if(close.length/ring.length<.945)return null;
    const mean=luminance(central);
    if(mean>99&&mean<153)return null;
    const gradients=corners.map(c=>Array.from({length:3},(_,i)=>c.length?median(c.map(v=>v[i])):central[i]));
    if(gradients.some(v=>deviation(v,central)>17))return null;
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

  function shadedBackdrop(data,w,h){
    if(w<16||h<12)return null;
    const rows=[];
    let near=0;
    for(let y=0;y<h;y++){
      const at=x=>sample(data,(y*w+x)*4);
      const sides=[[0,1,2],[w-3,w-2,w-1]].map(xs=>[0,1,2].map(c=>median(xs.map(x=>at(x)[c]))));
      const [left,right]=sides;
      if(deviation(left,right)>64)return null;
      if(y&&sides.some((side,i)=>deviation(side,rows[y-1][i])>34))return null;
      rows.push(sides);
      for(let x=0;x<w;x++){
        if(x>=3&&x<w-3&&y>=3&&y<h-3)continue;
        if(data[(y*w+x)*4+3]<247)return null;
        const fx=x/(w-1),color=left.map((value,c)=>value*(1-fx)+right[c]*fx);
        if(deviation(at(x),color)<=19)near++;
      }
    }
    if(near/(6*(w+h-6))<.92)return null;
    const central=[0,1,2].map(c=>median(rows.flatMap(sides=>sides.map(color=>color[c]))));
    return {central,rows,mean:luminance(central)};
  }

  function repair(data,w,h,inkBoxes){
    if(!inkBoxes.length)return null;
    const flat=backdrop(data,w,h);
    const layer=flat&&repairInk(data,w,h,inkBoxes,flat);
    if(layer)return layer;
    const shaded=shadedBackdrop(data,w,h);
    if(shaded)return repairInk(data,w,h,inkBoxes,shaded)||repairInk(data,w,h,inkBoxes,shaded,72);
    // Glowing white type can sit on dark, textured paper. Keep the texture outside the glyphs.
    if(inkBoxes.length<2||w<32||h<24)return null;
    const rows=[];
    let bright=0;
    for(let y=0;y<h;y++){
      const edges=[];
      for(let x=0;x<w;x++){
        const pixel=sample(data,(y*w+x)*4),light=luminance(pixel);
        const side=x<5||x>=w-5;
        if(side||y<4||y>=h-4){
          if(light>100)return null;
          if(side)edges.push(pixel);
        }
        if(light>175)bright++;
      }
      const sideColor=colors=>[0,1,2].map(c=>median(colors.map(pixel=>pixel[c])));
      rows.push([sideColor(edges.slice(0,5)),sideColor(edges.slice(5))]);
    }
    if(bright<w*h*.035||bright>w*h*.32)return null;
    const central=rows[Math.floor(h/2)][0];
    return repairInk(data,w,h,inkBoxes,{central,rows,mean:luminance(central)},115);
  }

  function repairInk(data,w,h,inkBoxes,bg,contrast=55){
    const slots=inkBoxes.map(([x,y,ww,hh])=>[Math.max(0,x-2),Math.max(0,y-3),Math.min(w,x+ww+2),Math.min(h,y+hh+3)]);
    const mask=new Uint8Array(w*h),queue=new Int32Array(w*h),marked=new Uint8Array(w*h),estimated=new Uint8Array(w*h*3);
    const [a,b,c,d]=bg.gradients||[];
    for(let y=0;y<h;y++){
      const fy=y/Math.max(1,h-1);
      const [left,right]=bg.rows?.[y]||[a.map((color,k)=>color*(1-fy)+c[k]*fy),b.map((color,k)=>color*(1-fy)+d[k]*fy)];
      for(let x=0,p=y*w;x<w;x++,p++){
        const fx=x/Math.max(1,w-1),q=p*3,j=p*4;
        for(let k=0;k<3;k++)estimated[q+k]=Math.round(left[k]*(1-fx)+right[k]*fx);
        if(data[j+3]<247)return null;
        const difference=Math.max(Math.abs(data[j]-estimated[q]),Math.abs(data[j+1]-estimated[q+1]),Math.abs(data[j+2]-estimated[q+2]));
        if(bg.rows){
          // A translucent balloon can show artwork through the background. Use the high-contrast
          // letter cores to seed the repair, then include the nearby outlines below.
          const delta=(77*(data[j]-estimated[q])+150*(data[j+1]-estimated[q+1])+29*(data[j+2]-estimated[q+2]))/256;
          if((bg.mean>=140?-delta:delta)>=contrast)mask[p]=1;
        }else if(difference>=23)mask[p]=1;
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
      if(ink/len<.64&&len<5)continue;
      if(ink/len<.12&&len<Math.max(8,w*h*.003)&&bottom-top<h*.13)continue;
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
    // On dark shaded paper a colored glow can extend well past the bright letter core.
    const glow=bg.rows&&bg.mean<90;
    const lineHeight=median(inkBoxes.map(box=>box[3]));
    const halo=glow?Math.max(4,Math.min(14,Math.round(lineHeight*.25))):
      bg.rows?Math.max(2,Math.min(5,Math.round(lineHeight*.12))):w>900?3:2;
    const pad=glow?halo:1;
    for(let y=1;y<h-1;y++)for(let x=1,p=y*w+1;x<w-1;x++,p++){
      if(marked[p]!==2)continue;
      if(marked[p-1]===2&&marked[p+1]===2&&marked[p-w]===2&&marked[p+w]===2)continue;
      for(let yy=-halo;yy<=halo;yy++)for(let xx=-halo;xx<=halo;xx++){
        if(x+xx<1||x+xx>=w-1||y+yy<1||y+yy>=h-1)continue;
        const distance=Math.abs(xx)+Math.abs(yy);
        if(distance>halo+1)continue;
        const at=p+yy*w+xx;
        if(marked[at])continue;
        if(!slots.some(([l,t,r,b])=>x+xx>=l-pad&&x+xx<r+pad&&y+yy>=t-pad&&y+yy<b+pad))continue;
        if(bg.rows){
          const k=at*3,j=at*4;
          const red=data[j]-estimated[k],green=data[j+1]-estimated[k+1],blue=data[j+2]-estimated[k+2];
          if(glow&&distance>5&&Math.min(red,green,blue)<-5)continue;
          if(!glow&&Math.max(Math.abs(red),Math.abs(green),Math.abs(blue))<12)continue;
        }
        marked[at]=1;
      }
    }
    const rgba=new Uint8ClampedArray(w*h*4);
    let flat=!!bg.gradients;
    for(let i=0;i<marked.length;i++){
      const k=i*3,j=i*4;
      if(marked[i]){rgba[j]=estimated[k];rgba[j+1]=estimated[k+1];rgba[j+2]=estimated[k+2];rgba[j+3]=255;}
      const pixels=marked[i]?rgba:data;
      if(flat&&deviation(sample(pixels,j),bg.central)>10)flat=false;
    }
    const color=foreground.length?Array.from({length:3},(_,i)=>median(foreground.map(c=>c[i]))):null;
    const foregroundColor=color&&Math.abs(luminance(color)-bg.mean)>112?"rgb("+color.join(",")+")":bg.mean>150?"#201819":"#fffaf0";
    return {rgba,foreground:foregroundColor,background:bg.central,flat};
  }
  // An outlined white glyph can look like dark text on a grey bubble.
  // Estimate the paper from both sides of each row and choose the stronger core.
  function printedLayer(data,w,h,lines){
    if(w<16||h<12||w*h>600000)return null;
    const rows=[],edges=[],light=[],dark=[];
    let uneven=0;
    for(let y=0;y<h;y++){
      const side=x=>[0,1,2].map(c=>median([0,1,2,3].map(dx=>data[(y*w+x+dx)*4+c])));
      const left=side(0),right=side(w-4);
      edges.push([left,right]);
      if(deviation(left,right)>68)uneven++;
      rows.push(left.map((value,i)=>Math.round((value+right[i])/2)));
    }
    const darkBackdrop=lines.length>=2&&rows.every(rgb=>luminance(rgb)<145);
    if(uneven>h*.16&&!darkBackdrop)return null;
    const central=[0,1,2].map(c=>median(rows.map(row=>row[c])));
    const mask=new Uint8Array(w*h);
    for(const [x,y,width,height] of lines){
      for(let yy=Math.max(0,Math.floor(y));yy<Math.min(h,Math.ceil(y+height));yy++){
        const bg=luminance(rows[yy]);
        for(let xx=Math.max(1,Math.floor(x));xx<Math.min(w-1,Math.ceil(x+width));xx++){
          const pos=yy*w+xx;
          if(mask[pos])continue;
          mask[pos]=1;
          const value=luminance(sample(data,pos*4));
          if(value>bg+48&&value>210)light.push(pos);
          if(value<bg-52&&value<160)dark.push(pos);
        }
      }
    }
    const white=light.length>dark.length*.65;
    if(uneven>h*.16&&!white)return null;
    const ink=white?light:dark;
    if(ink.length<Math.max(14,w*h*.018)||ink.length>w*h*.35)return null;
    const rgba=new Uint8ClampedArray(w*h*4);
    const radius=Math.min(11,Math.max(3,Math.round(median(lines.map(line=>line[3]))*.16)));
    for(const pos of ink){
      const x=pos%w,y=Math.floor(pos/w);
      for(let yy=Math.max(1,y-radius);yy<=Math.min(h-2,y+radius);yy++){
        for(let xx=Math.max(1,x-radius);xx<=Math.min(w-2,x+radius);xx++){
          const i=(yy*w+xx)*4;
          if(rgba[i+3])continue;
          const [left,right]=edges[yy],weight=xx/(w-1);
          for(let c=0;c<3;c++)rgba[i+c]=left[c]*(1-weight)+right[c]*weight;
          rgba[i+3]=255;
        }
      }
    }
    return {rgba,rows,foreground:luminance(central)<133?"#fff":"#171717",background:central,flat:false};
  }
  function sampleRepair(img,region,box){
    const W=img.naturalWidth,H=img.naturalHeight;
    const x=Math.floor(box[0]*W),y=Math.floor(box[1]*H),w=Math.ceil((box[0]+box[2])*W)-x,h=Math.ceil((box[1]+box[3])*H)-y;
    if(w*h>870000||w<12||h<10)return null;
    const canvas=document.createElement("canvas");canvas.width=w;canvas.height=h;
    try{
      const ctx=canvas.getContext("2d",{willReadFrequently:true});ctx.drawImage(img,x,y,w,h,0,0,w,h);
      const lines=(region.ink?.length?region.ink:[region.box]).map(([l,t,a,b])=>[l*W-x,t*H-y,a*W,b*H]);
      const pixels=ctx.getImageData(0,0,w,h).data;
      const shadedText=region.paddle&&lines.length>1&&lines.some(line=>line[3]>line[2]*.45);
      const layer=(shadedText&&printedLayer(pixels,w,h,lines))||repair(pixels,w,h,lines)||
        (region.paddle&&!shadedText&&printedLayer(pixels,w,h,lines));
      return layer&&{box:[x/W,y/H,w/W,h/H],w,h,...layer};
    }finally{canvas.width=canvas.height=1;}
  }
  function balloonSpace(img,layer,region,others){
    const W=img.naturalWidth,H=img.naturalHeight;
    const left=Math.round(layer.box[0]*W),top=Math.round(layer.box[1]*H),right=left+layer.w,bottom=top+layer.h;
    const shortLine=region.paddle&&region.ink?.length===1&&layer.w<layer.h*2;
    const xPad=Math.min(110,Math.floor(layer.w*(shortLine?1:.45))),yPad=Math.min(145,Math.floor(layer.h*1.45));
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
      let outliers=0;
      for(let yy=t;yy<b;yy++)for(let xx=l;xx<r;xx++){
        const i=((yy-y)*w+xx-x)*4;
        const distance=Math.max(Math.abs(data[i]-color[0]),Math.abs(data[i+1]-color[1]),Math.abs(data[i+2]-color[2]));
        if(data[i+3]<247||distance>(shortLine?80:18))return false;
        if(distance>34&&++outliers>(r-l)*(b-t)*.12)return false;
      }
      return true;
    }
    if(!region.paddle&&typeof FerryPanels!=="undefined"){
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

  function panelRegions(items,i){
    const own=items[i]?.regions||[],previous=items[i-1]?.regions;
    if(!previous?.some(r=>r.seam))return own;
    const lower=previous.flatMap((r,index)=>{
      if(!r.seam||items[i].width!==r.seam.width||items[i].height!==r.seam.nextHeight)return [];
      return [{...r,box:r.seam.nextBox,continued:index}];
    });
    return own.concat(lower);
  }

  function inspect(img,region,others){
    if(!img?.complete||!img.naturalWidth||region?.incomplete||!validBox(region?.box))return null;
    if(!cache.has(img))cache.set(img,new WeakMap());const values=cache.get(img);
    const src=img.currentSrc||img.src;
    const saved=values.get(region);
    if(saved&&saved.src===src&&saved.others===others)return saved.result;
    let result=null;
    try{
      const source=region.uncertainBox?confirmBox(img,region):region;
      const nearby=source===region?others:others.filter(row=>row!==region);
      // The detector already pads its boxes. Trim that padding when it hits a sloping border.
      if(source)for(const scale of (source.paddle?[1,.66,.46,.18,-.28]:[1,.66,.46])){
        const box=candidate(source,nearby,img.naturalWidth,img.naturalHeight,scale);
        if(!box)continue;
        const layer=sampleRepair(img,source,box);
        if(!layer)continue;
        const frame=balloonSpace(img,layer,source,nearby);
        if(frame){result={...layer,frame};break;}
      }
    }catch{}
    values.set(region,{src,others,result});return result;
  }

  // A cloud box only guides the search. Pixel evidence supplies the lettering bounds.
  function confirmBox(img,region){
    if(typeof FerryPanels==="undefined")return null;
    const W=img.naturalWidth,H=img.naturalHeight;
    const [x,y,w,h]=region.box,margin=Math.max(12,Math.min(70,w*W*.25,h*H*.40));
    const l=Math.max(0,Math.floor(x*W-margin)),t=Math.max(0,Math.floor(y*H-margin));
    const r=Math.min(W,Math.ceil((x+w)*W+margin)),b=Math.min(H,Math.ceil((y+h)*H+margin));
    const width=r-l,height=b-t;
    if(width*height>480000)return null;
    const canvas=document.createElement("canvas");canvas.width=width;canvas.height=height;
    try{
      const ctx=canvas.getContext("2d",{willReadFrequently:true});ctx.drawImage(img,l,t,width,height,0,0,width,height);
      const data=ctx.getImageData(0,0,width,height).data;
      const spots=[...FerryPanels.spots(data,width,height,false,true),...FerryPanels.spots(data,width,height,true,true)];
      if(spots.length!==1)return null;
      const [{rect,lines}]=spots,[a,y1,c,d]=rect;
      if(a<2||y1<2||a+c>width-2||y1+d>height-2)return null;
      const normalized=([left,top,ww,hh])=>[(left+l)/W,(top+t)/H,ww/W,hh/H];
      const box=normalized(rect);
      if(FerryDialogue.coverage(box,region.box)<.7||box[2]*box[3]<w*h*.36)return null;
      return {...region,uncertainBox:false,box,ink:lines.map(normalized)};
    }finally{canvas.width=canvas.height=1;}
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

  // Verify a continuous white margin around the lines, allowing the corners to follow an oval.
  function seamFrame(data,width,height,lines){
    const left=Math.min(...lines.map(r=>r[0]))-3,top=Math.min(...lines.map(r=>r[1]))-3;
    const w=Math.max(...lines.map(r=>r[0]+r[2]))+3-left,h=Math.max(...lines.map(r=>r[1]+r[3]))+3-top;
    if(left<1||top<1||left+w>=width||top+h>=height||w*h>600000)return null;
    const inset=[];
    for(let y=0;y<h;y++){
      const light=x=>{
        const i=((top+y)*width+left+x)*4;
        return data[i+3]>=247&&Math.min(data[i],data[i+1],data[i+2])>=209;
      };
      let pad=0;
      while(pad<w*.15&&(!light(pad)||!light(w-pad-1)||!light(pad+1)||!light(w-pad-2)))pad++;
      if(pad>=w*.15)return null;
      const intervals=lines.filter(([,b,,d])=>top+y>=b-2&&top+y<b+d+2);
      for(let x=pad;x<w-pad;x++){
        if(!light(x)&&!intervals.some(([a,,c])=>left+x>=a-2&&left+x<a+c+2))return null;
      }
      inset.push(pad);
    }
    return {left,top,w,h,inset};
  }
  function printedSeam(ctx,width,height,row){
    const [x,y,a,b]=row.box;
    const left=Math.floor(x*width)-4,top=Math.floor(y*height)-4;
    const w=Math.ceil((x+a)*width)+4-left,h=Math.ceil((y+b)*height)+4-top;
    if(left<1||top<1||left+w>=width||top+h>=height||w*h>600000)return null;
    const lines=row.ink.map(([l,t,r,d])=>[l*width-left,t*height-top,r*width,d*height]);
    const layer=printedLayer(ctx.getImageData(left,top,w,h).data,w,h,lines);
    if(!layer)return null;
    const {rows,background,foreground}=layer;
    if(rows.some(rgb=>deviation(rgb,background)>90))return null;
    return {left,top,w,h,inset:Array(h).fill(0),paper:rows,foreground};
  }
  function seamCanvas(img,region){
    const {height,upper,width,nextHeight}=region.seam;
    if(!img?.complete||img.naturalWidth!==width||!validBox(region.box)||!Number.isInteger(height)||
      !Number.isInteger(upper)||upper<=0||upper>=height||height>880||width>1800)return null;
    const lower=region.continued!==undefined;
    const rows=lower?height-upper:upper;
    if(lower&&img.naturalHeight!==nextHeight||Math.abs(region.box[3]*img.naturalHeight-rows)>1)return null;
    const c=document.createElement("canvas");c.width=Math.round(width*region.box[2]);c.height=rows;
    const ctx=c.getContext("2d");
    ctx.textAlign="center";ctx.textBaseline="middle";
    if(/[\u0590-\u08ff]/u.test(region.translated))ctx.direction="rtl";
    for(let size=Math.min(100,Math.floor(width*.056),height);size>=5;size--){
      ctx.font="650 "+size+"px system-ui, sans-serif";
      const lines=wrap(ctx,region.translated,c.width-5-2*Math.max(...region.seam.inset)),step=size*1.12;
      if(!lines.length||lines.length*step>height-4)continue;
      for(let y=0;y<rows;y++){
        const index=y+(lower?upper:0),pad=region.seam.inset[index];
        const color=region.seam.paper?.[index];
        ctx.fillStyle=color?"rgb("+color.join(",")+")":"#fff";
        ctx.fillRect(pad,y,c.width-2*pad,1);
      }
      ctx.fillStyle=region.seam.foreground||"#171717";
      const center=height/2-(lower?upper:0);
      lines.forEach((line,i)=>ctx.fillText(line,c.width/2,center+(i-(lines.length-1)/2)*step));
      return c;
    }
    return null;
  }

  function patch(img,region,others){
    const text=region.translated?.trim();
    if(!text||FerryDialogue.equivalent(text,region.text))return null;
    if(region.seam){
      const canvas=seamCanvas(img,region),data=canvas?.toDataURL("image/png").slice(22);
      return data&&data.length<=148000?{box:region.box,data,width:img.naturalWidth,height:img.naturalHeight}:null;
    }
    const layer=inspect(img,region,others);if(!layer)return null;
    const [x,y,w,h]=layer.frame,W=img.naturalWidth,H=img.naturalHeight;
    const c=document.createElement("canvas");c.width=Math.round(w*W);c.height=Math.round(h*H);
    try{
      const ctx=c.getContext("2d"),image=ctx.createImageData(layer.w,layer.h);
      ctx.textAlign="center";ctx.textBaseline="middle";ctx.fillStyle=layer.foreground;
      if(/[\u0590-\u08ff]/u.test(text))ctx.direction="rtl";
      const max=Math.min(100,Math.floor(c.height*.80),Math.max(12,Math.round(W*.056)));
      const min=Math.max(5,Math.ceil(W*.013));
      for(let size=max;size>=min;size--){
        ctx.font="650 "+size+"px system-ui, sans-serif";
        const lines=wrap(ctx,text,c.width-5),lineHeight=size*1.12;
        if(!lines.length||lines.length*lineHeight>c.height-4)continue;
        image.data.set(layer.rgba);
        ctx.putImageData(image,Math.round((layer.box[0]-x)*W),Math.round((layer.box[1]-y)*H));
        lines.forEach((line,i)=>ctx.fillText(line,c.width/2,c.height/2+(i-(lines.length-1)/2)*lineHeight));
        const data=c.toDataURL("image/png").slice(22);
        return data.length&&data.length<=148000?{box:layer.frame,data,width:W,height:H}:null;
      }
    }catch{}finally{c.width=c.height=1;}
    return null;
  }

  function overlay(img,region,others){
    if(region.seam)return null;
    const layer=inspect(img,region,others);
    if(!layer?.flat)return null;
    const background="#"+layer.background.map(value=>value.toString(16).padStart(2,"0")).join("");
    return {box:layer.box,background,foreground:luminance(layer.background)>=143?"#171717":"#fff"};
  }
  const position=([x,y,w,h])=>({left:x*100+"%",top:y*100+"%",width:w*100+"%",height:h*100+"%"});
  function fitText(el,box,color){
    Object.assign(el.style,position(box),{color,visibility:"hidden"});
    el.hidden=false;
    const W=el.clientWidth,H=el.clientHeight;
    let fits=false;
    for(let px=Math.min(32,Math.floor(H/1.12),Math.floor(W));px>=5;px--){
      el.style.fontSize=px+"px";
      if(el.scrollHeight<=H&&el.scrollWidth<=W){fits=true;break;}
    }
    el.hidden=!fits;el.style.visibility="";
    return fits;
  }
  function fit(el,regions){
    const region=regions[Number(el.dataset.line)],art=el.parentElement,img=art.querySelector("img");
    const mask=art.querySelector('canvas[data-ink-line="'+el.dataset.line+'"]');
    if(!mask)return;
    el.hidden=true;mask.hidden=true;
    if(!img?.complete||!img.naturalWidth||!region?.translated?.trim())return;
    const text=region.translated.trim();
    if(FerryDialogue.equivalent(text,region.text))return;
    if(region.seam){
      const saved=painted.get(mask);
      if(saved?.text!==text||saved?.src!==img.src){
        const canvas=seamCanvas(img,region);
        if(!canvas)return;
        mask.width=canvas.width;mask.height=canvas.height;
        mask.getContext("2d").drawImage(canvas,0,0);
        painted.set(mask,{text,src:img.src});
      }
      Object.assign(mask.style,position(region.box));mask.hidden=false;
      Object.assign(el.style,position(region.box),{color:"transparent"});el.hidden=false;
      return;
    }
    const layer=inspect(img,region,regions);
    let fits=!!layer&&fitText(el,layer.frame,layer.foreground);
    if(fits&&painted.get(mask)!==layer){
      try{
        mask.width=layer.w;mask.height=layer.h;
        const ctx=mask.getContext("2d"),image=ctx.createImageData(layer.w,layer.h);
        image.data.set(layer.rgba);ctx.putImageData(image,0,0);painted.set(mask,layer);
      }catch{fits=false;}
    }
    if(fits){Object.assign(mask.style,position(layer.box));mask.hidden=false;}
    else el.hidden=true;
  }
  return {candidate,flatColor:fillColor,repair,inspect,fit,patch,overlay,panelRegions,seamFrame,printedSeam};
})();
