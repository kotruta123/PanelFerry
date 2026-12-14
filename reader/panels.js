/* Find groups of glyphs surrounded by uniform light or dark backgrounds before asking OCR to read them. */
const FerryPanels = (() => {
  function spots(pixels, width, height, inverted=false, short=false, allowBrief=short, whitePaper=false, comic=false) {
    if (width < 36 || height < 25) return [];
    const stride = width + 1;
    const paper = new Uint32Array(stride * (height + 1));
    const tinted = (short || comic) && !inverted ? new Uint32Array(paper.length) : null;
    const dark = new Uint8Array(width * height);
    for (let y = 0; y < height; y++) {
      let inRow = 0, tintedInRow = 0;
      for (let x = 0, j = y * width; x < width; x++, j++) {
        const i = j * 4, r = pixels[i], g = pixels[i + 1], b = pixels[i + 2];
        const raw = (77*r+150*g+29*b)>>8;
        const light=inverted?255-raw:raw;
        if(light<(short&&tinted?132:168)&&pixels[i+3]>=248&&(!whitePaper&&!comic||Math.max(r,g,b)-Math.min(r,g,b)<48))dark[j]=1;
        // A red glow around white letters is dark in luminance even when its red channel is bright.
        const paperPixel=inverted?raw<=62:light>=226&&Math.min(r,g,b)>=(whitePaper?242:201);
        if(paperPixel&&pixels[i+3]>=248)inRow++;
        const seen = (y + 1) * stride + x + 1;
        paper[seen] = paper[seen - stride] + inRow;
        if(tinted){
          if(light>=144&&Math.min(r,g,b)>=118&&pixels[i+3]>=248)tintedInRow++;
          tinted[seen] = tinted[seen - stride] + tintedInRow;
        }
      }
    }
    const paperCount = (plane, l, t, r, b) => plane[b * stride + r] - plane[b * stride + l]
      - plane[t * stride + r] + plane[t * stride + l];
    const glyphs = [], queue = new Int32Array(width * height);
    const tallest = Math.min(115, width * (short ? .23 : .15), height * (short ? .52 : .39));
    const smallest = whitePaper?3:Math.max(5, Math.floor(width * .006));
    for (let i = 0; i < dark.length; i++) {
      if (!dark[i]) continue;
      let l = width, r = -1, t = height, b = -1, read = 0, end = 1;
      queue[0] = i;
      dark[i] = 0;
      while (read < end) {
        const here = queue[read++], y = Math.floor(here / width), x = here - y * width;
        if (x < l) l = x;
        if (x > r) r = x;
        if (y < t) t = y;
        if (y > b) b = y;
        for (let ny = Math.max(0, y - 1); ny <= Math.min(y + 1, height - 1); ny++) {
          for (let nx = Math.max(0, x - 1); nx <= Math.min(x + 1, width - 1); nx++) {
            const next = ny * width + nx;
            if (dark[next]) { dark[next] = 0; queue[end++] = next; }
          }
        }
      }
      r++; b++;
      const w = r - l, h = b - t, margin = Math.max(2, Math.min(6, Math.round(h * .16)));
      if (l < margin || t < margin || r + margin > width || b + margin > height ||
          h < smallest || h > tallest || w < 2 || w > 3.9 * h || end < w * h * .1) continue;
      const ring = (w + 2 * margin) * (h + 2 * margin) - w * h;
      const ringCount=plane=>paperCount(plane,l-margin,t-margin,r+margin,b+margin)-paperCount(plane,l,t,r,b);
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
    const lines = [];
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
      if (line.letters >= (allowBrief?2:3) && line.r - line.l >= Math.max(18, line.unit * (allowBrief?1.15:1.65))) lines.push(line);
    }
    if (short||whitePaper||comic) {
      // Hangul syllables and trailing punctuation may occupy different component rows.
      // Include them in the crop when their ink lies beside a lettering baseline.
      for (const line of lines) {
        if(whitePaper){
          const height=line.b-line.t;
          const dots=glyphs.filter(g=>g.r<line.l&&line.l-g.l<height*2&&g.t>line.t+height*.55&&g.b<=line.b+1&&
            g.h<height*.26&&g.r-g.l<height*.3);
          if(dots.length===3)line.l=Math.min(...dots.map(g=>g.l));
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
    return outside
      // A line of solid dots is a silent pause. Keep it on the page
      // without sending a row of punctuation back through OCR on retry.
      .filter(g => !(g.lines.length===1 && g.dot && g.letters>=3 && g.b-g.t<=g.unit*1.25))
      .filter(g => g.letters >= (allowBrief?2:4) && (g.lines.length > 1 || g.r - g.l >= g.unit * (allowBrief?1.3:2.4)))
      .sort((a,b) => b.letters - a.letters).slice(0,14)
      .sort((a,b) => a.t-b.t || a.l-b.l).map(g => {
        const pad = Math.max(5, Math.round(g.unit*(g.soft?.55:.24)));
        const l = Math.max(0, g.l-pad), t = Math.max(0, g.t-pad);
        const r = Math.min(width, g.r+pad), b = Math.min(height, g.b+pad);
        const lines=g.lines.map(({l,t,r,b})=>[l,t,r-l,b-t]);
        const surface=g.soft&&tinted?tinted:paper;
        const surround=paperCount(surface,l,t,r,b)-paperCount(surface,g.l,g.t,g.r,g.b);
        const border=(r-l)*(b-t)-(g.r-g.l)*(g.b-g.t);
        return {rect:[l,t,r-l,b-t],rows:lines.length,lines,letters:g.letters,inverted,soft:g.soft,
          clearMargin:surround>=border*.85};
      });
  }

  // Vertical manga lettering uses upright glyphs. Reflow the columns in reading
  // order for the same horizontal recognizer, retaining one source ink box.
  function verticalSpot(pixels,width,spot){
    const [top,left,h,w]=spot.rect,unit=Math.max(...spot.lines.map(line=>line[3]));
    if(!spot.clearMargin||spot.soft||h<w*1.35||h<unit*3.2)return;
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
    if(full.length<3||full.length<cells.length*.65||cells.some(c=>c.b-c.t>unit*1.45))return;
    const side=Math.max(...cells.map(c=>Math.max(c.r-c.l,c.b-c.t)))+3;
    const rowWidth=side*cells.length;
    if(rowWidth>2300)return;
    const row=new Uint8ClampedArray(rowWidth*side*4).fill(spot.inverted?0:255);
    for(const [index,c] of cells.entries()){
      const dx=index*side+Math.floor((side-c.r+c.l)/2);
      const dy=c.b-c.t<side*.7?side-(c.b-c.t)-2:Math.floor((side-c.b+c.t)/2);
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
  function verticalColumns(transposed,height,width,inverted){
    const groups=[];
    for(const spot of spots(transposed,height,width,inverted,true)){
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
  function cjkSpots(pixels,width,height){
    const horizontal=[...spots(pixels,width,height),...spots(pixels,width,height,true)];
    const transposed=new Uint8ClampedArray(pixels.length);
    const source=new Uint32Array(pixels.buffer,pixels.byteOffset,width*height),target=new Uint32Array(transposed.buffer);
    for(let y=0;y<height;y++)for(let x=0;x<width;x++)target[x*height+y]=source[y*width+x];
    const vertical=[...verticalColumns(transposed,height,width,false),...verticalColumns(transposed,height,width,true)]
      .map(spot=>verticalSpot(pixels,width,spot)).filter(Boolean);
    // A horizontal pass can read a few adjacent characters across columns.
    const keep=horizontal.filter(h=>!vertical.some(v=>FerryDialogue.coverage(h.rect,v.rect)>.48));
    return keep.concat(vertical).sort((a,b)=>a.rect[1]-b.rect[1]||b.rect[0]-a.rect[0]);
  }

  function latinSpots(pixels, width, height, whitePaper=false, comic=false) {
    // Keep the normal contrast threshold for dark ink, even for two-letter replies.
    const candidates = [
      ...spots(pixels, width, height, false, false, true,whitePaper,comic),
      ...spots(pixels, width, height, true, true)
    ].filter(s => s.clearMargin || !s.inverted && !s.soft && s.letters >= 4);
    if(comic){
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
        if(spot.inverted||spot.lines.length!==1)continue;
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
        if(spot.inverted)return spot;
        const pad=Math.ceil(Math.max(...spot.lines.map(line=>line[3]))*.65);
        const l=Math.max(0,Math.min(...spot.lines.map(line=>line[0]))-pad);
        const t=Math.max(0,Math.min(...spot.lines.map(line=>line[1]))-pad);
        const r=Math.min(width,Math.max(...spot.lines.map(line=>line[0]+line[2]))+pad);
        const b=Math.min(height,Math.max(...spot.lines.map(line=>line[1]+line[3]))+pad);
        return {...spot,rect:[l,t,r-l,b-t],cleanEdges:true};
      });
    }
    for (const spot of candidates) {
      if (!spot.clearMargin || spot.rows !== 1) continue;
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

  function sheet(pixels, width, height, regions, crop) {
    if (!regions.length || !crop) {
      return {width,height,bytes:FerryRaster.pack(pixels,width,height)?.bytes||null, mapping:null};
    }
    const w = Math.max(...regions.map(s=>s.reflow?.width||s.rect[2])) + 24;
    const heightWithGutters = regions.reduce((n,s)=>n+(s.reflow?.height||s.rect[3])+24,12);
    if (heightWithGutters > 3000 || w * heightWithGutters > 3800000) {
      return {width,height,bytes:FerryRaster.pack(pixels,width,height)?.bytes||null,mapping:null};
    }
    const header = new TextEncoder().encode("P5\n"+w+" "+heightWithGutters+"\n255\n");
    const bytes = new Uint8Array(header.length+w*heightWithGutters).fill(255);
    bytes.set(header);
    let cursor = 12;
    const positions = [];
    for (const [group,s] of regions.entries()) {
      const [x,y,cw,ch]=s.reflow?[0,0,s.reflow.width,s.reflow.height]:s.rect, sx=Math.floor((w-cw)/2);
      const data=s.reflow?.pixels||pixels,stride=s.reflow?.width||width;
      positions.push({x,y,sx,sy:cursor,cw,ch,group,region:s.rect,vertical:!!s.reflow});
      for (let yy=0;yy<ch;yy++) {
        const shift=s.straighten?Math.round((yy-ch/2)*.16):0;
        for (let xx=0;xx<cw;xx++) {
          const i=((y+yy)*stride+x+xx)*4;
          const r=data[i],g=data[i+1],b=data[i+2];
          const paper=s.inverted?255-((77*r+150*g+29*b)>>8):s.comic?Math.max(r,g,b):Math.min(r,g,b);
          // Preserve red lettering and strengthen its contrast against flat paper.
          if(xx+shift<0||xx+shift>=cw)continue;
          bytes[header.length+(cursor+yy)*w+sx+xx+shift]=s.comic?Math.max(0,Math.min(255,2*(paper-65))):s.soft?
            Math.max(0,Math.min(255,3*((77*r+150*g+29*b)/256-80))):
            paper<175?Math.max(0,paper-38):paper>220?255:paper;
        }
      }
      if(s.cleanEdges){
        const start=header.length+cursor*w+sx;
        clearCorners(bytes,w,start,cw,ch,s.comic&&boldInk(bytes,w,start,s));
        if(s.comic)straightenRows(bytes,w,start,s);
      }
      cursor+=ch+24;
    }
    return {bytes,width:w,height:heightWithGutters,mapping:positions};
  }

  function locate(box, mapping) {
    const [l,t,r,b] = box;
    if (!mapping) return {box};
    const row = mapping.find(({sy,ch})=>(t+b)/2>=sy&&(t+b)/2<=sy+ch);
    if(!row) return null;
    const {x,y,sx,sy,cw,ch,group,region}=row;
    if(row.vertical){
      const [left,top,width,height]=region;
      return {box:[left,top,left+width,top+height],group,region};
    }
    const limit=(v,a,b)=>Math.max(a,Math.min(b,v));
    return {box:[x+limit(l-sx,0,cw),y+limit(t-sy,0,ch),x+limit(r-sx,0,cw),y+limit(b-sy,0,ch)],group,region};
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
  return {spots,latinSpots,cjkSpots,sheet,locate,missingLines,outlinedStrokes};
})();
