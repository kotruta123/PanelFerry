/* Draw a transparent repair layer over lettering pixels. The original image is always beneath it. */
const FerryLettering=(()=>{
  const cache=new WeakMap(),painted=new WeakMap(),geometry=new WeakMap();
  const validBox=box=>Array.isArray(box)&&box.length===4&&box.every(v=>Number.isFinite(v)&&v>=0&&v<=1)&&
    box[2]>0&&box[3]>0&&box[0]+box[2]<=1.000001&&box[1]+box[3]<=1.000001;
  // White outlined sounds may share an empty corner with the detector box
  // of a balloon. Protect the full erasure halo and the inset replacement.
  function clearCorner(sound,box,width,height){
    if(!sound.graphic?.corners||sound.seam||sound.graphic.width!==width)return false;
    const [x,y,w,h]=sound.box,[l,t,a,b]=box;
    const left=l+a-x,right=x+w-l,top=t+b-y,bottom=y+h-t;
    const dx=Math.min(left,right),dy=Math.min(top,bottom);
    if(dx>w*.06&&dy>h*.06)return false;
    const corner=(left<right?0:1)+(top<bottom?0:2);
    return dx*width+dy*height+Math.max(10,width*.024)<sound.graphic.corners[corner];
  }
  function candidate(region,others,width,height,scale=1,extraWidth=0){
    if(!region||region.incomplete||region.uncertainBox||!Number.isFinite(region.confidence)||
      region.confidence<(region.cropped?.56:.73)||!region.text?.trim()||!(width>0&&height>0))return null;
    if(!validBox(region.box))return null;
    const [x,y,w,h]=region.box;
    const glyph=region.ink?.length?Math.min(85,Math.max(5,h*height/region.ink.length)):h*height;
    const margin=(region.effect==="red"?Math.max(30,width*.05):Math.min(30,Math.max(3,glyph*.27)))*scale;
    const compact=region.display&&region.paddle&&!region.effect&&w<.38&&region.ink?.length===1;
    const px=region.paddle||extraWidth?Math.min((compact&&!extraWidth?Math.min(margin,8):margin+extraWidth)/width,x*.9,(1-x-w)*.9):margin/width;
    // Display type can begin just below a hard panel edge. Its detector
    // measures the full ink band, so keep vertical padding inside the gutter.
    const vertical=region.display?Math.min(margin,Math.max(4,h*height*.08)):margin;
    const py=region.paddle?Math.min(vertical/height,y*.99,(1-y-h)*.99):vertical/height;
    let box=[x-px,y-py,w+2*px,h+2*py];
    if(region.effect==="illustrated"){
      // Extend the free end of the effect even if the other end is clipped.
      const gradient=region.graphic?.kind==="dye"&&h*height>width*.55;
      const left=Math.min((gradient?.11:0)*scale+margin/width,x*.9),top=Math.min(margin/height,y*.99);
      box=[x-left,y-top,w+left+Math.min(margin/width,(1-x-w)*.9),h+top+Math.min(margin/height,(1-y-h)*.99)];
    }
    const edgeCaption=region.paddle&&!region.effect&&!region.outlined&&!region.glowing&&region.confidence>=.85&&w>.65;
    if(box[0]<0||box[1]<0||box[0]+box[2]>1||box[1]+box[3]>1||
       !edgeCaption&&(box[0]===0||box[0]+box[2]===1))return null;
    if(!region.paddle&&(box[1]===0||box[1]+box[3]===1))return null;
    for(const r of others){
      if(r===region||!validBox(r.box))continue;
      const [a,b,c,d]=r.box;
      if(box[0]>=a+c||box[0]+box[2]<=a||box[1]>=b+d||box[1]+box[3]<=b)continue;
      if(region.graphic?.print&&r.graphic?.print&&FerryTilt.separate(region,r,width,height))continue;
      if(region.paddle&&!region.effect&&clearCorner(r,box,width,height))continue;
      if(r.paddle&&!r.effect&&clearCorner(region,r.box,width,height))continue;
      // The seam canvas includes transparent padding on both sides of the cut.
      // Permit a tight repair to touch that padding, never the sound's strokes.
      if(region.paddle&&!region.effect&&r.effect==="illustrated"&&r.seam?.strokes?.length){
        const stride=Math.round(c*width),runs=r.seam.strokes;
        const first=Math.floor(runs[0]/stride),last=Math.ceil(runs.at(-1)/stride);
        if(r.continued===undefined&&(box[1]+box[3]-b)*height<=first||
          r.continued!==undefined&&box[1]*height>=last-r.seam.upper+1)continue;
      }
      // Repeated sloped sounds share empty corners. Each mask is rebuilt
      // from its own stroke seeds, and the lettering is centered inside it.
      if(region.graphic?.kind==="chalk"&&r.graphic?.kind==="chalk"&&region.text===r.text&&
        FerryDialogue.coverage(box,r.box)<.08)continue;
      // Staggered lines in touching balloons can share a corner of their
      // bounding boxes. Require actual clearance between all ink strokes.
      if(region.lang!=="es"||!region.cropped||!region.ink?.length||!r.ink?.length)return null;
      if(region.ink.some(([l,t,w,h])=>r.ink.some(([x,y,a,b])=>
        l-px<x+a&&l+w+px>x&&t-py<y+b&&t+h+py>y)))return null;
    }
    return box;
  }

  const sample=(p,i)=>[p[i],p[i+1],p[i+2]];
  const chroma=(r,g,b)=>Math.max(r,g,b)-Math.min(r,g,b);
  const hexColor=rgb=>"#"+rgb.map(v=>v.toString(16).padStart(2,"0")).join("");
  const luminance=color=>(77*color[0]+150*color[1]+29*color[2])/256;
  const median=list=>list.sort((a,b)=>a-b)[Math.floor(list.length/2)];
  const deviation=(a,b)=>Math.max(Math.abs(a[0]-b[0]),Math.abs(a[1]-b[1]),Math.abs(a[2]-b[2]));

  // Subpixel lettering and compressed images often have a one- or two-pixel
  // colored fringe on otherwise neutral ink. Do not mistake every fringe for
  // an illustration. Keep saturated marks and colors with a solid core, then
  // follow their edges so even the pointed end of a little heart survives.
  function decorations(data,w,h){
    const marks=new Uint8Array(w*h),queue=[];
    for(let i=0;i<marks.length;i++){
      const j=i*4,tint=chroma(data[j],data[j+1],data[j+2]);
      if(tint<=52)continue;
      marks[i]=1;
      if(tint>=100){marks[i]=2;queue.push(i);}
    }
    for(let y=1;y<h-1;y++)for(let i=y*w+1;i<(y+1)*w-1;i++){
      if(marks[i]!==1)continue;
      let n=0;
      for(let j=i-w;j<=i+w;j+=w)for(let k=j-1;k<=j+1;k++)if(marks[k])n++;
      if(n>=7){marks[i]=2;queue.push(i);}
    }
    for(let k=0;k<queue.length;k++){
      const i=queue[k],x=i%w;
      for(let j=i>=w?i-w:i;j<=i+w&&j<marks.length;j+=w){
        const left=x?j-1:j,right=x<w-1?j+1:j;
        for(let p=left;p<=right;p++)if(marks[p]===1){marks[p]=2;queue.push(p);}
      }
    }
    return marks;
  }
  function backdrop(data,w,h){
    if(w<10||h<8)return null;
    // Uncompressed black/white strips often have an exactly solid margin.
    // Check just that ring; skip four sets of median sorts on a match.
    const [r,g,b]=sample(data,0);
    let solid=true;
    edge:for(let y=0;y<h;y++)for(let x=0;x<w;x++){
      if(x===3&&y>=3&&y<h-3)x=w-3;
      const i=4*(y*w+x);
      if(data[i]!==r||data[i+1]!==g||data[i+2]!==b||data[i+3]<247){solid=false;break edge;}
    }
    if(solid){
      const central=[r,g,b],mean=luminance(central);
      return mean>99&&mean<153?null:{central,gradients:Array(4).fill(central),mean};
    }
    const ring=[],corners=[[],[],[],[]];
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){
      if(x===3&&y>=3&&y<h-3)x=w-3;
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
        if(x===3&&y>=3&&y<h-3)x=w-3;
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
    // On a very dark, uniform sign even the solid lettering may only
    // differ by 20–30 levels. Follow the dim fringe inside the recognized
    // lines, never beyond the plate or across a strongly contrasting rule.
    if(bg.gradients&&bg.mean<40&&!foreground.length&&inkBoxes.length>1){
      for(const [l,t,r,b] of slots){
        for(let y=Math.max(1,Math.floor(t));y<Math.min(h-1,b);y++){
          for(let x=Math.max(1,Math.floor(l));x<Math.min(w-1,r);x++){
            const p=y*w+x,j=p*4,k=p*3;
            const delta=data[j+1]-estimated[k+1];
            if(delta>=2&&delta<60&&Math.abs(data[j]-estimated[k])<60&&Math.abs(data[j+2]-estimated[k+2])<60)marked[p]=1;
          }
        }
      }
    }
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
    const color=foreground.length?Array.from({length:3},(_,i)=>median(foreground.map(c=>c[i]))):null;
    // A downsampled page can have a second, faint outline outside the
    // normal antialiasing radius. Follow only connected low-contrast pixels
    // over verified smooth paper. A clean gap, rim or saturated accent
    // stops the fill. Reuse the component queue to bound memory.
    if(bg.gradients&&color&&lineHeight>=12){
      let head=0,tail=0;
      const dark=luminance(color)<bg.mean;
      for(let p=w+1;p<marked.length-w-1;p++)if(marked[p]===1&&
        (!marked[p-1]||!marked[p+1]||!marked[p-w]||!marked[p+w]))queue[tail++]=p;
      const reach=Math.min(4,Math.ceil(lineHeight*.08));
      for(let step=0;head<tail&&step<reach;step++){
        const stop=tail;
        while(head<stop){
          const p=queue[head++];
          for(const at of [p-1,p+1,p-w,p+w]){
            if(marked[at]||at<w||at>=marked.length-w||at%w===0||at%w===w-1)continue;
            const j=at*4,k=at*3;
            const r=data[j]-estimated[k],g=data[j+1]-estimated[k+1],b=data[j+2]-estimated[k+2];
            const delta=(dark?-1:1)*(77*r+150*g+29*b)/256;
            if(delta<4||delta>22||Math.max(Math.abs(r),Math.abs(g),Math.abs(b))>22)continue;
            const x=at%w,y=Math.floor(at/w);
            if(!slots.some(([l,t,r,b])=>x>=l&&x<r&&y>=t&&y<b))continue;
            marked[at]=1;queue[tail++]=at;
          }
        }
      }
    }
    // A colored heart can sit inside the OCR rectangle or even touch the
    // last glyph. Protect it only on neutral paper with neutral lettering.
    const protect=bg.mean>=215&&chroma(...bg.central)<25&&color&&chroma(...color)<30;
    let accents;
    const rgba=new Uint8ClampedArray(w*h*4);
    let flat=!!bg.gradients,smooth=true,reserve=0;
    for(let i=0;i<marked.length;i++){
      const k=i*3,j=i*4;
      if(protect&&marked[i]&&chroma(data[j],data[j+1],data[j+2])>52&&(accents??=decorations(data,w,h))[i]===2){
        flat=smooth=false;
        if(i%w<w*.25||i%w>w*.75)reserve=Math.max(reserve,Math.min(i%w+1,w-i%w));
        continue;
      }
      if(marked[i]){rgba[j]=estimated[k];rgba[j+1]=estimated[k+1];rgba[j+2]=estimated[k+2];rgba[j+3]=255;}
      const pixels=marked[i]?rgba:data;
      if(smooth){
        const diff=deviation(sample(pixels,j),bg.central);
        if(diff>10)flat=false;
        if(diff>15)smooth=false;
      }
    }
    const foregroundColor=color&&Math.abs(luminance(color)-bg.mean)>112?"rgb("+color.join(",")+")":bg.mean>150?"#201819":"#fffaf0";
    return {rgba,foreground:foregroundColor,background:bg.central,flat,smooth,reserve};
  }
  // Sample unlettered paper on a coarse grid. Interpolate through the masked cells
  // in both directions so a highlight beside one letter cannot become a long stripe.
  function restorePaper(data,w,h,mask,radius,rows,glowing,outlined,textured=false){
    const cols=Math.ceil(w/radius),count=cols*Math.ceil(h/radius);
    const colors=new Float32Array(count*3),samples=new Uint16Array(count);
    for(let i=0;i<mask.length;i++){
      if(mask[i]<radius*2||data[i*4+3]<247)continue;
      const x=i%w,y=Math.floor(i/w);
      if(!outlined&&(glowing?luminance(sample(data,i*4))>(textured?226:185):deviation(sample(data,i*4),rows[y])>36))continue;
      const cell=Math.floor(y/radius)*cols+Math.floor(x/radius);
      for(let c=0;c<3;c++)colors[cell*3+c]+=data[i*4+c];
      samples[cell]++;
    }
    const gaps=[];
    for(let cell=0;cell<count;cell++){
      if(samples[cell]>=radius){
        for(let c=0;c<3;c++)colors[cell*3+c]/=samples[cell];
      }else{
        colors.set(rows[Math.floor(cell/cols)*radius],cell*3);
        gaps.push(cell);
      }
    }
    for(let pass=0;pass<(glowing?100:24);pass++){
      let changing=false;
      for(const cell of gaps){
        const left=cell%cols?cell-1:cell,right=(cell+1)%cols?cell+1:cell;
        const top=cell>=cols?cell-cols:cell,bottom=cell+cols<count?cell+cols:cell;
        for(let c=0;c<3;c++){
          const value=(colors[left*3+c]+colors[right*3+c]+colors[top*3+c]+colors[bottom*3+c])*.25;
          if(!changing&&Math.abs(colors[cell*3+c]-value)>.005)changing=true;
          colors[cell*3+c]=value;
        }
      }
      if(!changing)break;
    }
    const rgba=new Uint8ClampedArray(w*h*4);
    for(let i=0;i<mask.length;i++){
      if(mask[i]>=radius*2)continue;
      const x=i%w,y=Math.floor(i/w);
      const u=Math.max(0,(x+.5)/radius-.5),v=Math.max(0,(y+.5)/radius-.5);
      const l=Math.floor(u),t=Math.floor(v),fx=u-l,fy=v-t;
      const a=t*cols+l,b=l+1<cols?a+1:a,step=a+cols<count?cols:0;
      for(let c=0;c<3;c++){
        const upper=colors[a*3+c]*(1-fx)+colors[b*3+c]*fx;
        const lower=colors[(a+step)*3+c]*(1-fx)+colors[(b+step)*3+c]*fx;
        rgba[i*4+c]=upper*(1-fy)+lower*fy;
      }
    }
    return rgba;
  }

  // Use small blocks of residual colour, not raw artwork. This keeps the
  // spatial frequency of grain on shaded balloons and across panel seams
  // without cloning text, outlines or recognizable shapes into the repair.
  function paperGrain(data,w,h,rgba,rows,start=0){
    const side=6,tiles=[];
    let pairs=0,noisy=0;
    for(let i=start*w*4;i<rgba.length-4;i+=4*Math.max(1,Math.floor(w*h/512))){
      if(rgba[i+3]||rgba[i+7])continue;
      pairs++;
      const diff=Math.abs(data[i+1]-data[i+5]);
      if(diff>5&&diff<50)noisy++;
    }
    if(noisy<pairs*.23||noisy<12)return false;
    let variation=0;
    // Visit donors throughout the crop instead of repeatedly copying the
    // first rows. Reject edges and hard rules: these are art, not grain.
    const across=Math.floor(w/side),count=across*Math.floor((h-start)/side);
    tile:for(let n=0;n<count&&tiles.length<160;n++){
      const index=n*104729%count,x=(index%across)*side,y=start+Math.floor(index/across)*side;
      const average=[0,0,0];
      for(let dy=0;dy<side;dy++)for(let dx=0;dx<side;dx++){
        const i=4*((y+dy)*w+x+dx);
        if(rgba[i+3]||data[i+3]!==255||deviation(sample(data,i),rows[y+dy])>51)continue tile;
        for(let c=0;c<3;c++)average[c]+=data[i+c];
      }
      for(let c=0;c<3;c++)average[c]/=side*side;
      const tile=new Int8Array(side*side*3);
      let detail=0;
      for(let dy=0;dy<side;dy++)for(let dx=0;dx<side;dx++){
        const i=4*((y+dy)*w+x+dx);
        for(let c=0;c<3;c++){
          const delta=data[i+c]-average[c];
          if(Math.abs(delta)>35)continue tile;
          tile[(dy*side+dx)*3+c]=delta;
        }
        detail+=Math.abs(data[i+1]-average[1]);
      }
      variation+=detail;
      tiles.push(tile);
    }
    if(tiles.length<10||variation<tiles.length*side*side*4)return false;
    for(let y=0;y<h;y+=side)for(let x=0;x<w;x+=side){
      // Stable offsets keep repeated screen and export passes identical.
      const index=(Math.imul(x+1,73856093)^Math.imul(y+1,19349663))>>>0;
      const donor=tiles[index%tiles.length];
      for(let dy=0;dy<side&&y+dy<h;dy++)for(let dx=0;dx<side&&x+dx<w;dx++){
        const i=4*((y+dy)*w+x+dx);
        if(rgba[i+3])for(let c=0;c<3;c++)rgba[i+c]+=donor[(dy*side+dx)*3+c];
      }
    }
    return true;
  }

  // For outlines crossing panel edges, follow nearby runs of matching color
  // through the gap. A whole-row average would extend the gutter into the art.
  function bridgeEdges(data,w,h,mask,limit,rgba){
    const directions=[[1,0],[0,1],[1,1],[1,-1],[1,2],[1,-2],[2,1],[2,-1]].map(([dx,dy])=>{
      const length=Math.hypot(dx,dy);
      return {dx,dy,length,step:dy*w+dx,reach:Math.min(48,Math.floor(64/length))};
    });
    for(let i=0;i<mask.length;i++){
      if(mask[i]>=limit)continue;
      const x=i%w,y=Math.floor(i/w);
      let best=Infinity;
      for(const {dx,dy,length,step,reach} of directions){
        const outside=n=>x+n*dx<0||x+n*dx>=w||y+n*dy<0||y+n*dy>=h;
        let a=1,b=1;
        while(a<reach&&!outside(-a)&&mask[i-a*step]<limit)a++;
        while(b<reach&&!outside(b)&&mask[i+b*step]<limit)b++;
        if(a===reach||b===reach||outside(-a)||outside(b))continue;
        const left=4*(i-a*step),right=4*(i+b*step);
        const difference=deviation(sample(data,left),sample(data,right));
        const score=difference+(a+b)*length*.35;
        if(difference>38||score>=best)continue;
        best=score;
        for(let c=0;c<3;c++)rgba[i*4+c]=(data[left+c]*b+data[right+c]*a)/(a+b);
      }
    }
  }
  // Follow the width of each printed line. The corners of the enclosing rectangle
  // can be outside an oval or a jagged balloon, even when all the letters are inside.
  function printedPaper(data,w,h,lines){
    if(w<16||h<12||w*h>600000||!lines.length)return null;
    const rows=[],disputed=[];
    let uneven=0,aligned=0;
    for(let y=0;y<h;y++){
      let gap=Infinity,start=w,end=0;
      for(const [x,top,width,height] of lines){
        const distance=Math.max(0,top-y-3,y-top-height-3);
        if(distance>gap)continue;
        if(distance<gap){start=w;end=0;gap=distance;}
        start=Math.min(start,x);end=Math.max(end,x+width);
      }
      const l=Math.max(0,Math.floor(start)-6),r=Math.min(w-4,Math.ceil(end)+2);
      if(r<=l)return null;
      const side=x=>[0,1,2].map(c=>median([0,1,2,3].map(dx=>data[(y*w+x+dx)*4+c])));
      const left=side(l),right=side(r);
      const difference=deviation(left,right);
      if(difference>68)uneven++;
      if(difference<=9)aligned++;
      else disputed.push({y,left,right});
      rows.push(left.map((value,i)=>Math.round((value+right[i])/2)));
    }
    const darkBackdrop=lines.length>=2&&rows.every(rgb=>luminance(rgb)<145);
    if(uneven>h*.16&&!darkBackdrop)return null;
    const central=[0,1,2].map(c=>median(rows.map(row=>row[c])));
    const uniform=aligned>=h*.88;
    // A clipped ellipsis or a pointed rim can touch one sample. On uniform paper
    // trust the side that matches the balloon instead of spreading a gray stripe.
    if(uniform)for(const {y,left,right} of disputed){
      const local=y&&deviation(rows[y-1],central)<36?rows[y-1]:central;
      const clean=deviation(left,local)<deviation(right,local)?left:right;
      if(deviation(clean,local)<=9||deviation(clean,central)<=9)rows[y]=clean;
    }
    return {rows,central,uniform,uneven:uneven>h*.16};
  }
  function printedInk(data,w,h,lines,rows,glowEdge=-Infinity){
    const light=[],dark=[];
    const mask=new Uint8Array(w*h);
    for(const [x,y,width,height] of lines){
      for(let yy=Math.max(0,Math.floor(y));yy<Math.min(h,Math.ceil(y+height));yy++){
        const bg=luminance(rows[yy]);
        for(let xx=Math.max(1,Math.floor(x));xx<Math.min(w-1,Math.ceil(x+width));xx++){
          const pos=yy*w+xx;
          if(mask[pos])continue;
          mask[pos]=1;
          const color=sample(data,pos*4),value=luminance(color);
          // A white stroke can stop on one strip while its coloured glow
          // continues across the cut, with no white core in the next strip.
          const halo=Math.abs(yy-glowEdge)<16&&value>bg+12&&deviation(color,rows[yy])>42;
          if(value>bg+52&&value>180||halo)light.push(pos);
          if(value<bg-52&&value<160)dark.push(pos);
        }
      }
    }
    return {light,dark,mask};
  }
  // Distinguish tinted lettering from isolated colored decorations such as
  // hearts. Sample only dark cores, avoiding the antialiased edge.
  function inkColor(data,ink){
    const colored=[];
    let count=0;
    for(let i=0;i<ink.length;i+=Math.max(1,Math.floor(ink.length/600))){
      const rgb=sample(data,ink[i]*4);
      count++;
      if(Math.max(...rgb)-Math.min(...rgb)>35)colored.push(rgb);
    }
    if(colored.length<count*.50)return null;
    return hexColor([0,1,2].map(c=>median(colored.map(pixel=>pixel[c]))));
  }
  // Detection boxes can end inside the last character, especially where a
  // thin vertical stem and an ellipsis are separated from the rest of a line.
  // Follow ink columns across short gaps before sampling the blank margins.
  function captionLines(data,w,h,lines){
    const adjusted=[];
    for(const [x,y,a,b] of lines){
      // Short detector boxes can end above a period. Follow a row of
      // clipped stems to its baseline before looking for the final dots.
      let end=y+b;
      const limit=Math.min(h-1,Math.ceil(end+b*.25));
      for(let row=Math.ceil(end)-1;row<limit;row++){
        let dark=0;
        for(let col=Math.floor(x+a*.1);col<x+a*.9;col++)if(data[(row*w+col)*4+1]<155)dark++;
        if(dark<a*.04||dark>a*.65)break;
        end=row+1;
      }
      const top=Math.max(0,Math.floor(y+b*.05)),bottom=Math.min(h,Math.ceil(end-b*.05));
      const gap=Math.min(16,Math.max(5,Math.round(b*.28)));
      // Narrow dashes and periods can be separated by a whole space from
      // the OCR line. Follow them only across clean paper and require a
      // clear margin beyond the mark; never bridge to a rim or another word.
      function punctuation(start,step){
        if(b<18||a<b*1.6)return start;
        const reach=Math.min(Math.ceil(b*1.18),step>0?w-start-2:start-1);
        let first=0,last=0,lo=h,hi=-1,ink=0;
        for(let shift=1;shift<=reach;shift++){
          let dark=0;
          for(let row=top;row<bottom;row++){
            const i=4*(row*w+start+shift*step);
            if(data[i+1]>184)continue;
            if(row<=top+1||row>=bottom-1||Math.max(data[i],data[i+2])-data[i+1]>44)return start;
            dark++;
            lo=Math.min(lo,row);hi=Math.max(hi,row);
          }
          if(dark){
            first||=shift;last=shift;ink+=dark;
            if(hi-lo>b*.23||last-first>b*.45)return start;
          }else if(first&&shift-last>Math.max(3,b*.14)){
            const length=last-first+1,height=hi-lo+1;
            const dash=length>=1.8*height&&Math.abs((lo+hi-top-bottom)/2)<b*.22;
            const dot=length<=b*.23&&lo>top+b*.55;
            return (dash||dot)&&ink>=Math.max(5,length*height*.52)?start+last*step:start;
          }
        }
        return start;
      }
      function extend(start,step){
        let edge=start-(gap+1)*step;
        const reach=Math.min(gap*5,step>0?w-start-2:start-1);
        let coloredInk;
        for(let shift=-gap;shift<reach;shift++){
          const col=start+shift*step;
          if(col<0||col>=w)continue;
          let dark=0;
          for(let row=top;row<bottom;row++)if(data[(row*w+col)*4+1]<155)dark++;
          // On color pages the edge of a balloon can be a change of
          // paint, with no black contour. Require clear paper past an
          // extension before including it in the erasure mask.
          if(shift>=0&&dark>(bottom-top)*.34){
            let painted=0;
            for(let row=top;row<bottom;row++){
              const i=(row*w+col)*4;
              if(chroma(data[i],data[i+1],data[i+2])>30)painted++;
            }
            if(painted>(bottom-top)*.25){
              // Colored type has matching strokes throughout the line.
              // Preserve its detached final stem and trailing punctuation.
              if(coloredInk===undefined){
                let count=0,tinted=0;
                for(let row=top;row<bottom;row+=2)for(let k=Math.floor(x+a*.2);k<x+a*.8;k+=2){
                  const i=(row*w+k)*4;
                  if(data[i+1]>=155)continue;
                  count++;
                  if(chroma(data[i],data[i+1],data[i+2])>30)tinted++;
                }
                coloredInk=tinted>count*.5;
              }
              if(!coloredInk)return start;
            }
          }
          if(dark>=(bottom-top)*.91&&data[(Math.max(0,top-gap)*w+col)*4+1]<155&&
            data[(Math.min(h-1,bottom+gap)*w+col)*4+1]<155)break;
          if(dark>=2)edge=col;
          else if((col-edge)*step>gap)break;
        }
        // A run that never ends in clear paper may be the balloon rim.
        const growth=(edge-start)*step;
        return growth>0&&growth<gap*5-1?edge:start;
      }
      const left=punctuation(extend(Math.floor(x),-1),-1),right=punctuation(extend(Math.ceil(x+a)-1,1),1);
      adjusted.push([left,y,right-left+1,end-y]);
    }
    return adjusted;
  }
  // A pointed balloon rim can enter a padded OCR box. Keep any stroke
  // connected to the outside of the frame, including its antialiased edge.
  function preserveRim(data,w,h,rows,white,mask,seam,lettering,openTop,openBottom){
    const queue=[];
    function visit(i){
      if(mask[i]===255)return;
      const delta=luminance(sample(data,i*4))-luminance(rows[Math.floor(i/w)]);
      // Use the same contrast as the ink seeds. Faint artwork showing through
      // the balloon can otherwise connect a whole letter to the outer edge.
      if((white?delta:-delta)<52)return;
      if(lettering){
        // A letter can touch a heart or the oval itself. Keep tracing the
        // rim outside each baseline, stopping at the interior of the type.
        const x=i%w,y=Math.floor(i/w);
        const [r,g,b]=sample(data,i*4);
        if(Math.max(r,g,b)-Math.min(r,g,b)>52)return;
        if(lettering.some(([l,t,a,b])=>x>=l&&x<l+a&&y>=t&&y<t+b))return;
      }
      mask[i]=255;
      queue.push(i);
    }
    for(let y=0;y<h;y++){
      visit(y*w);
      visit(y*w+w-1);
    }
    // A letter can cross the internal edge of a strip.
    for(let x=0;x<w;x++){
      if(!openTop&&!seam?.lower)visit(x);
      if(!openBottom&&(!seam||seam.lower))visit((h-1)*w+x);
    }
    let inset=0;
    for(let i=0;i<queue.length;i++){
      const p=queue[i],x=p%w,y=Math.floor(p/w);
      inset=Math.max(inset,Math.min(x+1,w-x));
      for(let yy=Math.max(0,y-1);yy<=Math.min(h-1,y+1);yy++){
        for(let xx=Math.max(0,x-1);xx<=Math.min(w-1,x+1);xx++)visit(yy*w+xx);
      }
    }
    if(lettering&&inset){
      // Bridge a short diagonal through a touching letter only when the
      // original has continuous dark ink and a verified rim at both ends.
      for(const p of queue){
        const x=p%w,y=Math.floor(p/w);
        for(const dx of [-1,1]){
          const step=w+dx,limit=Math.min(14,h-y-1,dx<0?x:w-1-x);
          if(mask[p+step]===255)continue;
          for(let n=1;n<=limit;n++){
            const i=p+n*step;
            if(luminance(sample(data,i*4))>luminance(rows[y+n])-52)break;
            if(mask[i]!==255)continue;
            for(let k=1;k<n;k++)mask[p+k*step]=255;
            break;
          }
        }
      }
    }
    // Keep the soft edge of the connected rule as well as its dark core.
    // Do this only after tracing, and for one pixel: a faint fill must not
    // become a bridge to the first actual letter inside the balloon.
    for(const p of queue){
      const x=p%w;
      for(let j=p>=w?p-w:p;j<=p+w&&j<mask.length;j+=w){
        const left=x?j-1:j,right=x<w-1?j+1:j,bg=luminance(rows[Math.floor(j/w)]);
        for(let i=left;i<=right;i++){
          if(!mask[i]||mask[i]===255)continue;
          const contrast=luminance(sample(data,4*i))-bg;
          if((white?contrast:-contrast)>2&&Math.abs(contrast)<52)mask[i]=255;
        }
      }
    }
    return Math.min(inset,Math.floor(w*.12));
  }
  // White handwriting over art has a dark outline around each stroke.
  // Bright rain lines in the same OCR rectangle lack that outline.
  function outlinedPaper(data,w,h,[x,y,width,height],onPaper){
    if(w*h>180000||width<height)return null;
    const samples=[[],[],[]];
    for(let row=1;row<h;row+=3)for(let col=1;col<w;col+=5){
      for(let c=0;c<3;c++)samples[c].push(data[(row*w+col)*4+c]);
    }
    const central=samples.map(median);
    if(!onPaper&&(luminance(central)<50||luminance(central)>132))return null;
    const strokes=FerryPanels.outlinedStrokes(data,w,h,[x,y,width,height],onPaper);
    if(!strokes)return null;
    const whitePaper=onPaper&&luminance(central)>=240;
    if(whitePaper)for(let c=0;c<3;c++)central[c]=samples[c][Math.floor(samples[c].length*.75)];
    const rows=Array(h).fill(central);
    if(whitePaper)for(let y=0;y<h;y++){
      const strip=[];
      for(let x=0;x<w;x+=5)strip.push((y*w+x)*4);
      const color=[0,1,2].map(c=>median(strip.map(p=>data[p+c])));
      if(luminance(color)<210)rows[y]=color;
    }
    return {central,rows,uniform:false,light:strokes.light,dark:[],mask:strokes.mask};
  }
  function printedLayer(data,w,h,lines,{seam,checkOutline=false,onPaper=false,glowing=false,textured=false,whiteBalloon=false,lightBalloon=false,bright=false,openTop=false,openBottom=false}={}){
    let sampled=seam||printedPaper(data,w,h,lines);
    if(lightBalloon||bright&&!sampled?.uniform){
      if(!sampled||sampled.rows.filter(row=>deviation(row,sampled.central)<=15).length<h*.75){
        // A decoration can cover a side sample. Verify a dominant neutral
        // paper color across the crop before using it as a replacement.
        const samples=[];
        for(let i=0;i<w*h;i+=5)samples.push(i*4);
        const central=[0,1,2].map(c=>median(samples.map(i=>data[i+c])));
        if(samples.filter(i=>deviation(sample(data,i),central)<=18).length<samples.length*.60)return null;
        sampled={central,rows:Array(h).fill(central)};
      }
      if(sampled.uneven||luminance(sampled.central)<184)return null;
      const {central,rows}=sampled;
      rows.fill(central);
      if(bright||lightBalloon&&lines.length>1)for(let y=0;y<h;y++){
        const row=[];
        for(let x=Math.floor(w*.20);x<w*.80;x+=4){
          const color=sample(data,(y*w+x)*4);
          if(Math.min(...color)>=180)row.push(color);
        }
        if(row.length>w*.04){
          const color=[0,1,2].map(c=>row.map(rgb=>rgb[c]).sort((a,b)=>a-b)[Math.floor(row.length*(lightBalloon?.45:.8))]);
          if(deviation(central,color)>(lightBalloon?4:18))rows[y]=color;
        }
      }
      sampled.uniform=true;
    }
    if(whiteBalloon){
      if(!sampled||sampled.uneven||luminance(sampled.central)<235)return null;
      sampled.rows.fill(sampled.central);
      sampled.uniform=true;
    }
    const outline=checkOutline&&(onPaper||!sampled?.uniform)&&lines.length===1&&outlinedPaper(data,w,h,lines[0],onPaper);
    if(onPaper&&!outline)return null;
    const paper=outline||sampled;
    if(!paper)return null;
    const {rows,central}=paper,uniform=paper.uniform&&!textured;
    const glowEdge=glowing&&seam?.white?(seam.lower?0:h-1):undefined;
    const {light,dark,mask}=outline||printedInk(data,w,h,lines,rows,glowEdge);
    const white=seam?seam.white:!whiteBalloon&&!lightBalloon&&!bright&&light.length>dark.length*(luminance(central)<133?.3:.65);
    if(textured&&(!white||light.filter(p=>Math.min(data[p*4],data[p*4+1],data[p*4+2])>218).length<light.length*.5))return null;
    // A dark corner can make the pale paper itself look like white ink.
    // Retry a tighter crop instead of masking the paper above the letters.
    if(white&&!seam&&!outline&&luminance(central)>210)return null;
    const ink=white?light:dark;
    if(!seam&&(paper.uneven&&!white||ink.length<Math.max(14,w*h*.018)||ink.length>w*h*.35))return null;
    const tint=!white&&!seam&&inkColor(data,ink);
    // Measure distance from the strokes in two passes. Cover their outlines fully,
    // then feather the repair into the original texture instead of stamping rectangles.
    const paleArtwork=!seam&&!uniform&&!white&&luminance(central)>224;
    const radius=outline?6:Math.min(paleArtwork||glowing?18:10,Math.max(4,Math.round(median(lines.map(line=>line[3]))*.13)));
    const limit=radius*2;
    // Speed shadows on bright balloons can extend several stroke widths
    // beyond the glyph. Trace farther for low-contrast shadows alone.
    const shadow=uniform&&!white&&!seam&&luminance(central)>245;
    mask.fill(shadow?radius*5:limit);
    for(const pos of ink)mask[pos]=0;
    // Sloping rows share blank corners with the border. Follow connected
    // art through those corners instead of treating the whole box as text.
    const sloping=lightBalloon&&lines.length>1&&lines.some((line,i)=>
      i&&lines[i-1][1]+lines[i-1][3]-line[1]>line[3]*.28);
    const inset=uniform?preserveRim(data,w,h,rows,white,mask,seam,lightBalloon&&!sloping&&lines,openTop,openBottom):0;
    // If letters touch the outline, painting only the detached part would
    // leave source text underneath the translation. Try another margin.
    if(!seam&&inset){
      let attached=0;
      for(const pos of ink)if(mask[pos]===255)attached++;
      if(attached>ink.length*.12){
        if(!sloping||attached>ink.length*.6)return null;
        // Every baseline must still contain detached letters.
        for(const [x,y,a,b] of lines){
          const free=ink.filter(i=>mask[i]!==255&&i%w>=x&&i%w<x+a&&i/w>=y&&i/w<y+b);
          if(free.length<a*b*.025)return null;
        }
      }
    }
    spread(mask,w);
    // Where both sides agree, preserve horizontal rules and abrupt changes in shade.
    const rgba=uniform?new Uint8ClampedArray(w*h*4):restorePaper(data,w,h,mask,radius,rows,glowing,outline,textured);
    // A caption can straddle the hard edge between a panel and its white gutter.
    // Limit vertical interpolation to the side of the border the pixel belongs to.
    const boundary=!uniform&&rows.some((row,y)=>y&&deviation(row,rows[y-1])>120&&
      Math.max(luminance(row),luminance(rows[y-1]))>235);
    if(outline&&!boundary)bridgeEdges(data,w,h,mask,limit,rgba);
    let flat=uniform&&rows.every(row=>deviation(row,central)<=10),reserve=0,accents;
    for(let i=0;i<mask.length;i++){
      const x=i%w,y=Math.floor(i/w);
      if((lightBalloon||bright)&&!tint){
        // Keep colored decorations beside black ink, including hearts that touch punctuation.
        const [r,g,b]=sample(data,i*4);
        if(chroma(r,g,b)>52&&(accents??=decorations(data,w,h))[i]===2){
          flat=false;
          if(mask[i]<limit&&(x<w*.25||x>w*.75))reserve=Math.max(reserve,Math.min(x+1,w-x));
          continue;
        }
      }
      if(shadow&&mask[i]>radius&&mask[i]<radius*5&&luminance(rows[y])>245&&deviation(sample(data,i*4),rows[y])<=31)mask[i]=radius;
      if(mask[i]<limit&&x&&x<w-1&&(seam||(openTop||y)&&(openBottom||y<h-1))){
        if(uniform||boundary&&luminance(rows[y])>242)rgba.set(rows[y],i*4);
        else if(boundary){
          for(let c=0;c<3;c++){
            const level=rows[y][c],index=i*4+c;
            rgba[index]=Math.min(level+34,Math.max(level-34,rgba[index]));
          }
        }
        const opacity=(limit-mask[i])/radius;
        const border=Math.min(x,w-1-x,openTop?h:y,openBottom?h:h-1-y);
        rgba[i*4+3]=255*(paleArtwork?Math.min(opacity,border/radius):opacity);
      }
      if(flat&&rgba[i*4+3]<255&&deviation(sample(data,i*4),central)>10)flat=false;
    }
    if((textured||!white&&luminance(central)>184)&&paperGrain(data,w,h,rgba,rows))flat=false;
    return {rgba,rows,inset,reserve,foreground:tint||(textured||luminance(central)<133?"#fff":"#171717"),background:central,flat,white,uniform,boundary,textured};
  }
  function spread(mask,w){
    for(let i=0;i<mask.length;i++){
      if(mask[i]===255)continue;
      if(i%w)mask[i]=Math.min(mask[i],mask[i-1]+1);
      if(i>=w)mask[i]=Math.min(mask[i],mask[i-w]+1);
    }
    for(let i=mask.length-1;i>=0;i--){
      if(mask[i]===255)continue;
      if((i+1)%w)mask[i]=Math.min(mask[i],mask[i+1]+1);
      if(i+w<mask.length)mask[i]=Math.min(mask[i],mask[i+w]+1);
    }
  }
  // Colored narration over an illustration has no shared paper color. Use
  // the repeated white outline and a consistent hue on each baseline to find
  // its strokes, then blend across just those strokes and their halo.
  function illustratedCaption(data,w,h,lines){
    const height=median(lines.map(line=>line[3]));
    if(height<30||w*h>600000)return null;
    const radius=Math.min(16,Math.max(5,Math.round(height*.115)));
    const distance=new Uint8Array(w*h);
    distance.fill(254);
    let bright=0,dark=0;
    for(let i=0;i<distance.length;i++){
      if(Math.max(data[i*4],data[i*4+1],data[i*4+2])<16)dark++;
      if(Math.min(data[i*4],data[i*4+1],data[i*4+2])<226)continue;
      distance[i]=0;bright++;
    }
    if(bright<w*h*.04||bright>w*h*.53||dark>w*h*.50)return null;
    spread(distance,w);
    const bins=Array.from({length:3},()=>[]);
    const outlined=(i,step,offset,length)=>{
      for(let d=-1;d<=1;d+=2){
        const reach=Math.min(d>0?length-1-offset:offset,radius*2);
        let n=1;
        while(n<=reach&&distance[i+n*step*d]){
          // A black boundary around a white letter separates it from
          // coloured artwork, which must not be sampled as the glyph.
          if(Math.max(...sample(data,(i+n*step*d)*4))<24)return false;
          n++;
        }
        if(n>reach)return false;
      }
      return true;
    };
    let area=0;
    for(const [x,y,a,b] of lines){
      area+=a*b;
      for(let row=Math.max(0,Math.floor(y));row<Math.min(h,y+b);row++){
        for(let col=Math.max(0,Math.floor(x));col<Math.min(w,x+a);col++){
          const i=row*w+col;
          if(distance[i]===0||distance[i]>radius)continue;
          const color=sample(data,i*4);
          const high=Math.max(...color),low=Math.min(...color);
          if(high-low<28||luminance(color)>170)continue;
          if(outlined(i,1,col,w)||outlined(i,w,row,h))bins[color.indexOf(high)].push(i);
        }
      }
    }
    const core=bins.sort((a,b)=>b.length-a.length)[0];
    if(core.length<area*.05||core.length>area*.38)return null;
    const mask=new Uint8Array(w*h),limit=2*radius;
    mask.fill(limit);
    for(const i of core)mask[i]=0;
    for(const [x,y,a,b] of lines){
      let n=0;
      for(const i of core)if(i%w>=x&&i%w<x+a&&i>=y*w&&i<(y+b)*w)n++;
      if(n<a*b*.04)return null;
    }
    spread(mask,w);
    const rows=Array.from({length:h},(_,y)=>sample(data,y*w*4));
    const rgba=restorePaper(data,w,h,mask,radius,rows,true,true);
    for(let i=0;i<mask.length;i++)rgba[i*4+3]=255*(limit-mask[i])/radius;
    const color=part=>"rgb("+[0,1,2].map(c=>median(part.map(i=>data[i*4+c]))).join(",")+")";
    const third=Math.floor(core.length/3);
    const tint=[color(core.slice(0,third)),color(core.slice(-third))];
    return {rgba,inset:0,foreground:tint[0],tint};
  }
  // A sound can cross a straight panel edge. Follow the unoccluded part of
  // that edge through the mask so the white gutter never bleeds into the art.
  function panelEdge(data,w,h,vertical){
    const across=vertical?w:h,along=vertical?h:w;
    const at=(a,b)=>4*(vertical?b*w+a:a*w+b);
    for(let a=6;a<across-4;a++){
      let paper=0,edge=0;
      for(let b=0;b<along;b+=2){
        if(data[at(a-5,b)+1]>248)paper++;
        if(data[at(a,b)+1]<20)edge++;
      }
      if(paper>along*.23&&edge>along*.22)return a;
    }
    return 0;
  }
  // Colored and luminous lettering needs its own mask. Sample the source
  // ink before filling it so the replacement carries the same color range.
  function effectLayer(data,w,h,kind){
    const glow=kind==="glow",mask=new Uint8Array(w*h),ink=[];
    const rose=kind==="rose",red=kind==="red";
    const radius=glow?10:red?8:rose?7:kind==="pink"&&h>200?6:4,limit=radius*2;
    mask.fill(limit);
    for(let i=0;i<mask.length;i++){
      const [r,g,b]=sample(data,i*4);
      const hit=glow?Math.min(r,g,b)>185:rose?r>105&&r-g>22&&r-b>22&&g<185&&Math.abs(g-b)<22:
        red?r>140&&r-g>37&&r-b>36&&g>=b-9:r>148&&r-g>55&&b-g>14;
      if(hit){mask[i]=0;ink.push([r,g,b]);}
    }
    if(ink.length<32||ink.length>w*h*.5)return null;
    spread(mask,w);
    const rows=Array.from({length:h},(_,y)=>sample(data,y*w*4));
    const edge=!glow&&!rose&&panelEdge(data,w,h,red);
    // Exclude the gutter from interpolation on the artwork side. Its own
    // color is restored separately below, including the straight border.
    const fillMask=edge&&red?mask.slice():mask;
    if(edge&&red)for(let y=0;y<h;y++){
      fillMask.fill(0,y*w,y*w+edge+5);
      rows[y]=sample(data,4*(y*w+edge+5));
    }
    const rgba=restorePaper(data,w,h,fillMask,radius,rows,glow||red,true);
    for(let i=0;i<mask.length;i++){
      if(mask[i]>=limit)continue;
      const position=red?i%w:Math.floor(i/w);
      if(edge&&position<edge)rgba.fill(255,i*4,i*4+3);
      else if(edge&&position<edge+5)rgba.fill(6,i*4,i*4+3);
      rgba[i*4+3]=255*(limit-mask[i])/radius;
    }
    ink.sort((a,b)=>luminance(a)-luminance(b));
    const color=p=>"rgb("+ink[Math.floor((ink.length-1)*p)].join(",")+")";
    return {rgba,inset:0,foreground:glow?"#fff":color(.5),gradient:glow?null:[color(.8),color(.18)]};
  }
  function darkTitle(data,w,h){
    const colors=[];
    let black=0;
    for(let i=0;i<w*h;i+=4){
      const rgb=sample(data,i*4);
      if(Math.max(...rgb)<16)black++;
      else if(Math.max(...rgb)>165&&Math.max(...rgb)-Math.min(...rgb)>50)colors.push(rgb);
    }
    if(black<w*h*.16||colors.length<w*h*.01)return null;
    colors.sort((a,b)=>luminance(a)-luminance(b));
    const color=p=>"rgb("+colors[Math.floor((colors.length-1)*p)].join(",")+")";
    const rgba=new Uint8ClampedArray(data.length);
    for(let i=3;i<rgba.length;i+=4)rgba[i]=255;
    return {rgba,inset:4,foreground:color(.5),tint:[color(.18),color(.88)],darkTitle:true};
  }

  // Sample one long, verified baseline before erasing it. A right-leaning
  // stem concentrates in fewer columns when we undo its slant. Comparing
  // both directions keeps rounded letters and random diagonals upright.
  function printStyle(data,w,h,lines,layer,text){
    if(!layer?.background||(!layer.flat&&!layer.smooth&&!layer.uniform&&!layer.pastel)||layer.tint||layer.textured)return;
    const eastAsian=/[\p{Script=Hangul}\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(text);
    const letters=eastAsian?text.match(/[\p{Script=Hangul}\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/gu):
      text.match(/[\p{Script=Latin}\p{Script=Cyrillic}]/gu);
    if(!letters||letters.length<2||letters.length<text.replace(/\s/gu,"").length*.48)return;
    const [x,y,a,b]=lines.reduce((longest,line)=>line[2]>longest[2]?line:longest);
    if(b<12||b>(eastAsian?215:100)||a<b*(eastAsian||letters.length<=3?1.2:2)||a*b>155000)return;
    const left=Math.max(0,Math.floor(x)),right=Math.min(w,Math.ceil(x+a));
    const start=Math.max(0,Math.floor(y)),end=Math.min(h,Math.ceil(y+b));
    const width=right-left,pad=Math.ceil(b*.25)+2;
    const upright=new Uint16Array(width),lean=new Uint16Array(width+2*pad),reverse=new Uint16Array(lean.length);
    const above=new Uint8Array(width);
    const colors=new Uint32Array(16*4);
    const paper=luminance(layer.background),dark=paper>=143;
    const threshold=(dark?paper:255-paper)*.42;
    let runs=0,count=0,top=end,bottom=start,shade=0,reverseShade=0;
    const dx=Math.round(b*.06),dy=Math.round(b*.09),offset=dy*w+dx;
    const shaded=p=>{
      if(layer.rgba[p*4+3]<220||p<w||p>=w*(h-1))return false;
      const tone=luminance(sample(data,p*4));
      if(tone<paper-126||tone>paper-26)return false;
      // Unlike a one-pixel grey edge, a blurred shadow has soft neighbors.
      let soft=0;
      for(const q of [p-1,p+1,p-w,p+w]){
        const level=data[q*4+1];
        if(level>paper-141&&level<paper-12)soft++;
      }
      return soft>=3;
    };
    for(let row=start;row<end;row++){
      const shift=Math.round((row-start)*.22);
      let prior=0;
      for(let col=0;col<width;col++){
        const i=4*(row*w+left+col);
        const value=(77*data[i]+150*data[i+1]+29*data[i+2])/256;
        if(layer.rgba[i+3]<224||(dark?paper-value:value-paper)<threshold){above[col]=prior=0;continue;}
        top=Math.min(top,row);bottom=row;count++;
        if(dark&&b>=19&&paper>226&&value<paper-155&&row>=dy&&row+dy<h&&left+col>=dx&&left+col+dx<w){
          const p=i/4;
          if(shaded(p+offset))shade++;
          if(shaded(p-offset))reverseShade++;
        }
        runs+=2-above[col]-prior;above[col]=prior=1;
        upright[col]++;lean[col+pad+shift]++;reverse[col+pad-shift]++;
        const bin=(Math.floor(dark?value:255-value)>>4)*4;
        colors[bin]++;for(let c=0;c<3;c++)colors[bin+c+1]+=data[i+c];
      }
    }
    const height=bottom-top+1;
    // A shadow consistently follows the dark stems in the same direction.
    // Symmetric antialiasing and isolated decorations should not qualify.
    const shadow=shade>Math.max(28,count*.11,reverseShade*2.6);
    if(height<10||count<width*height*.08||count>width*height*.57||runs<18)return;
    const score=cols=>cols.reduce((sum,n)=>sum+n*n,0);
    const italic=score(lean)>Math.max(score(upright)*1.035,score(reverse)*1.10);
    // Ink area divided by the number of horizontal and vertical stroke
    // runs estimates pen width independently of the size of the print.
    const caps=!eastAsian&&letters.every(l=>l===l.toUpperCase());
    const stroke=count/runs/height,normal=eastAsian?.093:caps?.12:height<18?.095:.087;
    const weight=stroke>normal*1.60?850:stroke>=normal?700:400;
    const cap=Math.round(height*(caps?1.5:1.28));
    // Favor the solid ink over the antialiased boundary. Unlike a generic
    // black fallback, this preserves muted navy, gray and sepia dialogue.
    for(let i=0;i<colors.length;i+=4){
      if(colors[i]<count*.09)continue;
      const rgb=[1,2,3].map(c=>Math.round(colors[i+c]/colors[i]));
      if(Math.abs(luminance(rgb)-paper)>105)layer.foreground=hexColor(rgb);
      break;
    }
    return {italic,weight,cap,display:eastAsian&&height>=38,...(shadow?{shadow:true}:{})};
  }
  // Tighten a single cloud-shaped balloon to its solid black lettering.
  // Artwork in the colored corners must never become part of the mask.
  // Outside the OCR line accept only the third beat of a verified ellipsis.
  function paperLine(data,w,h,[x,y,a,b]){
    if(b<12||a<b*1.8)return null;
    let l=w,r=0,t=h,d=0,total=0,dark=0;
    const columns=new Uint16Array(w),tops=new Uint16Array(w).fill(h);
    for(let i=0;i<w*h;i++){
      const p=4*i,red=data[p],green=data[p+1],blue=data[p+2];
      if(Math.max(red,green,blue)>=155||chroma(red,green,blue)>24)continue;
      const u=i%w,v=Math.floor(i/w);
      l=Math.min(l,u);r=Math.max(r,u);t=Math.min(t,v);d=Math.max(d,v);
      total++;if(green<90)dark++;
      columns[u]++;tops[u]=Math.min(tops[u],v);
    }
    // A single gray pixel near a JPEG boundary is not a glyph.
    if(columns[l]===1&&!columns[l+1]){l++;while(l<r&&!columns[l])l++;}
    if(columns[r]===1&&!columns[r-1]){r--;while(r>l&&!columns[r])r--;}
    if(!total||dark<total*.46||l<2||t<2||r>=w-2||d>=h-2||t<y-2||d>y+b+2||
       d-t+1<b*.45||r-l+1<a*.56||l<x-b*.32||r>x+a+b*.32)return null;
    function dots(start,step){
      let n=0;
      for(let i=0;i<3;i++){
        const first=n;
        while(n<w&&columns[start+n*step])n++;
        if(n===first||n-first>b*.23)return false;
        for(let j=first;j<n;j++){
          const col=start+j*step;
          if(columns[col]>b*.23||tops[col]<d-b*.23)return false;
        }
        if(i===2)return true;
        const previous=n;
        while(n<w&&!columns[start+n*step])n++;
        if(n-previous>b*.3)return false;
      }
    }
    if(l<x-2&&!dots(l,1)||r>x+a+2&&!dots(r,-1))return null;
    return [l,t,r-l+1,d-t+1];
  }
  // A rounded balloon can put several corners of an otherwise clean OCR
  // rectangle outside the paper. Try this only after ordinary repair fails.
  function curvedPaper(data,w,h,lines,region){
    if(region.paddle||region.effect||!region.cropped||region.outlined||region.glowing||
        region.confidence<.72||!region.ink||lines.length>12||w*h>260000||
        lines.some(([x,y,a,b])=>a<b||b<8||x<1||y<1||x+a>=w||y+b>=h))return null;
    let paper=0;
    for(let i=0;i<data.length;i+=4){
      if(data[i+3]!==255)return null;
      if(Math.min(data[i],data[i+1],data[i+2])>=240)paper++;
    }
    if(paper<w*h*.57)return null;
    if(lines.length===1){
      const line=region.confidence>=.8&&paperLine(data,w,h,lines[0]);
      if(!line)return null;
      lines=[line];
    }
    const layer=printedLayer(data,w,h,lines,{bright:true});
    if(!layer?.uniform||layer.white||Math.min(...layer.background)<235)return null;
    // Every baseline must have dark, detached strokes. Reject even a
    // partial glyph attached to a rim, or painting over nearby dark art.
    const counts=new Uint32Array(lines.length);
    const distance=new Uint8Array(w*h).fill(254);
    let margin=0;
    for(let y=0,p=0;y<h;y++)for(let x=0;x<w;x++,p++){
      const i=p*4,alpha=layer.rgba[i+3],r=data[i],g=data[i+1],b=data[i+2];
      if(Math.min(r,g,b)>210)continue;
      // A brown or colored sliver in the corner is often the art beyond
      // the curve, not a dark letter. Keep it only if the rim was traced
      // all the way through that pixel and would leave it untouched.
      if(chroma(r,g,b)>46||!alpha&&chroma(r,g,b)>32&&
        (x<w*.18||x>w*.82)&&(y<h*.28||y>h*.72)){
        if(alpha>16)return null;
        continue;
      }
      const line=lines.findIndex(([l,t,a,b])=>x>=l&&y>=t&&x<l+a&&y<t+b);
      if(line>=0){
        if(Math.max(r,g,b)<155){
          if(alpha<235)return null;
          counts[line]++;distance[p]=0;
        }
      }else if(alpha>32&&!lines.some(([l,t,a,b])=>x>=l-2&&y>=t-2&&x<l+a+2&&y<t+b+2)){
        if(++margin>3)return null;
      }
    }
    if(counts.some((n,i)=>n<lines[i][2]*lines[i][3]*.018))return null;
    // Do not fill the corners of a speech balloon with the sampled paper.
    // Only the actual strokes and their antialiased edge can be changed.
    spread(distance,w);
    // At a diagonal, a soft drop shadow can continue past a four-pixel
    // Manhattan radius. Require a fading path back to a real stroke. The
    // original repair must already allow every pixel, including rim checks.
    const shadow=i=>{
      const p=i*4;
      if(!layer.rgba[p+3]||chroma(data[p],data[p+1],data[p+2])>12)return false;
      const tone=luminance(sample(data,p)),delta=luminance(layer.background)-tone;
      if(delta<3||delta>44||i<w||i>=distance.length-w||i%w===0||i%w===w-1)return false;
      for(const next of [i-1,i+1,i-w,i+w]){
        if(distance[next]!==distance[i]-1||!layer.rgba[next*4+3])continue;
        if(luminance(sample(data,next*4))<=tone-2&&(distance[next]<=4||shadow(next)))return true;
      }
      return false;
    };
    for(let i=0;i<distance.length;i++){
      const p=i*4;
      if(distance[i]>6||distance[i]>4&&!shadow(i)||distance[i]>1&&chroma(data[p],data[p+1],data[p+2])>17)layer.rgba[p+3]=0;
      // The end of a narrow line can sample the illustration outside
      // the balloon. Keep this repair on the verified interior paper.
      else if(layer.rgba[p+3])layer.rgba.set(layer.background,p);
    }
    layer.flat=false;
    layer.reserve=Math.max(layer.reserve,Math.ceil(w*.07));
    if(lines.length===1)layer.recoveredLine=lines[0];
    return layer;
  }

  // Pale tinted balloons sometimes let changing scenery show through.
  // A single sampled color or interpolation between the crop's edges
  // would replace the lettering with stripes of the surrounding panel.
  // Require a coherent interior, then sample only local clean paper.
  function pastelPaper(data,w,h,lines,region){
    // A publisher line is set only after a folded-text match to local OCR.
    // Index zero is valid. Keep all geometry and paper checks independent.
    const matched=Number.isInteger(region.publisherLine)&&region.publisherLine>=0&&lines.length>1;
    if(region.paddle||region.effect||!region.cropped||region.glowing||region.outlined||
       !region.ink||region.confidence<(matched?.75:.78)||lines.length>10||w*h>160000||
       lines.some(([l,t,a,b])=>b<10||b>64||a<b*1.35||l<2||t<2||l+a>w-2||t+b>h-2))return null;
    const n=w*h;
    let paper=0,r=0,g=0,b=0;
    for(let i=0;i<n;i++){
      const j=4*i;
      if(data[j+3]!==255)return null;
      const x=data[j],y=data[j+1],z=data[j+2],tone=chroma(x,y,z);
      if(tone<18||tone>70||Math.min(x,y,z)<128||x+2*y+z<680)continue;
      paper++;r+=x;g+=y;b+=z;
    }
    if(paper<n*.55)return null;
    const color=[r,g,b].map(v=>Math.round(v/paper));
    const distance=new Uint8Array(n).fill(254),clean=new Uint8Array(n);
    for(let i=0;i<n;i++){
      const j=i*4;
      const a=data[j],b=data[j+1],c=data[j+2];
      if(a+2*b+c>=670&&Math.max(Math.abs(a-color[0]),Math.abs(b-color[1]),Math.abs(c-color[2]))<=48)clean[i]=1;
    }
    for(const [x,y,a,b] of lines){
      let count=0,samples=0;
      const right=Math.ceil(x+a);
      for(let row=Math.floor(y)-1;row<=Math.ceil(y+b);row++){
        // A terminal dot can straddle the last column of a tight OCR
        // box. Follow only contiguous ink near the baseline, never a
        // separate mark. The two-pixel clear fringe is still required.
        const end=matched&&right<=w-5&&row>=y+b*.55?right+2:right;
        for(let col=Math.floor(x)-1;col<=end;col++){
          const i=row*w+col,j=i*4;
          if(col>right&&distance[i-1]!==0&&distance[i-1-w]!==0)break;
          if(clean[i]){samples++;continue;}
          const r=data[j],g=data[j+1],blue=data[j+2];
          if(r+2*g+blue>=600||chroma(r,g,blue)>52)continue;
          count++;distance[i]=0;
        }
      }
      if(count<a*b*.035||count>a*b*.45||samples<a*b*.45)return null;
    }
    spread(distance,w);
    // Never bridge a dark stroke to the outer artwork or another line.
    // Include a narrow antialias fringe in the repair, not the whole box.
    for(let i=0;i<n;i++){
      if(!distance[i]||distance[i]>2||clean[i])continue;
      const j=i*4;
      const tone=data[j]+2*data[j+1]+data[j+2],tint=chroma(data[j],data[j+1],data[j+2]);
      if(tint>72||tone<560&&!(distance[i]===1&&tint>52&&tone>=410))return null;
    }
    const rgba=new Uint8ClampedArray(data.length);
    const directions=[1,w,w-1,w+1];
    for(let i=0;i<n;i++){
      if(distance[i]>2)continue;
      const x=i%w,y=Math.floor(i/w);
      let red=0,green=0,blue=0,total=0;
      for(const d of directions){
        const dx=d===w?0:d===w-1?-1:1;
        const before=Math.min(14,dx===0?w:dx<0?w-1-x:x,d===1?h:y);
        const after=Math.min(14,dx===0?w:dx<0?x:w-1-x,d===1?h:h-1-y);
        let a=1,b=1;
        while(a<=before&&(distance[i-a*d]<3||!clean[i-a*d]))a++;
        while(b<=after&&(distance[i+b*d]<3||!clean[i+b*d]))b++;
        if(a>before||b>after)continue;
        const l=(i-a*d)*4,t=(i+b*d)*4;
        const weight=1/((a+b)*(a+b));
        red+=weight*(b*data[l]+a*data[t]);
        green+=weight*(b*data[l+1]+a*data[t+1]);
        blue+=weight*(b*data[l+2]+a*data[t+2]);
        total+=weight*(a+b);
      }
      if(!total)return null;
      const p=4*i;
      rgba[p]=red/total;rgba[p+1]=green/total;rgba[p+2]=blue/total;rgba[p+3]=255;
    }
    return {rgba,background:color,foreground:"#171717",flat:false,pastel:lines};
  }
  // A small sewn name tag has its own paper and border. The two sides of
  // the OCR crop show the uniform, not the material behind the letters.
  // Trace the warm, light interior column by column; reject a missing tag
  // instead of interpolating the shirt over the entire label.
  function badgeLayer(data,w,h,[x,y,a,b]){
    if(a<35||b<14||a*b>65000)return null;
    const columns=[],tops=[],bottoms=[];
    for(let u=Math.max(1,Math.floor(x));u<Math.min(w-1,x+a);u++){
      const points=[];
      for(let v=Math.max(1,Math.floor(y));v<Math.min(h-1,y+b);v++){
        const i=(v*w+u)*4,r=data[i],g=data[i+1],blue=data[i+2];
        if(r>=g-5&&r-blue>16&&g-blue>3&&r>126&&g>92&&blue>65)points.push(i);
      }
      if(points.length<b*.15)continue;
      const t=Math.floor(points[0]/4/w),d=Math.floor(points.at(-1)/4/w);
      if(d-t<b*.47)continue;
      columns.push({u,t,d,color:[0,1,2].map(c=>median(points.map(i=>data[i+c])))});
      tops.push(t);bottoms.push(d);
    }
    if(columns.length<a*.60)return null;
    const top=median(tops),bottom=median(bottoms),left=columns[0].u,right=columns.at(-1).u;
    if(bottom-top<b*.5||right-left<a*.75)return null;
    const rgba=new Uint8ClampedArray(data.length);
    let ink=0,j=0;
    for(let u=left;u<=right;u++){
      while(j+1<columns.length&&columns[j+1].u<=u)j++;
      const near=columns.slice(Math.max(0,j-3),j+4);
      const t=median(near.map(col=>col.t)),d=median(near.map(col=>col.d));
      if(Math.abs(t-top)>b*.23||Math.abs(d-bottom)>b*.23)return null;
      const color=[0,1,2].map(c=>median(near.map(col=>col.color[c])));
      for(let v=t;v<=d;v++){
        const p=4*(v*w+u);
        if(data[p+3]<255)return null;
        if(data[p+1]<65)ink++;
        rgba.set(color,p);rgba[p+3]=255;
      }
    }
    if(ink<a*b*.04||ink>a*b*.38)return null;
    return {rgba,foreground:"#20151a",badge:[left+1,top+1,right-left-1,bottom-top-1]};
  }
  function sampleRepair(img,region,box,wide=false,foil=false){
    const W=img.naturalWidth,H=img.naturalHeight;
    const x=Math.floor(box[0]*W),w=Math.ceil((box[0]+box[2])*W)-x;
    let y=Math.floor(box[1]*H),h=Math.ceil((box[1]+box[3])*H)-y;
    if(w*h>870000||w<12||h<10)return null;
    const canvas=document.createElement("canvas");canvas.width=w;canvas.height=h;
    try{
      const ctx=canvas.getContext("2d",{willReadFrequently:true});ctx.drawImage(img,x,y,w,h,0,0,w,h);
      const lines=(region.ink?.length?region.ink:[region.box]).map(([l,t,a,b])=>[l*W-x,t*H-y,a*W,b*H]);
      let pixels=ctx.getImageData(0,0,w,h).data;
      if(region.nameBadge&&!region.field){
        if(wide||lines.length!==1||region.confidence<.85)return null;
        const tag=badgeLayer(pixels,w,h,lines[0]);
        return tag&&{...tag,box:[x/W,y/H,w/W,h/H],w,h};
      }
      // Wide webtoon captions are often padded across the horizontal
      // rule at a strip boundary. Require three rows of blank paper after
      // that rule; do not sample the panel above it as a side decoration.
      if(region.paddle&&!region.effect&&!region.glowing&&!region.outlined&&region.confidence>=.85&&
         region.box[2]>.60&&h>48){
        const margin=reverse=>{
          let rule=false,blank=0;
          for(let k=0;k<h*.25;k++){
            const row=reverse?h-1-k:k;
            let paper=0;
            for(let col=0;col<w;col+=4)if(pixels[(row*w+col)*4+1]>234)paper++;
            if(paper<w*.025)rule=true;
            blank=paper>=w*.24?blank+1:0;
            if(blank===3)return rule?k-2:0;
          }
          return 0;
        };
        const start=margin(false),end=h-margin(true);
        if(start||end<h){
          if(lines.some(([,t,,b])=>t+b*.35<start||t+b*.65>end))return null;
          for(const line of lines){
            line[3]=Math.min(end,line[1]+line[3])-Math.max(start,line[1]);
            line[1]=Math.max(0,line[1]-start);
          }
          pixels=pixels.subarray(start*w*4,end*w*4);y+=start;h=end-start;
        }
        // An edge-touching box is safe only when the outermost columns
        // contain paper. Shrinking through a glyph leaves a dark fragment.
        if(x===0||x+w===W)for(let row=0;row<h;row++){
          if(x===0&&pixels[row*w*4+1]<222||x+w===W&&pixels[((row+1)*w-1)*4+1]<222)return null;
        }
      }
      if(foil){
        const label=FerryTilt.foilLayer(pixels,w,h,lines[0],restorePaper,spread);
        return label&&{box:[x/W,y/H,w/W,h/H],w,h,...label};
      }
      if(region.effect==="title"){
        if(region.caption&&pixels.every(v=>v>230)){
          return {box:[x/W,y/H,w/W,h/H],w,h,rgba:new Uint8ClampedArray(pixels.length),foreground:"#143763"};
        }
        const layer=darkTitle(pixels,w,h);
        if(layer)return {box:[x/W,y/H,w/W,h/H],w,h,...layer};
      }
      if(region.effect==="illustrated"||region.effect==="tilted"||region.graphic?.print){
        const painter=region.effect==="illustrated"?FerryEffects:FerryTilt;
        const layer=painter.layer(pixels,w,h,region.graphic,lines[0],restorePaper,spread,null,bridgeEdges,paperGrain);
        return layer&&{box:[x/W,y/H,w/W,h/H],w,h,...layer};
      }
      if(region.effect&&["glow","pink","red","rose"].includes(region.effect)){
        const layer=effectLayer(pixels,w,h,region.effect);
        return layer&&{box:[x/W,y/H,w/W,h/H],w,h,...layer};
      }
      const bounds=region.box;
      const outlineBox=[bounds[0]*W-x,bounds[1]*H-y,bounds[2]*W,bounds[3]*H];
      // Enlarged, tilted shouts have empty corners which can contain a
      // pointed balloon rim. Never interpolate the picture across that rim.
      const burst=region.paddle&&!region.outlined&&lines.length===1&&lines[0][3]>=W*.26;
      // On a pale balloon the padded crop may be darker at the corners.
      // Detect the interior paper before treating bright strokes as an outline.
      const pale=region.paddle&&!region.outlined&&!region.glowing&&lines.length===1&&
        luminance(sample(pixels,4*(Math.floor(h/2)*w+Math.floor(w/2))))>=184;
      const captions=(region.paddle||region.lang==="es"&&region.cropped)&&!region.effect&&!region.glowing&&!burst;
      const refined=captions&&captionLines(pixels,w,h,lines);
      const expanded=refined&&refined.some(([l,,a],i)=>l<Math.floor(lines[i][0])||a>lines[i][2]+2);
      if(wide){
        if(!expanded)return null;
        const left=Math.min(...refined.map(line=>line[0])),right=Math.max(...refined.map(line=>line[0]+line[2]));
        if(left>=outlineBox[0]-4&&right<=outlineBox[0]+outlineBox[2]+4)return null;
        // The extra search area may include a rim. Center the actual repair
        // and its text on the recovered ink with the usual narrow margin.
        const margin=Math.min(23,Math.round(h*.21/lines.length));
        const start=Math.max(0,left-margin),end=Math.min(w,right+margin);
        return sampleRepair(img,region,[(x+start)/W,box[1],(end-start)/W,box[3]]);
      }
      const edges={openTop:y===0,openBottom:y+h===H};
      // When both side samples touch a burst rim, use the paper filling
      // the interior instead. A colored decoration can cover a side too.
      const step=Math.max(1,Math.floor(w*h/600));
      let paper=0,accent=false;
      if(captions)for(let i=0;i<w*h;i+=step){
        const [r,g,b]=sample(pixels,i*4);
        if(Math.min(r,g,b)>249)paper++;
        if(r>g+55&&r>b+45)accent=true;
      }
      const bright=paper*step>w*h*.53;
      const layer=burst?printedLayer(pixels,w,h,lines,{whiteBalloon:true}):
        (captions&&!region.outlined&&illustratedCaption(pixels,w,h,lines))||
        (bright&&printedLayer(pixels,w,h,refined,{bright:true,...edges}))||
        (expanded&&printedLayer(pixels,w,h,refined,edges))||
        (region.outlined&&printedLayer(pixels,w,h,[outlineBox],{checkOutline:true,onPaper:true}))||
        (pale&&printedLayer(pixels,w,h,lines,{lightBalloon:true,...edges}))||
        (region.glowing&&!region.paddle&&printedLayer(pixels,w,h,lines,{glowing:true,textured:true,...edges}))||
        (region.paddle&&printedLayer(pixels,w,h,lines,{checkOutline:true,glowing:region.glowing,...edges}))||
        (captions&&lines.length>1&&(accent||paper*step>w*h*.28)&&
          printedLayer(pixels,w,h,accent?refined:lines,{lightBalloon:true,...edges}))||
        (region.cropped&&region.lang==="es"&&printedLayer(pixels,w,h,lines,{lightBalloon:true,...edges}))||
        (captions&&!region.paddle&&lines.length>1&&printedLayer(pixels,w,h,lines,edges))||
        repair(pixels,w,h,lines)||curvedPaper(pixels,w,h,lines,region)||pastelPaper(pixels,w,h,lines,region);
      if(captions&&region.confidence<.7&&layer&&!layer.uniform&&!layer.flat&&luminance(layer.background)<110)return null;
      // Both side samples can agree because the search for clipped ink
      // reached both shoulders of an oval. If the interior is white but
      // the proposed fill is not, retry a tighter crop before balloonSpace
      // can mistake the surrounding scenery for extra typesetting space.
      if(captions&&layer?.uniform&&!layer.white&&layer.rows){
        let conflicts=0;
        for(let row=0;row<h;row+=2){
          if(Math.min(...layer.rows[row])>=225)continue;
          let white=0,samples=0;
          for(let col=w>>2;col<w*.75;col+=4){
            const p=(row*w+col)*4;
            if(Math.min(pixels[p],pixels[p+1],pixels[p+2])>=246)white++;
            samples++;
          }
          if(white>samples*.6&&++conflicts>Math.max(1,h*.025))return null;
        }
      }
      // Short printed reactions can use headline type even without an
      // exclamation point. Preserve that emphasis on verified uniform paper.
      const enlarged=burst||region.paddle&&!region.outlined&&layer?.uniform&&lines.length===1&&
        (region.display||lines[0][3]>=W*.22);
      const style=printStyle(pixels,w,h,lines,layer,region.text);
      return layer&&{box:[x/W,y/H,w/W,h/H],w,h,burst:enlarged,style,...layer};
    }finally{canvas.width=canvas.height=1;}
  }
  function balloonSpace(img,layer,region,others){
    const W=img.naturalWidth,H=img.naturalHeight;
    const left=Math.round(layer.box[0]*W),top=Math.round(layer.box[1]*H),right=left+layer.w,bottom=top+layer.h;
    if(layer.badge){
      const [x,y,a,b]=layer.badge;
      return {frame:layer.box,inset:0,textFrame:[(left+x)/W,(top+y)/H,a/W,b/H]};
    }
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
    // A very confident isolated syllable is not necessarily the complete
    // caption. Only replace it when no unaccounted dark print continues
    // across the same white baseline. A weak crop can also cut through
    // the bottom consonant of a Hangul block.
    if(region.paddle&&region.ink?.length===1&&!region.outlined&&!region.glowing&&
       (region.isolated||region.confidence<.78)&&Math.min(...color)>=236){
      const [l,t,a,b]=region.ink[0].map((v,i)=>Math.round(v*(i%2?H:W)));
      const printed=(x1,y1,x2,y2,side)=>{
        if(nearby.some(([l,t,r,d])=>x1<r&&x2>l&&y1<d&&y2>t))return false;
        const area=(x2-x1)*(y2-y1);
        if(x2-x1<5||y2-y1<4)return false;
        let dark=0,white=0,rows=0;
        for(let v=y1;v<y2;v++){
          let ink=0;
          for(let u=x1;u<x2;u++){
            const p=4*((v-y)*w+u-x);
            if(data[p+1]>=230)white++;
            if(Math.max(data[p],data[p+1],data[p+2])>115)continue;
            if(u>=left&&v>=top&&u<right&&v<bottom&&layer.rgba[4*((v-top)*layer.w+u-left)+3]>128)continue;
            ink++;
          }
          if(ink>=2)rows++;
          dark+=ink;
        }
        return white>=area*.55&&dark>=area*.065&&rows>=(y2-y1)*(side?.34:.32);
      };
      const reach=Math.ceil(b*.92),depth=Math.ceil(b*.45);
      if(region.isolated&&b>=W*.07&&
         (printed(Math.max(x,l-reach),t,l,t+b,true)||printed(l+a,t,Math.min(x+w,l+a+reach),t+b,true)))return null;
      if(region.confidence<.78&&printed(l,t+b,l+a,Math.min(y+h,t+b+depth),false))return null;
    }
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
      const spots=FerryPanels.spots(data,w,h,luminance(color)<120,true,true,region.lang==="es"&&luminance(color)>235);
      for(const spot of spots){
        for(const [a,b,ww,hh] of FerryPanels.missingLines(spot.lines,lines)){
          const l=x+a,t=y+b,r=l+ww,d=t+hh;
          // A burst can share a white border with the next balloon. Its neighbor
          // may still be in the translation queue when this mask is cached.
          const gap=Math.max(top-d,t-bottom);
          const detached=region.cropped&&region.lang&&gap>Math.max(4,lineHeight*.48);
          if((region.lang==="es"||detached)&&others.some(other=>{
            if(other===region||other.lang!==region.lang||other.incomplete||other.uncertainBox||
               other.translationIssue||!other.ink?.length)return false;
            const known=region.lang==="es"&&(other.translated||other.cropped&&other.confidence>=.85&&gap>lineHeight*.3)||
              detached&&other.cropped&&region.confidence>=.75&&other.confidence>=.75;
            // Confidence in the words can be lower than confidence in
            // their position. On white paper require two separate blocks
            // of print and a close match to the measured neighboring line.
            if(!known&&!(detached&&other.cropped&&lines.length>1&&other.ink.length>1&&
               Math.min(...color)>=240&&region.confidence>=.62&&other.confidence>=.62))return false;
            return other.ink.some(([a,b,c,d])=>Math.min(r,(a+c)*W)-Math.max(l,a*W)>=ww*(known?.72:.90)&&
              Math.min(t+hh,(b+d)*H)-Math.max(t,b*H)>=hh*(known?.55:.75));
          }))continue;
          const overlapLeft=Math.max(l,left),overlapRight=Math.min(r,right);
          if(overlapRight-overlapLeft<Math.min(ww,layer.w)*.34||hh<lineHeight*.35)continue;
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
    if(layer.recoveredLine){
      // The cloud's pointed end can be well inside the OCR rectangle.
      // Position the translation on the actual print, not on that point.
      const [a,d,ww,hh]=layer.recoveredLine;
      const pad=Math.min(4,d,layer.h-d-hh);
      return {frame:layer.box,inset:0,textFrame:[(left+a)/W,(top+d-pad)/H,ww/W,(hh+2*pad)/H]};
    }
    let l=left,r=right,t=top,b=bottom;
    // Keep the original dialogue centered while measuring clear space on both sides.
    while(clear(l-3,t,l,b)&&clear(r,t,r+3,b)){l-=2;r+=2;}
    while(clear(l,t-3,r,t)&&clear(l,b,r,b+3)){t-=2;b+=2;}
    // A long translation can run into the narrowing ends of a jagged balloon.
    // Constrain the text independently of the wider canvas needed to erase the source.
    // Keep the new text off the same decoration we spared in the mask.
    let inset=layer.reserve?left-l+layer.reserve+3:0;
    // At full width a curved balloon often has no room above a single
    // source line. Try a few narrower columns before shrinking the type.
    // Keep the erasure canvas wide enough for all the original ink.
    if(layer.flat&&!inset&&!region.display&&r-l>2*(b-t)){
      const span=r-l;
      let area=span*(b-t);
      for(const ratio of [.05,.10,.15]){
        const pad=Math.ceil(span*ratio);
        let a=t,d=b;
        while(clear(l+pad,a-3,r-pad,a)&&clear(l+pad,d,r-pad,d+3)){a-=2;d+=2;}
        if((span-2*pad)*(d-a)>area){
          area=(span-2*pad)*(d-a);
          inset=pad;t=a;b=d;
        }
      }
    }
    if(l===left&&layer.rows&&region.ink?.length>1){
      for(let row=0;row<layer.h;row++){
        const rim=col=>{
          if(layer.rgba[(row*layer.w+col)*4+3]>128)return false;
          const pixel=((top+row-y)*w+left+col-x)*4;
          return deviation(sample(data,pixel),layer.rows[row])>78;
        };
        for(let dx=Math.floor(layer.w*.12);dx>=inset;dx--){
          if(rim(dx)||rim(layer.w-1-dx)){inset=dx+3;break;}
        }
      }
    }
    const frame=[l/W,t/H,(r-l)/W,(b-t)/H];
    if(layer.uniform&&layer.rows&&region.ink?.length&&
       (layer.inset||(region.lang==="es"||region.paddle)&&region.ink.length>1)){
      // Only the text needs to move below a tail. Keep the repair at the
      // original coordinates and use the same safe area for DOM and canvas.
      let first=0,last=layer.h;
      const gap=Math.max(2,Math.round(layer.h/region.ink.length*.12));
      for(let row=0;row<layer.h;row++){
        for(let col=inset;col<layer.w-inset;col++){
          if(layer.rgba[(row*layer.w+col)*4+3]>128)continue;
          const pixel=((top+row-y)*w+left+col-x)*4;
          if(deviation(sample(data,pixel),color)<85)continue;
          if(row<layer.h*.28)first=row+gap;
          else if(row>layer.h*.72)last=Math.min(last,row-gap);
          break;
        }
      }
      if((first||last<layer.h)&&last-first>=layer.h*.52){
        const start=first?top+first:t,end=last<layer.h?top+last:b;
        return {frame,inset,textFrame:[l/W,start/H,(r-l)/W,(end-start)/H]};
      }
    }
    if(layer.boundary&&luminance(color)>235){
      // The removal mask spans both sides of the border. Typeset on the paper.
      const start=layer.rows.findIndex(row=>luminance(row)>215);
      let end=start;
      while(end<layer.h&&luminance(layer.rows[end])>215)end++;
      if(end-start>=layer.h*.45)return {frame,inset,textFrame:[l/W,(top+start)/H,(r-l)/W,(end-start)/H]};
    }
    if(region.display)inset=Math.max(inset,Math.ceil(W*.035));
    return {frame,inset};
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

  // A retry can add a missing line or refine a neighboring box in place.
  // Share one coordinate snapshot per region list, invalidating every
  // affected patch without remeasuring for translation-only updates.
  function layoutOf(others){
    const saved=geometry.get(others);
    if(saved?.length===others.length*4&&others.every((row,i)=>{
      const box=row?.box;
      if(!box)return saved[i*4+2]===0&&saved[i*4+3]===0;
      return saved[i*4]===box[0]&&saved[i*4+1]===box[1]&&saved[i*4+2]===box[2]&&saved[i*4+3]===box[3];
    }))return saved;
    const layout=new Float64Array(others.length*4);
    for(let i=0;i<others.length;i++){
      const box=others[i]?.box;
      if(box?.length===4)layout.set(box,i*4);
    }
    geometry.set(others,layout);
    return layout;
  }

  // Pale coloured credits can look like white paper to a luminance-only
  // mask. Look for an isolated block of pink print on white paper. Never
  // cover the corner of a larger logo or a different, adjacent caption.
  function colouredPrint(img,row,others){
    if(!row.paddle||row.outlined||row.glowing||row.graphic||row.field||!row.ink?.length||
       row.effect&&row.effect!=="pink"&&row.effect!=="title")return;
    const W=img.naturalWidth,H=img.naturalHeight;
    const [x,y,w,h]=row.box,unit=h*H/row.ink.length;
    if(unit<12||w*W<35||w*h*W*H>550000)return;
    const pad=Math.ceil(Math.min(50,Math.max(12,unit*.55)));
    const left=Math.max(0,Math.floor(x*W)-pad),top=Math.max(0,Math.floor(y*H)-pad);
    const width=Math.min(W,Math.ceil((x+w)*W)+pad)-left,height=Math.min(H,Math.ceil((y+h)*H)+pad)-top;
    const c=document.createElement("canvas");
    // Reject ordinary speech before reading a full second bitmap.
    c.width=24;c.height=16;
    const ctx=c.getContext("2d",{willReadFrequently:true});
    ctx.drawImage(img,x*W,y*H,w*W,h*H,0,0,24,16);
    const pink=(data,i)=>data[i]>140&&data[i]-data[i+1]>18&&data[i+2]-data[i+1]>3&&data[i]>data[i+2]+8;
    const probe=ctx.getImageData(0,0,24,16).data;
    let hits=0,white=0;
    for(let i=0;i<probe.length;i+=4){
      if(pink(probe,i))hits++;
      if(Math.min(probe[i],probe[i+1],probe[i+2])>=233)white++;
    }
    if(hits<10||white<105)return;
    c.width=width;c.height=height;ctx.drawImage(img,-left,-top);
    const data=ctx.getImageData(0,0,width,height).data;
    c.width=c.height=1;
    let l=width,t=height,r=0,b=0,ink=0,solid=0,red=0,green=0,blue=0;
    const spans=row.ink.map(([a,d,u,v])=>[a*W-left-3,d*H-top-3,(a+u)*W-left+3,(d+v)*H-top+3]);
    let outside=0;
    for(let j=0;j<height;j++)for(let k=0;k<width;k++){
      const i=4*(j*width+k);
      if(!pink(data,i))continue;
      if(!spans.some(([a,d,u,v])=>k>=a&&k<=u&&j>=d&&j<=v))outside++;
      ink++;
      if(data[i]-data[i+1]>50){solid++;red+=data[i];green+=data[i+1];blue+=data[i+2];}
      l=Math.min(l,k);t=Math.min(t,j);r=Math.max(r,k);b=Math.max(b,j);
    }
    if(ink<w*W*h*H*.04||solid<20)return;
    // null explicitly vetoes the generic eraser on clipped coloured art.
    if(outside>ink*.09||l<3||t<3||r>=width-3||b>=height-3||row.confidence<.8)return null;
    l-=3;t-=3;r+=3;b+=3;
    const a=r-l+1,d=b-t+1,box=[(left+l)/W,(top+t)/H,a/W,d/H];
    if(others.some(other=>other!==row&&validBox(other.box)&&FerryDialogue.coverage(box,other.box)>.001))return null;
    const rgba=new Uint8ClampedArray(a*d*4);
    for(let j=t;j<=b;j++)for(let k=l;k<=r;k++){
      const i=4*(j*width+k);
      if(Math.min(data[i],data[i+1],data[i+2])>=248)continue;
      // Reject graphics and textured backgrounds. Erase only the sampled
      // hue and its pale antialiasing, leaving unrelated ink untouched.
      if(!pink(data,i)&&(data[i]<223||data[i]+5<data[i+1]||data[i+2]+5<data[i+1]))return null;
      const p=4*((j-t)*a+k-l);rgba.fill(255,p,p+4);
    }
    const colour=hexColor([red,green,blue].map(v=>Math.round(v/solid)));
    return {box,frame:box,w:a,h:d,rgba,inset:0,foreground:colour,
      style:{cap:Math.round(unit*1.18),weight:700},printedColour:true};
  }
  function inspect(img,region,others){
    if(!img?.complete||!img.naturalWidth||region?.incomplete||!validBox(region?.box)||!Array.isArray(others))return null;
    if(!cache.has(img))cache.set(img,new WeakMap());const values=cache.get(img);
    const src=img.currentSrc||img.src;
    const saved=values.get(region),layout=layoutOf(others);
    if(saved&&saved.src===src&&saved.layout===layout&&saved.ink===region.ink&&saved.graphic===region.graphic)return saved.result;
    let result=null;
    try{
      const source=region.uncertainBox?confirmBox(img,region):region;
      const nearby=source===region?others:others.filter(row=>row!==region);
      const attempts=(source?.paddle?[1,.66,.46,.18,0,-.28]:[1,.66,.46]).map(scale=>({scale}));
      if((source?.paddle||source?.lang==="es"&&source.cropped)&&!source.effect&&!source.glowing){
        const height=source.box[3]*img.naturalHeight/(source.ink?.length||1);
        attempts.unshift({scale:1,extra:Math.min(96,height)});
        if(source.confidence>=.9&&source.ink?.length===1&&/^[가-힣] [가-힣]$/u.test(source.text)&&typeof FerryTilt!=="undefined"){
          attempts.unshift({scale:1,extra:height*.27,foil:true});
        }
      }
      // The detector already pads its boxes. Trim that padding when it hits a sloping border.
      const coloured=source&&colouredPrint(img,source,nearby);
      if(coloured!==undefined)result=coloured;
      else if(source)for(const {scale,extra,foil} of attempts){
        const box=candidate(source,nearby,img.naturalWidth,img.naturalHeight,scale,extra);
        if(!box)continue;
        const layer=sampleRepair(img,source,box,!!extra,foil);
        if(!layer||extra&&!foil&&!layer.uniform)continue;
        if(source.effect||layer.print||layer.tint||layer.textured){
          result={...layer,frame:layer.box,effect:layer.print?"tilted":source.effect};
          break;
        }
        const space=balloonSpace(img,layer,source,nearby);
        if(space){
          result={...layer,...space};
          if(source.leftAligned)result.leftEdge=source.box[0];
          break;
        }
      }
    }catch{}
    values.set(region,{src,layout,ink:region.ink,graphic:region.graphic,result});return result;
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

  function fitLines(ctx,text,width,height,min,max,title=false,style){
    if(width<=0||height<=0||min>max)return;
    // Break unspaced CJK dialogue between glyphs, keeping closing punctuation
    // with the previous glyph and an opening quote with the next one.
    const tokens=String(text).trim().match(/[「『（【“‘]*(?:[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}][\p{M}ーァィゥェォッャュョぁぃぅぇぉっゃゅょ]*[、。！？…。，：；」』）】”’!?]*|[^\s\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]+)|\s+/gu)||[];
    const font=size=>title?"900 "+size+"px Georgia, serif":
      (style?.italic?"italic ":"")+(style?.weight||650)+" "+size+"px system-ui, sans-serif";
    function layout(size){
      const step=size*1.12,lines=[];
      if(step>height)return;
      ctx.font=font(size);
      let line="",space="";
      for(const token of tokens){
        if(!token.trim()){space=token;continue;}
        const next=line+space+token;
        if(ctx.measureText(next).width<=width)line=next;
        else{
          if(!line||(lines.length+2)*step>height||title&&lines.length>=2||ctx.measureText(token).width>width)return;
          lines.push(line);line=token;
        }
        space="";
      }
      if(!line)return;
      lines.push(line);
      return {lines,step,size};
    }
    // A lone word on the final line looks out of place in an oval. Balance
    // the last couple of lines once, at the winning size, only at explicit
    // word boundaries. Never invent a space where a CJK line was broken.
    function balance(result){
      const {lines}=result;
      if(lines.length<2||!text.includes(" ")||/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Thai}]/u.test(text))return result;
      for(let i=lines.length-1;i>=Math.max(1,lines.length-2);i--){
        let diff=ctx.measureText(lines[i-1]).width-ctx.measureText(lines[i]).width;
        for(let n=0;n<5&&diff>0;n++){
          const end=lines[i-1].lastIndexOf(" ");
          if(end<1)break;
          const first=lines[i-1].slice(0,end).trimEnd(),next=lines[i-1].slice(end+1)+" "+lines[i];
          const length=ctx.measureText(next).width;
          if(length>width)break;
          const delta=ctx.measureText(first).width-length;
          if(Math.abs(delta)>=diff)break;
          lines[i-1]=first;lines[i]=next;diff=delta;
        }
      }
      return result;
    }
    // A short line usually fits immediately. On longer translations search
    // by whole font sizes and abandon a layout as soon as it runs out of rows.
    let result=layout(max);
    if(result)return balance(result);
    let lo=min,hi=max-1;
    while(lo<=hi){
      const size=(lo+hi)>>1,trial=layout(size);
      if(trial){result=trial;lo=size+1;}
      else hi=size-1;
    }
    if(result)ctx.font=font(result.size);
    return result&&balance(result);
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
    const ink=row.ink.map(([l,t,r,d])=>[l*width-left,t*height-top,r*width,d*height]);
    const data=ctx.getImageData(left,top,w,h).data;
    let lines=captionLines(data,w,h,ink);
    let layer=printedLayer(data,w,h,lines);
    if(!layer){
      lines=ink;
      layer=printedLayer(data,w,h,lines);
    }
    if(!layer)return null;
    const style=row.text&&printStyle(data,w,h,lines,layer,row.text);
    const {rows,background,foreground,white,uniform}=layer;
    if(rows.some(rgb=>deviation(rgb,background)>90))return null;
    return {left,top,w,h,inset:Array(h).fill(layer.inset),paper:rows,foreground,
      mask:{lines,white,uniform,central:background,...(style?.display?{style}:{})}};
  }
  // Classify once across the cut. Only retain runs of stroke positions,
  // so each strip can rebuild its own background from the original pixels.
  function effectSeam(ctx,width,height,row){
    const [x,y,a,b]=row.box;
    const pad=Math.ceil(width*.035);
    const left=Math.max(0,Math.round(x*width)-pad),top=Math.max(0,Math.round(y*height)-pad);
    const w=Math.min(width,Math.round((x+a)*width)+pad)-left;
    const h=Math.min(height,Math.round((y+b)*height)+pad)-top;
    if(w*h>600000||!row.graphic)return null;
    const data=ctx.getImageData(left,top,w,h).data;
    const ink=[x*width-left,y*height-top,a*width,b*height];
    const mask=FerryEffects.contour(data,w,h,row.graphic,ink,spread);
    if(!mask)return null;
    const strokes=[];
    for(let i=0;i<mask.length;i++){
      if(!mask[i])continue;
      const start=i;
      while(mask[i+1])i++;
      strokes.push(start,i+1);
      if(strokes.length>12000)return null;
    }
    return strokes.length?{left,top,w,h,strokes}:null;
  }
  function seamCanvas(img,region,maxSize=100){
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
    if(region.effect==="illustrated"){
      const {strokes}=region.seam,offset=lower?upper:0;
      if(!Array.isArray(strokes)||!region.graphic||strokes.length>12000||c.width*height>600000)return null;
      const mask=new Uint8Array(c.width*rows);
      for(let i=0;i<strokes.length;i+=2){
        const start=Math.max(0,strokes[i]-offset*c.width),end=Math.min(mask.length,strokes[i+1]-offset*c.width);
        if(start<end)mask.fill(1,start,end);
      }
      const x=Math.round(region.box[0]*width),y=Math.round(region.box[1]*img.naturalHeight);
      ctx.drawImage(img,x,y,c.width,rows,0,0,c.width,rows);
      const data=ctx.getImageData(0,0,c.width,rows).data;
      ctx.clearRect(0,0,c.width,rows);
      const layer=FerryEffects.layer(data,c.width,rows,region.graphic,region.seam.inkOffset||region.box,restorePaper,spread,mask,bridgeEdges);
      if(!layer)return null;
      // putImageData paints this strip's pixels at the origin. Text uses
      // the full display bounds so the baseline meets at the cut.
      ctx.translate(0,-offset);
      return FerryEffects.paint(c,ctx,{...layer,w:c.width,h:height},region.translated);
    }
    // Measure the lettering once on the uncut source. Both image strips
    // must use exactly the same weight, size and baseline at every zoom.
    const style=region.seam.mask?.style;
    const cap=style?.display?Math.min(style.cap,Math.floor(width*.26)):Math.min(maxSize,Math.floor(width*.056));
    const layout=fitLines(ctx,region.translated,c.width-5-2*Math.max(...region.seam.inset),height-4,
      5,Math.min(cap,height),false,style);
    if(layout){
      const {lines,step}=layout;
      const offset=lower?upper:0;
      const mask=region.seam.mask;
      if(mask){
        // Recreate just this strip's strokes with the polarity of the joined bubble.
        // The two halves share a text layout and no pixel buffers enter saved chapters.
        const x=Math.round(region.box[0]*width),y=Math.round(region.box[1]*img.naturalHeight);
        let image;
        try{
          ctx.drawImage(img,x,y,c.width,rows,0,0,c.width,rows);
          image=ctx.getImageData(0,0,c.width,rows);
        }catch{return null;}
        const ink=mask.lines.map(([a,b,w,h])=>[a,b-offset,w,h]);
        const paper=region.seam.paper.slice(offset,offset+rows);
        const layer=printedLayer(image.data,c.width,rows,ink,{seam:{...mask,lower,rows:paper},glowing:region.glowing});
        image.data.set(layer.rgba);ctx.putImageData(image,0,0);
      }else{
        for(let y=0;y<rows;y++){
          const index=y+offset,pad=region.seam.inset[index];
          const color=region.seam.paper?.[index];
          ctx.fillStyle=color?"rgb("+color.join(",")+")":"#fff";
          ctx.fillRect(pad,y,c.width-2*pad,1);
        }
      }
      ctx.fillStyle=region.seam.foreground||"#171717";
      const center=height/2-(lower?upper:0);
      lines.forEach((line,i)=>ctx.fillText(line,c.width/2,center+(i-(lines.length-1)/2)*step));
      return c;
    }
    return null;
  }

  // The publisher bridge caps each PNG. Scale oversized repairs from the full
  // resolution canvas while keeping the original placement and aspect ratio.
  function encodePatch(canvas,img,box){
    if(!canvas)return null;
    let data=canvas.toDataURL("image/png").slice(22);
    if(data.length>148000){
      const smaller=document.createElement("canvas");
      for(const scale of [.8,.6,.45]){
        smaller.width=Math.max(1,Math.round(canvas.width*scale));
        smaller.height=Math.max(1,Math.round(canvas.height*scale));
        smaller.getContext("2d").drawImage(canvas,0,0,smaller.width,smaller.height);
        data=smaller.toDataURL("image/png").slice(22);
        if(data.length<=148000)break;
      }
    }
    return data&&data.length<=148000?{box,data,width:img.naturalWidth,height:img.naturalHeight}:null;
  }
  function artwork(img,region,others,publisher=false){
    if(!FerryDialogue.needsLettering(region))return null;
    const layer=region.seam?null:inspect(img,region,others);
    if(!region.seam&&!layer)return null;
    const canvas=region.seam?seamCanvas(img,region):letteredCanvas(img,layer,region.translated.trim());
    if(canvas&&publisher)backing(canvas.getContext("2d"),img,layer,layer?.frame,true);
    return canvas?{canvas,box:layer?.frame||region.box}:null;
  }
  function patch(img,region,others){
    const repair=artwork(img,region,others,true);
    return repair&&encodePatch(repair.canvas,img,repair.box);
  }
  function letteredCanvas(img,layer,text){
    const [x,y,w,h]=layer.frame,W=img.naturalWidth,H=img.naturalHeight;
    const [textLeft,textTop,textWidth,textHeight]=layer.textFrame||layer.frame;
    const left=layer.leftEdge==null?null:Math.max(0,Math.round((layer.leftEdge-textLeft)*W));
    const middle=(textLeft-x+textWidth/2)*W;
    const center=(textTop-y+textHeight/2)*H;
    const c=document.createElement("canvas");c.width=Math.round(w*W);c.height=Math.round(h*H);
    try{
      const ctx=c.getContext("2d"),image=ctx.createImageData(layer.w,layer.h);
      ctx.textAlign="center";ctx.textBaseline="middle";ctx.fillStyle=layer.foreground;
      if(/[\u0590-\u08ff]/u.test(text))ctx.direction="rtl";
      if(layer.effect&&!layer.darkTitle){
        if(layer.effect==="illustrated")return FerryEffects.paint(c,ctx,layer,text);
        if(layer.effect==="tilted")return FerryTilt.paint(c,ctx,layer,text);
        const glow=layer.effect==="glow",title=layer.effect==="title";
        const tilt=glow?-.26:layer.effect==="pink"?-.16:layer.effect==="rose"?.28:title?-.08:-.045;
        const width=c.width*.90,height=c.height*.86;
        let size=Math.floor(Math.min(height*.9,width*.52));
        do{
          ctx.font="italic 800 "+size+"px system-ui, sans-serif";
          if(ctx.measureText(text).width<=width)break;
        }while(--size>=5);
        if(size<5)return null;
        image.data.set(layer.rgba);ctx.putImageData(image,0,0);
        ctx.translate(c.width/2,center);ctx.rotate(tilt);
        if(layer.gradient){
          const gradient=ctx.createLinearGradient(0,-size*.42,0,size*.38);
          gradient.addColorStop(0,layer.gradient[0]);gradient.addColorStop(1,layer.gradient[1]);
          ctx.fillStyle=gradient;
        }
        if(glow){ctx.shadowBlur=Math.max(4,size*.25);ctx.shadowColor="#00eaff";}
        if(layer.effect==="rose"||layer.effect==="red"){
          ctx.lineWidth=Math.max(1,size*.04);ctx.strokeStyle=layer.effect==="red"?"#ffdccc":layer.foreground;
          ctx.strokeText(text,0,0);
          if(layer.effect==="rose")ctx.fillStyle="#fff6f1";
        }
        ctx.fillText(text,0,0);
        if(glow)ctx.fillText(text,0,0);
        return c;
      }
      const scale=layer.darkTitle?.13:(layer.burst||layer.tint)?.115:.056;
      // Short, narrow images can contain full-size dialogue. Keep its
      // measured print cap when it fits inside the verified text frame.
      const pageCap=layer.style?.display?Math.round(W*.26):Math.max(12,Math.round(W*scale));
      const max=Math.min(layer.style?.cap||100,Math.floor(c.height*.80),
        layer.style&&!layer.effect&&!layer.tint&&!layer.textured?Math.max(pageCap,32):pageCap);
      // Narrow replies can contain a single long inflected word. Use the
      // actual printable width as well as the page scale for the lower bound.
      const available=Math.round(textWidth*W)-(left||0)-5-2*layer.inset-(layer.style?.italic?Math.ceil(max*.18):0);
      const min=Math.max(5,Math.min(max,Math.ceil(W*.013),Math.floor(textHeight*H*.52),Math.floor(available/9)));
      const layout=fitLines(ctx,text,available,Math.round(textHeight*H)-4,min,max,layer.darkTitle,layer.style);
      if(layout){
        const {lines,size,step:lineHeight}=layout;
        image.data.set(layer.rgba);
        ctx.putImageData(image,Math.round((layer.box[0]-x)*W),Math.round((layer.box[1]-y)*H));
        if(layer.textured){ctx.shadowBlur=Math.max(2,size*.12);ctx.shadowColor="rgba(38,20,12,.8)";}
        else if(layer.style?.shadow&&size>=12){
          ctx.shadowOffsetX=size*.055;ctx.shadowOffsetY=size*.08;
          ctx.shadowBlur=size*.065;ctx.shadowColor="rgba(29,23,42,.4)";
        }
        if(layer.tint){
          const gradient=ctx.createLinearGradient(0,0,0,c.height);
          gradient.addColorStop(0,layer.tint[0]);gradient.addColorStop(1,layer.tint[1]);
          ctx.fillStyle=gradient;
          ctx.lineWidth=Math.max(2,size*.12);ctx.lineJoin="round";ctx.strokeStyle="#fff";
        }
        const alignLeft=left!==null&&ctx.direction!=="rtl";
        if(alignLeft)ctx.textAlign="left";
        const anchor=alignLeft?(textLeft-x)*W+left+layer.inset+2:middle;
        lines.forEach((line,i)=>{
          const y=center+(i-(lines.length-1)/2)*lineHeight;
          if(layer.tint&&!layer.darkTitle)ctx.strokeText(line,anchor,y);
          ctx.fillText(line,anchor,y);
        });
        return c;
      }
    }catch{return null;}
    return null;
  }

  function overlay(img,region,others){
    if(region.seam)return null;
    const layer=inspect(img,region,others);
    if(!layer?.flat||layer.effect)return null;
    const background=hexColor(layer.background);
    const foreground=layer.foreground.startsWith("#")?layer.foreground:luminance(layer.background)>=143?"#171717":"#fff";
    return {box:layer.box,background,foreground};
  }
  const position=([x,y,w,h])=>({left:x*100+"%",top:y*100+"%",width:w*100+"%",height:h*100+"%"});
  function fitText(el,layer,width){
    const [x,y,w,h]=layer.textFrame||layer.frame,inset=layer.inset/width;
    const box=[x+inset,y,w-2*inset,h],color=layer.foreground;
    Object.assign(el.style,position(box),{color,visibility:"hidden",fontWeight:layer.style?.weight||680,
      fontStyle:layer.style?.italic?"italic":"normal"});
    el.hidden=false;
    const W=el.clientWidth,H=el.clientHeight;
    // A scroll measurement forces layout. Search the size range instead
    // of forcing a separate layout for every intervening pixel.
    const cap=layer.style?Math.max(12,Math.round(layer.style.cap*W/(box[2]*width))):Infinity;
    // Display type can be much larger than 32 CSS pixels when a narrow
    // webtoon strip fills a desktop reader. Respect the measured ink size
    // at this zoom and shrink to fit the translated words and line count.
    let fits=0,lo=5,hi=Math.min(layer.style?.display?cap:layer.burst?80:32,cap,Math.floor(H/1.12),Math.floor(W));
    while(lo<=hi){
      const px=(lo+hi)>>1;
      el.style.fontSize=px+"px";
      if(el.scrollHeight<=H&&el.scrollWidth<=W){fits=px;lo=px+1;}
      else hi=px-1;
    }
    if(fits)el.style.fontSize=fits+"px";
    el.style.textShadow=fits>=12&&layer.style?.shadow?".055em .08em .065em rgba(29,23,42,.4)":"none";
    el.hidden=!fits;el.style.visibility="";
    return !!fits;
  }

  // CSS can downsample the image and the transparent stroke mask on
  // slightly different pixel grids. At phone widths this lets the source
  // peek through the antialiased edge even when every ink pixel is covered.
  // Composite the verified flat crop at native resolution first. Do not
  // extend it into the larger text frame or change PDF artwork alpha.
  function backing(ctx,img,layer,frame,publisher=false){
    if(!(layer?.flat||layer?.pastel)||layer.reserve||layer.effect||layer.tint)return;
    const W=img.naturalWidth,H=img.naturalHeight;
    const left=Math.round(layer.box[0]*W),top=Math.round(layer.box[1]*H);
    const x=left-Math.round(frame[0]*W),y=top-Math.round(frame[1]*H);
    ctx.save();
    ctx.globalCompositeOperation="destination-over";
    if(layer.pastel){
      // Only back the verified lettering runs. Their padded crop can
      // contain the edge of the balloon and ordinary colored artwork.
      ctx.beginPath();
      for(const [l,t,w,h] of layer.pastel)ctx.rect(x+Math.floor(l)-2,y+Math.floor(t)-2,Math.ceil(w)+5,Math.ceil(h)+5);
      ctx.clip();
      ctx.drawImage(img,left,top,layer.w,layer.h,x,y,layer.w,layer.h);
    }else if(publisher){
      // Reusing the verified paper color compresses better than sending
      // the source crop through the size-limited native bridge.
      ctx.fillStyle=hexColor(layer.background);
      ctx.fillRect(x,y,layer.w,layer.h);
    }else ctx.drawImage(img,left,top,layer.w,layer.h,x,y,layer.w,layer.h);
    ctx.restore();
  }
  function fit(el,regions){
    const region=regions[Number(el.dataset.line)],art=el.parentElement,img=art.querySelector("img");
    const mask=art.querySelector('canvas[data-ink-line="'+el.dataset.line+'"]');
    if(!mask)return;
    el.hidden=true;mask.hidden=true;
    if(!img?.complete||!img.naturalWidth||!region?.translated?.trim())return;
    const text=region.translated.trim();
    if(!FerryDialogue.needsLettering(region))return;
    const layer=region.seam?null:inspect(img,region,regions);
    if(!region.seam&&!layer)return;
    // At phone widths browser rounding can cost a complete line. Typeset
    // the same patch as the native reader at the original image resolution.
    if(region.seam||region.leftAligned||layer.printedColour||layer.effect||layer.tint||layer.textured||!fitText(el,layer,img.naturalWidth)){
      const saved=painted.get(mask);
      // Both strips must use the same font cap as adjacent single-panel
      // dialogue even when a desktop reader enlarges the source image.
      const maxSize=region.seam?Math.min(100,Math.floor(32*img.naturalWidth/Math.max(1,img.clientWidth))):100;
      if(saved?.text!==text||saved?.src!==img.src||saved.layer!==layer||saved.maxSize!==maxSize){
        const canvas=region.seam?seamCanvas(img,region,maxSize):letteredCanvas(img,layer,text);
        if(!canvas)return;
        mask.width=canvas.width;mask.height=canvas.height;
        const ctx=mask.getContext("2d");
        ctx.drawImage(canvas,0,0);
        backing(ctx,img,layer,layer?.frame);
        painted.set(mask,{text,src:img.src,layer,maxSize});
      }
      const box=position(layer?.frame||region.box);
      Object.assign(mask.style,box);mask.hidden=false;
      Object.assign(el.style,box,{color:"transparent",fontSize:"0px",textShadow:"none"});el.hidden=false;
      return;
    }
    if(painted.get(mask)!==layer){
      try{
        mask.width=layer.w;mask.height=layer.h;
        const ctx=mask.getContext("2d"),image=ctx.createImageData(layer.w,layer.h);
        image.data.set(layer.rgba);ctx.putImageData(image,0,0);
        backing(ctx,img,layer,layer.box);
        painted.set(mask,layer);
      }catch{return;}
    }
    Object.assign(mask.style,position(layer.box));mask.hidden=false;
  }
  return {candidate,flatColor:fillColor,repair,inspect,fit,patch,artwork,overlay,panelRegions,seamFrame,printedSeam,effectSeam};
})();
