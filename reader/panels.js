/* Find groups of glyphs surrounded by uniform light or dark backgrounds before asking OCR to read them. */
const FerryPanels = (() => {
  // Long webtoons often include entire tiles of solid colour or a vertical
  // gradient. Only skip an image when every complete row is constant; a
  // sampled check could miss a tiny word or a narrow punctuation stroke.
  function hasContent(pixels,width,height){
    const data=new Uint32Array(pixels.buffer,pixels.byteOffset,width*height);
    for(let i=0;i<data.length;i+=width){
      const first=data[i];
      for(let j=i+1;j<i+width;j++)if(data[j]!==first)return true;
    }
    return false;
  }
  // Only the narrow rings around plausible glyphs and the shortlisted
  // balloons need paper counts. One byte carries both paper masks, instead
  // of building two full-page 32-bit summed-area tables for each polarity.
  function components(pixels,width,height,inverted,short,whitePaper,comic,glowing){
    const tinted=(short||comic)&&!inverted;
    const limit=short&&tinted?132:comic?146:168;
    const paperLimit=glowing?210:62,whiteLimit=whitePaper?242:201;
    const mask=new Uint8Array(width*height),dark=new Uint8Array(mask.length);
    for(let j=0,i=0;j<dark.length;j++,i+=4){
      if(pixels[i+3]<248)continue;
      const r=pixels[i],g=pixels[i+1],b=pixels[i+2],raw=(77*r+150*g+29*b)>>8;
      if(inverted){
        if(glowing?raw>=224&&Math.min(r,g,b)>=201:255-raw<limit)dark[j]=1;
        if(raw<=paperLimit)mask[j]=1;
      }else{
        const low=Math.min(r,g,b);
        if(raw<limit&&(!whitePaper&&!comic||Math.max(r,g,b)-low<48))dark[j]=1;
        mask[j]=(raw>=226&&low>=whiteLimit?1:0)|(tinted&&raw>=144&&low>=118?2:0);
      }
    }
    // Flood horizontal runs, not individual pixels. Large regions of paper
    // are a single component in the opposite polarity; a pixel queue used
    // to reserve another four bytes per pixel on every scan and retry.
    const boxes=[],runs=[];
    for (let i = 0; i < dark.length; i++) {
      if (!dark[i]) continue;
      let l = width, r = 0, t = height, b = 0, end = 0;
      const start = Math.floor(i / width), column = i - start * width;
      runs.push(start, column, column + 1);
      while (runs.length) {
        const stop=runs.pop(), first=runs.pop(), y=runs.pop(), offset=y*width;
        for(let x=first;x<stop;){
          if(!dark[offset+x]){x++;continue;}
          let left=x;
          while(left>0&&dark[offset+left-1])left--;
          while(x<width&&dark[offset+x])x++;
          dark.fill(0,offset+left,offset+x);
          end+=x-left;
          l=Math.min(l,left);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y+1);
          // Expand by one at both ends to retain diagonal connections.
          const a=Math.max(0,left-1), d=Math.min(width,x+1);
          if(y)runs.push(y-1,a,d);
          if(y+1<height)runs.push(y+1,a,d);
        }
      }
      // These exclusions hold for both horizontal and vertical projections.
      if(l>=2&&t>=2&&r<=width-2&&b<=height-2&&r-l>=2&&b-t>=2&&end>=(r-l)*(b-t)*.1&&
        (r-l>=5||b-t>=(whitePaper?3:5)))boxes.push(l,t,r,b,end);
    }
    return {mask,boxes};
  }
  function spots(pixels, width, height, inverted=false, short=false, allowBrief=short, whitePaper=false, comic=false,
    {glowing=false,isolated=false,transpose=false,source}={}) {
    if(width<36||height<25)return [];
    const stride=transpose?height:width;
    const {mask,boxes}=source||components(pixels,stride,transpose?width:height,inverted,short,whitePaper,comic,glowing);
    const glyphs=[],paper=1,tinted=(short||comic)&&!inverted?2:0;
    function count(bit,l,t,r,b){
      let total=0;
      for(let y=t;y<b;y++){
        const end=y*stride+r;
        for(let i=y*stride+l;i<end;i++)if(mask[i]&bit)total++;
      }
      return total;
    }
    const paperCount=transpose?(bit,l,t,r,b)=>count(bit,t,l,b,r):count;
    function borderCount(bit,l,t,r,b,x,y,a,d){
      return paperCount(bit,l,t,r,y)+paperCount(bit,l,d,r,b)+paperCount(bit,l,y,x,d)+paperCount(bit,a,y,r,d);
    }
    const tallest=Math.min(115,width*(short?.23:.15),height*(short?.52:.39));
    const smallest=whitePaper?3:Math.max(5,Math.floor(width*.006));
    const horizontal=transpose?1:0,vertical=1-horizontal;
    for(let i=0;i<boxes.length;i+=5){
      const l=boxes[i+horizontal],t=boxes[i+vertical];
      const r=boxes[i+2+horizontal],b=boxes[i+2+vertical],end=boxes[i+4];
      const w = r - l, h = b - t, margin = Math.max(2, Math.min(6, Math.round(h * .16)));
      if (l < margin || t < margin || r + margin > width || b + margin > height ||
          h < smallest || h > tallest || w < 2 || w > 3.9 * h || end < w * h * .1) continue;
      const ring = (w + 2 * margin) * (h + 2 * margin) - w * h;
      const ringCount=plane=>borderCount(plane,l-margin,t-margin,r+margin,b+margin,l,t,r,b);
      const clear = ringCount(paper) / ring;
      const soft = clear < .59;
      const dot=short&&w>=h*.78&&w<=h*1.22&&end>=w*h*.63&&h<=width*.02&&
        !paperCount(paper,Math.floor((l+r)/2)-1,Math.floor((t+b)/2)-1,Math.floor((l+r)/2)+1,Math.floor((t+b)/2)+1);
      if (!soft || tinted && ringCount(tinted) / ring >= .76) glyphs.push({l, r, t, b, h, soft, dot});
    }
    // Break horizontal rows at larger gaps. Letters in different balloons should not share a row.
    const rows = [];
    for (const g of glyphs.sort((a, b) => (a.t + a.b) - (b.t + b.b) || a.l - b.l)) {
      const y = (g.t + g.b) / 2;
      let row = rows.find(item => Math.abs(item.mid - y) <= .46 * Math.max(item.unit, g.h) &&
        Math.max(item.unit, g.h) / Math.min(item.unit, g.h) < 2.6);
      if (!row) { row = {mid:y, unit:g.h, letters:[]}; rows.push(row); }
      row.letters.push(g);
      row.mid += (y - row.mid) / row.letters.length;
      row.unit += (g.h - row.unit) / row.letters.length;
    }
    const lines = [],singles=[];
    for (const row of rows) {
      let next;
      for (const g of row.letters.sort((a, b) => a.l - b.l)) {
        if (next && g.l - next.r > Math.max(7, row.unit * (comic ? 1.7 : short ? 1.55 : 1.28))) { add(next); next = null; }
        if (!next) next = {...g, letters:1, unit:row.unit};
        else {
          next.r = Math.max(next.r, g.r);
          next.t = Math.min(next.t, g.t);
          next.b = Math.max(next.b, g.b);
          next.soft ||= g.soft;
          next.dot &&= g.dot;
          next.letters++;
        }
      }
      if (next) add(next);
    }
    function add(line) {
      // At thumbnail resolution an i/í following a capital can be a
      // one-pixel stem and a detached dot. Neither piece qualifies as a
      // component. Require both and a clean paper ring around the pair.
      if(isolated===true&&!inverted&&!line.soft&&line.letters===1&&line.h>=6&&line.h<=10&&
        line.r-line.l>=4&&line.l>=4&&line.t>=5&&line.b<=height-4&&line.r+8<width){
        const dark=(x,y)=>pixels[(y*width+x)*4+1]<142;
        for(let x=line.r+1;x<=line.r+3;x++){
          let start=line.b;
          while(start>line.t&&dark(x,start-1))start--;
          if(line.b-start<line.h*.5||start<=line.t+1)continue;
          let dot=start-2;
          while(dot>=line.t-1&&!dark(x,dot)&&!dark(x+1,dot))dot--;
          if(dot<line.t-1)continue;
          const l=line.l,r=x+2,t=Math.min(line.t,dot),b=line.b;
          const ring=(r-l+8)*(b-t+8)-(r-l)*(b-t);
          if(borderCount(paper,l-4,t-4,r+4,b+4,l,t,r,b)<ring*.96)continue;
          lines.push({...line,r,t,letters:2});
          return;
        }
      }
      if (line.letters >= (allowBrief?2:3) && line.r - line.l >= Math.max(allowBrief?10:18, line.unit * (allowBrief?1.15:1.65))) lines.push(line);
      else if(isolated&&!line.soft&&line.unit>=(isolated===true&&!inverted?6:8)&&line.r-line.l>=line.unit*.55)singles.push(line);
    }
    if (short||whitePaper||comic) {
      // Hangul syllables and trailing punctuation may occupy different component rows.
      // Include them in the crop when their ink lies beside a lettering baseline.
      for (const line of lines) {
        if(whitePaper||glowing){
          const height=line.b-line.t;
          const dots=glyphs.filter(g=>g.r<line.l&&line.l-g.l<height*2&&g.t>line.t+height*.55&&g.b<=line.b+1&&
            g.h<height*.26&&g.r-g.l<height*.3);
          if(dots.length===3){
            line.l=Math.min(...dots.map(g=>g.l));
            if(glowing&&Math.max(...dots.map(g=>g.b))-Math.min(...dots.map(g=>g.b))<height*.09){
              line.ellipsisEnd=Math.max(...dots.map(g=>g.r));
            }
          }
        }
        for (const g of glyphs) {
          if (g.h >= line.unit * .72 || g.t < line.t || g.b > line.b) continue;
          if (g.r < line.l || g.l > line.r + line.unit * 1.5) continue;
          line.r = Math.max(line.r, g.r);
        }
      }
    }
    const groups = [];
    for (const line of lines.sort((a, b) => a.t - b.t || a.l - b.l)) {
      const match = groups.find(g => {
        const below = line.t - g.b;
        const overlap = Math.min(line.r, g.r) - Math.max(line.l, g.l);
        const unit=whitePaper?Math.max(line.h,g.lines.at(-1).h):Math.max(g.unit,line.unit);
        return below >= -line.unit * .34 && below <= unit*(whitePaper?1.04:.86) &&
          overlap >= Math.min(line.r - line.l, g.r - g.l) * .48 &&
          Math.max(g.unit, line.unit) / Math.min(g.unit, line.unit) <= 2;
      });
      if (!match) groups.push({...line, lines:[line]});
      else {
        match.l = Math.min(match.l, line.l);
        match.r = Math.max(match.r, line.r);
        match.b = Math.max(match.b, line.b);
        match.soft ||= line.soft;
        match.letters += line.letters;
        match.lines.push(line);
      }
    }
    const outside = groups.filter(a => !groups.some(b => a !== b && b.letters > a.letters &&
      a.l >= b.l-2 && a.r <= b.r+2 && a.t >= b.t-2 && a.b <= b.b+b.unit*.2));
    const found=outside
      // A line of solid dots is a silent pause. Keep it on the page
      // without sending a row of punctuation back through OCR on retry.
      .filter(g => !(g.lines.length===1 && g.dot && g.letters>=3 && g.b-g.t<=g.unit*1.25))
      .filter(g => g.letters >= (allowBrief?2:4) && (g.lines.length > 1 || g.r - g.l >= g.unit * (allowBrief?1.15:2.4)))
      .sort((a,b) => b.letters - a.letters).slice(0,14)
      .sort((a,b) => a.t-b.t || a.l-b.l).map(g => {
        const pad = Math.max(5, Math.round(g.unit*(g.soft?.55:.24)));
        const l = Math.max(0, g.l-pad), t = Math.max(0, g.t-pad);
        const r = Math.min(width, g.r+pad), b = Math.min(height, g.b+pad);
        const lines=g.lines.map(({l,t,r,b})=>[l,t,r-l,b-t]);
        const surface=g.soft&&tinted?tinted:paper;
        const surround=borderCount(surface,l,t,r,b,g.l,g.t,g.r,g.b);
        const border=(r-l)*(b-t)-(g.r-g.l)*(g.b-g.t);
        return {rect:[l,t,r-l,b-t],rows:lines.length,lines,letters:g.letters,inverted,soft:g.soft,
          ...(lines.length===1&&g.ellipsisEnd?{ellipsisLeft:g.l,ellipsisEnd:g.ellipsisEnd}:{}),
          clearMargin:surround>=border*.85};
      });
    // A standalone hanzi or a very small reply can be only one connected
    // component. Require clear paper on all four sides; a partial stroke or
    // a fragment of a larger line never qualifies as a separate crop.
    for(const {l,t,r,b} of singles){
      if(found.length>=14)break;
      const w=r-l,h=b-t,pad=Math.max(4,Math.round(h*.38));
      // On very small CJK type two ideographs may touch at a single pixel.
      // Keep that compact pair when it is on completely clear paper.
      const tinyLatin=isolated===true&&!inverted&&h>=6&&h<=10;
      const maxAspect=isolated==="cjk"&&h<=16?2.45:tinyLatin?1.95:1.65;
      if(l<pad||t<pad||r+pad>width||b+pad>height||w<7||w>h*maxAspect||h>96)continue;
      const inside=paperCount(paper,l,t,r,b);
      if(inside>w*h*.82)continue;
      if(inside<w*h*.21){
        // Two bold stems can nearly touch at thumbnail resolution.
        // Require both edges, a light valley, and the clean outer ring.
        if(!tinyLatin||h>9||inside<w*h*.12||w<h||w>h*1.6)continue;
        let left=false,right=false,valley=false;
        for(let x=l;x<r;x++){
          let dark=0;
          for(let y=t;y<b;y++)if(pixels[(y*width+x)*4+1]<115)dark++;
          if(dark===h&&x<l+w*.33)left=true;
          if(dark===h&&x>=r-w*.33)right=true;
          if(left&&!right&&dark<=h*.5)valley=true;
        }
        if(!left||!right||!valley)continue;
      }
      const around=borderCount(paper,l-pad,t-pad,r+pad,b+pad,l,t,r,b);
      if(around<((w+pad*2)*(h+pad*2)-w*h)*(tinyLatin?.96:.97))continue;
      if(found.some(s=>s.lines.some(([x,y,a,d])=>l<x+a&&r>x&&t<y+d&&b>y)))continue;
      found.push({rect:[l-pad,t-pad,w+2*pad,h+2*pad],lines:[[l,t,w,h]],rows:1,
        letters:1,inverted,soft:false,clearMargin:true,isolated:true});
    }
    return found;
  }

  // A column detector may split at a single connected ideograph, or miss
  // the flat stroke 一 altogether. Only extend a regular upright column
  // when the next glyph fits its measured pitch with clear margins.
  function extendColumn(cells,unit,pixels,width,inverted){
    if(cells.length<2)return;
    const first=cells[0],last=cells.at(-1),center=c=>(c.t+c.b)/2;
    const pitch=(center(last)-center(first))/(cells.length-1);
    if(pitch<unit*1.06||pitch>unit*1.8||
      cells.some((c,i)=>Math.abs(center(c)-center(first)-pitch*i)>unit*.18))return;
    const x=(first.r+first.l)/2,height=pixels.length/(width*4);
    const left=Math.round(x-unit*.62),right=Math.round(x+unit*.62);
    if(left<1||right>=width)return;
    for(const direction of [1,-1]){
      const start=center(direction===1?last:first);
      const more=[];
      for(let i=1;i<=8;i++){
        const mid=start+direction*i*pitch,top=Math.round(mid-pitch/2),bottom=Math.round(mid+pitch/2);
        if(top<0||bottom>height)break;
        const cell={l:right,t:bottom,r:left,b:top};
        for(let y=top;y<bottom;y++)for(let col=left;col<right;col++){
          const p=(y*width+col)*4;
          const light=(77*pixels[p]+150*pixels[p+1]+29*pixels[p+2])>>8;
          if(inverted?light<125:light>150)continue;
          cell.l=Math.min(cell.l,col);cell.r=Math.max(cell.r,col+1);
          cell.t=Math.min(cell.t,y);cell.b=y+1;
        }
        const w=cell.r-cell.l,h=cell.b-cell.t;
        if(cell.t===top||cell.b===bottom||cell.l===left||cell.r===right||
          w<unit*.55||h>unit*1.25||Math.abs(center(cell)-mid)>unit*.17||
          (h<unit*.55&&!(h<unit*.2&&w>unit*.7)))break;
        more.push(cell);
      }
      while(more.length&&more.at(-1).b-more.at(-1).t<unit*.55)more.pop();
      if(direction===1)cells.push(...more);else cells.unshift(...more.reverse());
    }
  }

  // Vertical manga lettering uses upright glyphs. Reflow the columns in reading
  // order for the same horizontal recognizer, retaining one source ink box.
  function verticalSpot(pixels,width,spot){
    const [top,left,h,w]=spot.rect,unit=Math.max(...spot.lines.map(line=>line[3]));
    if(!spot.clearMargin||spot.soft||h<w*1.35||h<unit*2)return;
    const cells=[];
    for(const [,x,,cw] of spot.lines.slice().reverse()){
      let cell;
      const start=Math.max(left,x-2),end=Math.min(left+w,x+cw+2);
      for(let y=top;y<top+h;y++){
        let l=end,r=start;
        for(let col=start;col<end;col++){
          const i=(y*width+col)*4;
          const light=(77*pixels[i]+150*pixels[i+1]+29*pixels[i+2])>>8;
          if(spot.inverted?light<125:light>150)continue;
          l=Math.min(l,col);r=col+1;
        }
        if(l>=r)continue;
        // A kana such as こ may have two separated strokes within one cell.
        if(!cell||y-cell.b>=Math.max(2,cw*.14)&&(y-cell.t>unit*.8||y-cell.b>unit*.55)){
          cell={l,r,t:y,b:y+1};
          cells.push(cell);
        }else{
          cell.l=Math.min(cell.l,l);cell.r=Math.max(cell.r,r);cell.b=y+1;
        }
      }
    }
    const full=cells.filter(c=>c.b-c.t>unit*.46&&c.r-c.l>unit*.43);
    // Two upright characters can be a whole reply. Two widely spaced
    // strokes or a broken punctuation mark are not a second column.
    const pair=cells.length===2&&full.length===2&&spot.lines.length===1&&
      cells.every(c=>c.b-c.t>=unit*.68&&c.r-c.l>=unit*.64)&&
      cells[1].t-cells[0].b<=unit*.75;
    if(!pair&&(h<unit*3.2||full.length<3)||full.length<cells.length*.65||cells.some(c=>c.b-c.t>unit*1.45))return;
    if(spot.lines.length===1)extendColumn(cells,unit,pixels,width,spot.inverted);
    const side=Math.max(...cells.map(c=>Math.max(c.r-c.l,c.b-c.t)))+3;
    const rowWidth=side*cells.length;
    if(rowWidth>2300)return;
    const row=new Uint8ClampedArray(rowWidth*side*4).fill(spot.inverted?0:255);
    for(const [index,c] of cells.entries()){
      const dx=index*side+Math.floor((side-c.r+c.l)/2);
      const thin=c.b-c.t<side*.2&&c.r-c.l>side*.65;
      const dy=c.b-c.t<side*.7&&!thin?side-(c.b-c.t)-2:Math.floor((side-c.b+c.t)/2);
      for(let y=c.t;y<c.b;y++){
        const from=(y*width+c.l)*4;
        row.set(pixels.subarray(from,from+(c.r-c.l)*4),((dy+y-c.t)*rowWidth+dx)*4);
      }
    }
    const x=Math.min(...cells.map(c=>c.l)),y=Math.min(...cells.map(c=>c.t));
    const rect=[x,y,Math.max(...cells.map(c=>c.r))-x,Math.max(...cells.map(c=>c.b))-y];
    return {rect,lines:[rect],letters:cells.length,rows:1,inverted:spot.inverted,clearMargin:true,
      reflow:{pixels:row,width:rowWidth,height:side}};
  }
  function verticalColumns(pixels,height,width,inverted,source){
    const groups=[];
    for(const spot of spots(pixels,height,width,inverted,true,true,false,false,{transpose:true,source})){
      if(!spot.clearMargin||spot.soft)continue;
      const [y,x,h,w]=spot.rect,prior=groups.at(-1);
      if(prior){
        const [top,left,span,extent]=prior.rect;
        const gap=x-left-extent,overlap=Math.min(y+h,top+span)-Math.max(y,top);
        const unit=spot.lines[0][3];
        if(gap>=0&&gap<unit*.6&&overlap>.6*Math.min(h,span)&&Math.max(h,span)>unit*3.2){
          const start=Math.min(y,top);
          prior.rect=[start,left,Math.max(y+h,top+span)-start,x+w-left];
          prior.lines.push(...spot.lines);
          continue;
        }
      }
      groups.push(spot);
    }
    return groups;
  }

  function cjkBaselines(rows,pixels,width,height){
    // Radicals can be large enough to look like shorter, independent
    // words. Ignore fully enclosed fragments. Rejoin overlapping halves
    // of the same line and bridge a single thin horizontal glyph (一)
    // only when there is no intervening ink from another balloon.
    const keep=rows.filter(s=>!rows.some(r=>r!==s&&(!s.clearMargin||r.inverted===s.inverted)&&r.clearMargin&&
      r.rect[2]>s.rect[2]*1.65&&s.lines.every(a=>r.lines.some(b=>FerryDialogue.coverage(a,b)>.86))));
    const result=[];
    for(const s of keep.sort((a,b)=>a.rect[0]-b.rect[0])){
      if(s.rows!==1){result.push(s);continue;}
      const [x,y,w,h]=s.lines[0];
      const prior=result.find(r=>{
        if(r.inverted!==s.inverted||r.rows!==1||!r.clearMargin&&!s.clearMargin)return false;
        const [l,t,a,b]=r.lines[0];
        const overlap=Math.min(x+w,l+a)-Math.max(x,l),dy=Math.min(t+b,y+h)-Math.max(t,y);
        if(overlap>Math.max(a,w)*.82&&dy>.2*Math.min(b,h)&&dy<.85*Math.min(b,h)){
          return Math.max(w,a)>1.3*(h+b-dy);
        }
        const unit=Math.max(b,h),gap=x-l-a;
        if(gap<unit*.75||gap>unit*1.6||Math.abs(y+h/2-t-b/2)>unit*.2||Math.min(b,h)<unit*.72)return false;
        let hits=0,rows=0;
        for(let cy=Math.min(t,y);cy<Math.max(t+b,y+h);cy++){
          let ink=0;
          for(let cx=l+a;cx<x;cx++){
            const value=pixels[(cy*width+cx)*4+1];
            if(s.inverted?value>130:value<130)ink++;
          }
          if(!ink)continue;
          if(Math.abs(cy-t-b/2)>unit*.25)return false;
          rows++;
          hits=Math.max(hits,ink);
        }
        return hits>=gap*.58&&rows<=unit*.26;
      });
      if(!prior){result.push(s);continue;}
      const [l,t,a,b]=prior.lines[0],left=Math.min(x,l),top=Math.min(y,t),right=Math.max(l+a,x+w),bottom=Math.max(t+b,y+h);
      const pad=Math.max(5,Math.round((bottom-top)*.22)),sx=Math.max(0,left-pad),sy=Math.max(0,top-pad);
      prior.lines=[[left,top,right-left,bottom-top]];
      prior.rect=[sx,sy,Math.min(width,right+pad)-sx,Math.min(height,bottom+pad)-sy];
      prior.letters+=s.letters;
      prior.clearMargin||=s.clearMargin;
    }
    return result;
  }

  function cjkSpots(pixels,width,height){
    // Two-character replies such as いや, 응, 不要 and 你好 are common
    // dialogue. Let the later language-aware OCR confidence check decide
    // whether these short crops are text.
    // Both white-on-dark passes use identical pixels and contrast limits.
    // Project the same connected components down the page without copying
    // and rescanning a transposed bitmap. Normal ink uses different limits.
    const reverse=components(pixels,width,height,true,false,false,false,false);
    const horizontal=[...spots(pixels,width,height,false,false,true,false,false,{isolated:"cjk"}),
      ...spots(pixels,width,height,true,false,true,false,false,{isolated:"cjk",source:reverse})];
    const proposals=[...verticalColumns(pixels,height,width,false),...verticalColumns(pixels,height,width,true,reverse)]
      .map(spot=>verticalSpot(pixels,width,spot)).filter(v=>v&&(v.letters>2||
        !horizontal.some(h=>h.rect[2]>v.rect[2]*2&&FerryDialogue.coverage(h.rect,v.rect)>.48)));
    const vertical=[];
    for(const v of proposals.sort((a,b)=>b.letters-a.letters)){
      if(!vertical.some(prior=>FerryDialogue.coverage(prior.rect,v.rect)>.7))vertical.push(v);
    }
    // A horizontal pass can read a few adjacent characters across columns.
    const keep=horizontal.filter(h=>!vertical.some(v=>FerryDialogue.coverage(h.rect,v.rect)>.48||
      h.lines.every(line=>FerryDialogue.coverage(line,v.rect)>.85)));
    const rows=cjkBaselines(keep,pixels,width,height).concat(vertical);
    return tintedCaptions(pixels,width,height,rows,true).sort((a,b)=>a.rect[1]-b.rect[1]||b.rect[0]-a.rect[0]);
  }

  // Semi-transparent speech bubbles on colour art can have no patch of
  // pure white. Look for dark strokes on pale coloured paper before a
  // focused pass, and replace only small fragments inside a complete crop.
  function tintedCaptions(pixels,width,height,existing,cjk=false){
    const step=Math.max(2,Math.floor(width/300)),d=step*2;
    const paper=i=>{
      const lo=Math.min(pixels[i],pixels[i+1],pixels[i+2]),hi=Math.max(pixels[i],pixels[i+1],pixels[i+2]);
      return lo>=123&&lo<220&&hi>=172&&hi-lo>=12;
    };
    let hits=0;
    for(let y=d;y<height-d&&hits<8;y+=step)for(let x=d;x<width-d;x+=step){
      const i=(y*width+x)*4;
      if(pixels[i+1]<110&&paper(i-4*d)&&paper(i+4*d))hits++;
    }
    if(hits<8)return existing;
    const extra=[];
    for(const s of spots(pixels,width,height,false,!cjk,true,!cjk,cjk)){
      if(!s.soft||!s.clearMargin||s.letters<4||s.rows>6||s.rows===1&&s.letters<5||
        !s.lines.some(([,,w,h])=>h>=8&&w>=h*(s.rows===1?3:2)))continue;
      if(existing.some(other=>(other.reflow||other.clearMargin&&other.letters>=s.letters*.8)&&
        FerryDialogue.coverage(s.rect,other.rect)>.6))continue;
      const [l,t,w,h]=s.rect,pad=Math.floor(Math.max(...s.lines.map(r=>r[3]))*.55);
      const x=Math.max(0,l-pad),y=Math.max(0,t-pad);
      extra.push({...s,rect:[x,y,Math.min(width,l+w+pad)-x,Math.min(height,t+h+pad)-y],cleanEdges:true,tintedSpeech:true});
    }
    return extra.length?existing.filter(s=>!extra.some(other=>FerryDialogue.coverage(s.rect,other.rect)>.5)).concat(extra):existing;
  }

  // White narration on textured midtones disappears in the normal
  // inverted pass, which treats the background and letters as one shape.
  // Require sampled white strokes with darker paper on both sides before
  // doing a separate pass; empty gutters and flat balloons are common.
  function paleCaptions(pixels,width,height,existing){
    const step=Math.max(3,Math.floor(width/220)),distance=step*3;
    let hits=0;
    const mid=i=>pixels[i+1]>67&&pixels[i+1]<206;
    for(let y=distance;y<height-distance&&hits<12;y+=step){
      for(let x=distance;x<width-distance;x+=step){
        const i=(y*width+x)*4;
        if(pixels[i+1]<230||pixels[i]<210||pixels[i+2]<210)continue;
        if(mid(i-distance*4)&&mid(i+distance*4)||mid(i-distance*width*4)&&mid(i+distance*width*4))hits++;
      }
    }
    if(hits<12)return [];
    return spots(pixels,width,height,true,true,true,false,false,{glowing:true})
      .filter(s=>s.clearMargin&&s.letters>=3&&s.lines.some(([,,w,h])=>h>=9&&w>2.25*h)&&
        !existing.some(other=>other.rect[2]>=s.rect[2]*.5&&FerryDialogue.coverage(s.rect,other.rect)>.5))
      .map(s=>{
        if(s.ellipsisEnd){
          const [l,t,w,h]=s.rect;
          s.rect=[s.ellipsisEnd+1,t,l+w-s.ellipsisEnd-1,h];
        }
        return {...s,glowing:true};
      });
  }

  function latinSpots(pixels, width, height, whitePaper=false, comic=false) {
    // Keep the normal contrast threshold for dark ink, even for two-letter replies.
    let candidates = [
      ...spots(pixels, width, height, false, false, true,whitePaper,comic,{isolated:true}),
      ...spots(pixels, width, height, true, true,true,false,false,{isolated:true})
    ].filter(s => s.clearMargin || !s.inverted && !s.soft && s.letters >= 4);
    const pale=paleCaptions(pixels,width,height,candidates);
    if(pale.length)candidates=candidates.filter(s=>!pale.some(other=>FerryDialogue.coverage(s.rect,other.rect)>.65)).concat(pale);
    if(!comic)candidates=tintedCaptions(pixels,width,height,candidates);
    if(comic){
      // Ellipses or a wide word space can split one printed baseline into
      // two crops. Reunite aligned fragments of a multiline balloon when
      // there is no intervening border; never bridge adjacent balloons.
      for(const part of candidates){
        if(part.inverted||part.soft||part.rows!==1||!part.clearMargin)continue;
        const [l,t,w,h]=part.lines[0];
        for(const block of candidates){
          if(block.inverted||block.rows<2||!block.clearMargin)continue;
          const row=block.lines.find(([x,y,a,b])=>Math.abs(t+h/2-y-b/2)<.22*b&&
            Math.abs(h-b)<.35*b&&Math.max(x-l-w,l-x-a)>=0&&Math.max(x-l-w,l-x-a)<b*1.3);
          if(!row)continue;
          const [x,y,a,b]=row;
          let border=false;
          for(let col=Math.min(x+a,l+w);col<Math.max(x,l);col++){
            let ink=0;
            for(let j=y;j<y+b;j++)if(pixels[(j*width+col)*4+1]<145)ink++;
            if(ink>b*.5){border=true;break;}
          }
          if(border)continue;
          const left=Math.min(l,x),top=Math.min(t,y);
          row.splice(0,4,left,top,Math.max(x+a,l+w)-left,Math.max(y+b,t+h)-top);
          const [bx,by,bw,bh]=block.rect,[px,py,pw,ph]=part.rect;
          const start=Math.min(bx,px),upper=Math.min(by,py);
          block.rect=[start,upper,Math.max(bx+bw,px+pw)-start,Math.max(by+bh,py+ph)-upper];
          block.letters+=part.letters;
          part.merged=true;
          break;
        }
      }
      candidates=candidates.filter(s=>!s.merged);
      for(const spot of candidates){
        if(spot.inverted)continue;
        const [x,y,w,h]=spot.rect;
        const pad=Math.ceil(spot.lines[0][3]*.45);
        const left=Math.max(x-pad,0);
        // A detached accent can otherwise touch the crop edge and be
        // cleared as part of the bubble rim before the OCR sees it.
        const top=Math.max(0,Math.min(y,spot.lines[0][1]-pad));
        spot.rect=[left,top,Math.min(width,x+w+pad)-left,h+y-top];
        spot.cleanEdges=true;
        spot.comic=true;
      }
      return candidates;
    }
    if(whitePaper){
      for(const spot of candidates){
        if(spot.inverted||spot.tintedSpeech||spot.lines.length!==1)continue;
        const [l,t,w,h]=spot.lines[0];
        for(const other of candidates){
          if(other===spot||other.inverted||other.merged)continue;
          const row=other.lines.find(([x,y,a,b])=>w<a&&t+h>y&&t<y+b&&
            Math.max(l-x-a,x-l-w)<b*1.6&&(h<b*.4||Math.abs(t+h/2-y-b/2)<b*.38));
          if(!row)continue;
          const [x,y,a,b]=row;
          const left=Math.min(x,l),top=Math.min(y,t);
          row.splice(0,4,left,top,Math.max(x+a,l+w)-left,Math.max(y+b,t+h)-top);
          spot.merged=true;
          break;
        }
      }
      return candidates.filter(s=>!s.merged&&s.lines.some(line=>line[3]>=6)).map(spot=>{
        if(spot.inverted||spot.tintedSpeech)return spot;
        const pad=Math.ceil(Math.max(...spot.lines.map(line=>line[3]))*.65);
        const l=Math.max(0,Math.min(...spot.lines.map(line=>line[0]))-pad);
        const t=Math.max(0,Math.min(...spot.lines.map(line=>line[1]))-pad);
        const r=Math.min(width,Math.max(...spot.lines.map(line=>line[0]+line[2]))+pad);
        const b=Math.min(height,Math.max(...spot.lines.map(line=>line[1]+line[3]))+pad);
        return {...spot,rect:[l,t,r-l,b-t],cleanEdges:true};
      });
    }
    for (const spot of candidates) {
      if (!spot.clearMargin || spot.rows !== 1||spot.tintedSpeech) continue;
      const [x,y,w,h] = spot.lines[0];
      // The leading dots in “…¿” can form their own baseline. Keep them out of the word crop.
      const dots = candidates.find(s => {
        const [a,b,c,d] = s.lines[0];
        return s.clearMargin && s.letters === 3 && s.rows === 1 && s.inverted === spot.inverted &&
          d < h*.24 && c < 1.2*h && c > 3*d && b >= y+h*.48 && b+d <= y+h && a+c <= x && x-a-c < h*.35;
      });
      if (dots) spot.ellipsisLeft = dots.lines[0][0];
      // Preserve inverted punctuation and detached accents in single-line balloons.
      const pad = Math.round(.75*h), gap = Math.round(.2*h);
      const left = dots ? dots.lines[0][0]+dots.lines[0][2]+1 : Math.max(0, x-pad);
      const top = Math.max(0, y-gap);
      spot.rect = [left, top, Math.min(width, x+w+pad)-left, Math.min(height, y+h+gap)-top];
    }
    return candidates;
  }

  // Rounded balloons can have dark artwork inside the corners of a rectangular
  // crop. Clear only ink connected to its outer edge on the OCR copy.
  function clearCorners(bytes,stride,start,width,height,protectedInk){
    const stack=[];
    function clear(x,y){
      const i=start+y*stride+x;
      if(bytes[i]>=222||protectedInk?.[y*width+x])return;
      bytes[i]=255;
      stack.push(y*width+x);
    }
    for(let x=0;x<width;x++){clear(x,0);clear(x,height-1);}
    for(let y=1;y<height-1;y++){clear(0,y);clear(width-1,y);}
    while(stack.length){
      const pixel=stack.pop(),x=pixel%width,y=Math.floor(pixel/width);
      if(x)clear(x-1,y);
      if(x<width-1)clear(x+1,y);
      if(y)clear(x,y-1);
      if(y<height-1)clear(x,y+1);
    }
  }

  // A thin oval can touch the first or last bold letter. Keep thick strokes
  // near a detected baseline when removing components that run off the crop.
  function boldInk(bytes,stride,start,spot){
    const [left,top,width,height]=spot.rect;
    const ink=new Uint8Array(width*height);
    for(const [x,y,w,h] of spot.lines){
      const d=Math.max(2,Math.min(4,Math.round(h*.1)));
      const first=Math.max(d,x-left-Math.floor(h*.78)),last=Math.min(width-d,x-left+w+Math.ceil(h*.4));
      for(let row=Math.max(d,y-top);row<Math.min(height-d,y-top+h);row++){
        for(let col=first;col<last;col++){
          const i=start+row*stride+col;
          if(bytes[i]>=120||bytes[i-d]>=120||bytes[i+d]>=120||bytes[i-stride*d]>=120||bytes[i+stride*d]>=120)continue;
          for(let offset=-d;offset<=d;offset+=d){
            const center=(row+offset)*width+col;
            ink[center-d]=ink[center]=ink[center+d]=1;
          }
        }
      }
    }
    return ink;
  }

  function straightenRows(bytes,stride,start,spot){
    const [left,top,width,height]=spot.rect;
    const row=new Uint8Array(width);
    let first=0;
    for(const [n,[x,y,w,h]] of spot.lines.entries()){
      const next=spot.lines[n+1];
      const end=next?Math.round((y+h+next[1])/2)-top:height;
      // Vertical stems give sharper column peaks when slanted letters are upright.
      function alignment(slope){
        const columns=new Uint16Array(width);
        let score=0;
        for(let j=first;j<end;j+=2){
          const shift=Math.round((j+top-y-h/2)*slope);
          for(let k=Math.max(0,-shift);k<Math.min(width,width-shift);k++){
            if(bytes[start+j*stride+k]<110)score+=++columns[k+shift];
          }
        }
        return score;
      }
      const slope=alignment(.34)>alignment(0)*1.02?.34:0;
      for(let j=first;j<end;j++){
        const offset=start+j*stride,shift=Math.round((j+top-y-h/2)*slope);
        row.set(bytes.subarray(offset,offset+width));
        bytes.fill(255,offset,offset+width);
        const from=Math.max(0,-shift,x-left-h),to=Math.min(width,width-shift,x-left+w+Math.ceil(h*1.25));
        for(let k=from;k<to;k++)if(row[k]<180)bytes[offset+k+shift]=row[k];
      }
      first=end;
    }
  }

  // Upscale only undersized baselines in the retry sheet. Interpolate
  // after de-skew and cleanup so the mask stays in original page pixels.
  function magnify(bytes,stride,start,w,h,zoom){
    const source=new Uint8Array(w*h);
    for(let y=0;y<h;y++)source.set(bytes.subarray(start+y*stride,start+y*stride+w),y*w);
    for(let y=0;y<h*zoom;y++){
      const v=Math.max(0,(y+.5)/zoom-.5),top=Math.floor(v),dy=v-top;
      const above=top*w,below=Math.min(h-1,top+1)*w;
      for(let x=0;x<w*zoom;x++){
        const u=Math.max(0,(x+.5)/zoom-.5),left=Math.floor(u),right=Math.min(w-1,left+1),dx=u-left;
        const a=source[above+left]*(1-dx)+source[above+right]*dx;
        const b=source[below+left]*(1-dx)+source[below+right]*dx;
        bytes[start+y*stride+x]=Math.round(a*(1-dy)+b*dy);
      }
    }
  }
  function sheet(pixels, width, height, regions, crop, enlarge=false) {
    if (!regions.length || !crop) {
      return {width,height,bytes:FerryRaster.pack(pixels,width,height)?.bytes||null, mapping:null};
    }
    const zooms=regions.map(s=>{
      if(enlarge&&s.fineZoom)return s.fineZoom;
      if(enlarge&&s.tintedSpeech&&s.rect[2]<=540&&Math.max(...s.lines.map(line=>line[3]))<=22)return 2;
      if(!enlarge||!s.clearMargin||s.rows!==1||s.soft)return 1;
      const h=s.reflow?.height||s.lines[0][3],w=s.reflow?.width||s.rect[2];
      return h>=6&&h<=16&&w<=420?(h<=10?3:2):1;
    });
    const w = Math.max(...regions.map((s,i)=>(s.reflow?.width||s.rect[2])*zooms[i])) + 24;
    const heightWithGutters = regions.reduce((n,s,i)=>n+(s.reflow?.height||s.rect[3])*zooms[i]+24,12);
    if (heightWithGutters > 3000 || w * heightWithGutters > 3800000) {
      if(enlarge&&zooms.some(zoom=>zoom>1))return sheet(pixels,width,height,regions,crop);
      return {width,height,bytes:FerryRaster.pack(pixels,width,height)?.bytes||null,mapping:null};
    }
    const header = new TextEncoder().encode("P5\n"+w+" "+heightWithGutters+"\n255\n");
    const bytes = new Uint8Array(header.length+w*heightWithGutters).fill(255);
    bytes.set(header);
    let cursor = 12;
    const positions = [];
    for (const [group,s] of regions.entries()) {
      const zoom=zooms[group];
      const [x,y,cw,ch]=s.reflow?[0,0,s.reflow.width,s.reflow.height]:s.rect, sx=Math.floor((w-cw*zoom)/2);
      const data=s.reflow?.pixels||pixels,stride=s.reflow?.width||width;
      positions.push({x,y,sx,sy:cursor,cw,ch,zoom,group,region:s.rect,vertical:!!s.reflow});
      if(s.fineZoom&&zoom>1){
        // Binary contrast expansion can join adjacent one-pixel strokes.
        // Preserve the original greys and interpolate the clean crop before
        // OCR, never the source used by the lettering renderer.
        const src=document.createElement("canvas"),out=document.createElement("canvas");
        src.width=cw;src.height=ch;out.width=cw*zoom;out.height=ch*zoom;
        const ctx=src.getContext("2d"),target=out.getContext("2d");
        const frame=ctx.createImageData(cw,ch);
        for(let j=0;j<ch;j++){
          const offset=((y+j)*width+x)*4;
          frame.data.set(data.subarray(offset,offset+cw*4),j*cw*4);
        }
        ctx.putImageData(frame,0,0);
        target.imageSmoothingQuality=zoom===4?"low":"high";
        target.drawImage(src,0,0,out.width,out.height);
        const enlarged=target.getImageData(0,0,out.width,out.height).data;
        for(let j=0,p=0;j<out.height;j++)for(let k=0;k<out.width;k++,p+=4){
          const val=(77*enlarged[p]+150*enlarged[p+1]+29*enlarged[p+2])>>8;
          bytes[header.length+(cursor+j)*w+sx+k]=s.inverted?255-val:val;
        }
        cursor+=ch*zoom+24;
        src.width=src.height=out.width=out.height=1;
        continue;
      }
      for (let yy=0;yy<ch;yy++) {
        const shift=s.straighten?Math.round((yy-ch/2)*.16):0;
        for (let xx=0;xx<cw;xx++) {
          const i=((y+yy)*stride+x+xx)*4;
          const r=data[i],g=data[i+1],b=data[i+2];
          const paper=s.inverted?255-((77*r+150*g+29*b)>>8):s.comic?Math.max(r,g,b):Math.min(r,g,b);
          // Preserve red lettering and strengthen its contrast against flat paper.
          if(xx+shift<0||xx+shift>=cw)continue;
          bytes[header.length+(cursor+yy)*w+sx+xx+shift]=s.glowing?Math.max(0,Math.min(255,6*(paper-13))):
            s.comic?Math.max(0,Math.min(255,2*(paper-65))):s.soft?
            Math.max(0,Math.min(255,3*((77*r+150*g+29*b)/256-80))):
            paper<175?Math.max(0,paper-38):paper>220?255:paper;
        }
      }
      if(s.cleanEdges){
        const start=header.length+cursor*w+sx;
        clearCorners(bytes,w,start,cw,ch,s.comic&&boldInk(bytes,w,start,s));
        if(s.comic)straightenRows(bytes,w,start,s);
      }
      if(zoom>1)magnify(bytes,w,header.length+cursor*w+sx,cw,ch,zoom);
      cursor+=ch*zoom+24;
    }
    return {bytes,width:w,height:heightWithGutters,mapping:positions};
  }

  function locate(box, mapping) {
    const [l,t,r,b] = box;
    if (!mapping) return {box};
    const row = mapping.find(({sy,ch,zoom=1})=>(t+b)/2>=sy&&(t+b)/2<=sy+ch*zoom);
    if(!row) return null;
    const {x,y,sx,sy,cw,ch,group,region,zoom=1}=row;
    if(row.vertical){
      const [left,top,width,height]=region;
      return {box:[left,top,left+width,top+height],group,region};
    }
    const limit=(v,a,b)=>Math.max(a,Math.min(b,v));
    return {box:[x+limit(Math.floor((l-sx)/zoom),0,cw),y+limit(Math.floor((t-sy)/zoom),0,ch),
      x+limit(Math.ceil((r-sx)/zoom),0,cw),y+limit(Math.ceil((b-sy)/zoom),0,ch)],group,region};
  }

  // Compare each visible baseline to the OCR bounds. A contained fragment is
  // evidence for the baseline, but it cannot account for the complete line.
  function missingLines(lines, readings) {
    return lines.filter(([x,y,w,h])=>{
      const intervals=[];
      for(const [a,b,c,d] of readings){
        const vertical=Math.min(y+h,b+d)-Math.max(y,b);
        const l=Math.max(x,a),r=Math.min(x+w,a+c);
        if(vertical>=h*.55&&r>l)intervals.push([l,r]);
      }
      let covered=0,end=x;
      for(const [l,r] of intervals.sort((a,b)=>a[0]-b[0])){
        covered+=Math.max(0,r-Math.max(end,l));
        end=Math.max(end,r);
      }
      return covered<w*.72;
    });
  }

  // Isolate the white cores of outlined lettering. Use the same evidence
  // for reading the text and for removing it from the surrounding artwork.
  function outlinedStrokes(data,w,h,[x,y,width,height],onPaper=false){
    const mask=new Uint8Array(w*h),light=[];
    for(let row=Math.max(0,Math.floor(y));row<Math.min(h,y+height);row++){
      for(let col=Math.max(0,Math.floor(x));col<Math.min(w,x+width);col++){
        const i=row*w+col,p=i*4;
        if(Math.min(data[p],data[p+1],data[p+2])>185)mask[i]=1;
      }
    }
    const queue=[],steps=[1,-1,w,-w];
    let left=w,right=0,top=h,bottom=0,strokes=0;
    for(let i=0;i<mask.length;i++){
      if(mask[i]!==1)continue;
      queue.length=0;queue.push(i);mask[i]=2;
      let edge=0,dark=0,clipped=false;
      for(let j=0;j<queue.length;j++){
        const pos=queue[j],col=pos%w,row=Math.floor(pos/w);
        if(col<=x+1||col>=x+width-2||row<=y+1||row>=y+height-2)clipped=true;
        if(col<2||row<2||col>=w-2||row>=h-2){edge+=4;continue;}
        for(const shift of steps){
          const next=pos+shift;
          if(mask[next]===1){mask[next]=2;queue.push(next);}
          if(mask[next])continue;
          edge++;
          const p=(next+shift)*4;
          if(Math.max(data[p],data[p+1],data[p+2])<60)dark++;
        }
      }
      if(onPaper&&clipped||queue.length<8||queue.length>6000||dark<=edge*(onPaper?.60:.65))continue;
      strokes++;
      for(const pos of queue){
        left=Math.min(left,pos%w);right=Math.max(right,pos%w);
        top=Math.min(top,Math.floor(pos/w));bottom=Math.max(bottom,Math.floor(pos/w));
        light.push(pos);
      }
    }
    // The white counters in ordinary black type (우, 부) can look like
    // outlined strokes. A thin band of holes cannot replace the full line.
    if(onPaper&&(strokes<4||right-left<width*.72||bottom-top+1<height*.42))return null;
    if(strokes<2||right-left<width*.55||light.length<w*h*.02||light.length>w*h*.25)return null;
    return {light,mask,left,top,right,bottom};
  }
  // Verify a low-confidence one-character OCR reading against the source
  // including its punctuation. This is a veto/confirmation, not a lexicon:
  // don't supply a new character or accept a lone neighboring stroke.
  function confirmReply(data,width,height,text){
    if(width>108||height>58)return;
    function ink(pixels,stride,alpha){
      let x=stride,y=pixels.length,l=0,b=0;
      const points=[];
      for(let j=0;j<pixels.length;j+=4){
        if(alpha?pixels[j+3]<128:pixels[j+1]>=136)continue;
        const col=j/4%stride,row=Math.floor(j/4/stride);
        x=Math.min(x,col);y=Math.min(y,row);l=Math.max(l,col+1);b=Math.max(b,row+1);
        points.push(j/4);
      }
      return {x,y,w:l-x,h:b-y,points};
    }
    const src=ink(data,width,false);
    if(src.h<10||src.h>40||src.w<src.h*.9||src.w>src.h*2.7||src.points.length<32)return;
    const ref=document.createElement("canvas");
    ref.width=width+42;ref.height=height+24;
    const ctx=ref.getContext("2d",{willReadFrequently:true});
    ctx.textAlign="center";ctx.textBaseline="middle";
    for(const family of ["sans-serif",'"Yu Gothic",sans-serif','"SimSun",serif']){
      for(const weight of ["bold","normal"])for(let size=src.h;size<=src.h+4;size++){
        ctx.font=weight+" "+size+"px "+family;
        for(const candidate of [text[0]+(text[1]==="?"?"？":"！"),text]){
          ctx.clearRect(0,0,ref.width,ref.height);
          ctx.fillText(candidate,Math.floor(ref.width/2),Math.floor(ref.height/2));
          const sample=ink(ctx.getImageData(0,0,ref.width,ref.height).data,ref.width,true);
          if(sample.h!==src.h||sample.w!==src.w)continue;
          let same=0;
          for(const j of sample.points){
            const x=j%ref.width-sample.x+src.x,y=Math.floor(j/ref.width)-sample.y+src.y;
            if(data[(y*width+x)*4+1]<136)same++;
          }
          if(same>=.94*(sample.points.length+src.points.length-same))return {box:[src.x,src.y,src.w,src.h]};
        }
      }
    }
  }
  // Some recognizers omit a whole ellipsis next to Han or kana. Require
  // three or six isolated dots on white paper, with even spacing and no
  // continuation into a panel border. Coordinates are in the source tile.
  function adjacentDots(data,width,height,box,direction){
    const [l,t,r,b]=box,h=b-t,edge=direction<0?Math.floor(l):Math.ceil(r);
    if(h<12||h>84||r-l<h*.7||t<1||b>=height-1)return;
    const limit=Math.ceil(h*2.85),dots=[];
    let active;
    for(let d=0;d<limit;d++){
      const x=direction<0?edge-d-1:edge+d;
      if(x<0||x>=width)break;
      let first=Infinity,last=-1,ink=0,paper=0;
      for(let y=Math.floor(t);y<Math.ceil(b);y++){
        const p=4*(y*width+x);
        const lo=Math.min(data[p],data[p+1],data[p+2]),hi=Math.max(data[p],data[p+1],data[p+2]);
        if(lo>=218)paper++;
        if(hi<=145&&hi-lo<48){first=Math.min(first,y);last=y;ink++;}
      }
      if(!ink){
        if(paper<h*.7)break;
        if(active){dots.push(active);active=null;}
        if(!dots.length&&d>h*.54)break;
        if(dots.length&&d-dots.at(-1).end>=Math.ceil(h*.46))break;
        continue;
      }
      if(d<2&&!active&&!dots.length)continue;
      if(paper+ink<h*.66||last-first+1>h*.32)return;
      if(!active)active={start:d,top:first,bottom:last,ink:0};
      active.end=d;active.ink+=ink;
      active.top=Math.min(active.top,first);active.bottom=Math.max(active.bottom,last);
    }
    if(active||dots.length!==3&&dots.length!==6)return;
    const boundary=edge+direction*(dots.at(-1).end+2);
    if(boundary<1||boundary>=width-1)return;
    const step=(dots.at(-1).start-dots[0].start)/(dots.length-1);
    if(step<h*.22||step>h*.68||dots[0].start>h*.5)return;
    for(const [i,dot] of dots.entries()){
      const a=dot.end-dot.start+1,b=dot.bottom-dot.top+1;
      if(a<2||b<2||Math.max(a,b)>h*.31||dot.ink<a*b*.43||Math.max(a,b)>2*Math.min(a,b)||
        Math.abs(dot.top-dots[0].top)>Math.max(1,h*.08)||dot.top<t+h*.19||
        i&&Math.abs(dot.start-dots[i-1].start-step)>step*.30)return;
    }
    return boundary;
  }
  return {hasContent,spots,latinSpots,cjkSpots,sheet,locate,missingLines,outlinedStrokes,confirmReply,adjacentDots};
})();
