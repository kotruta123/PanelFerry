/* Render the same dialogue repairs used in the reader, without a network export service. */
const FerryExport=(()=>{
  // PDF offsets are byte positions. All dictionaries are ASCII and the only
  // binary payloads are JPEG blobs, so the chapter never needs a base64 copy.
  function pdfWriter(){
    const parts=[],offsets=[0],pages=[];
    let bytes=0;
    function append(part){
      parts.push(part);
      bytes+=typeof part==="string"?part.length:part.size;
    }
    function object(id,body,stream){
      offsets[id]=bytes;
      append(id+" 0 obj\n<< "+body);
      if(stream){
        append(" /Length "+(typeof stream==="string"?stream.length:stream.size)+" >>\nstream\n");
        append(stream);
        append("\nendstream\n");
      }else append(" >>\n");
      append("endobj\n");
    }
    append("%PDF-1.4\n%");
    append(new Blob([new Uint8Array([0xe2,0xe3,0xcf,0xd3,10])]));
    object(1,"/Type /Catalog /Pages 2 0 R");
    async function add(canvas){
      const {width,height}=canvas;
      const image=await new Promise(resolve=>canvas.toBlob(resolve,"image/jpeg",.94));
      if(!image?.size||image.type!=="image/jpeg")throw Error("Image encoding failed");
      const id=3+pages.length*3;
      const scale=Math.min(.75,14400/height,14400/width);
      const w=(width*scale).toFixed(2),h=(height*scale).toFixed(2);
      object(id,"/Type /Page /Parent 2 0 R /MediaBox [0 0 "+w+" "+h+"] "+
        "/Resources << /XObject << /Panel "+(id+1)+" 0 R >> >> /Contents "+(id+2)+" 0 R");
      object(id+1,"/Type /XObject /Subtype /Image /Width "+width+" /Height "+height+
        " /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode",image);
      object(id+2,"","q "+w+" 0 0 "+h+" 0 0 cm /Panel Do Q");
      pages.push(id+" 0 R");
    }
    function finish(name){
      if(!pages.length)throw Error("Empty chapter");
      object(2,"/Type /Pages /Count "+pages.length+" /Kids ["+pages.join(" ")+"]");
      const xref=bytes;
      append("xref\n0 "+offsets.length+"\n0000000000 65535 f \n");
      for(const offset of offsets.slice(1))append(String(offset).padStart(10,"0")+" 00000 n \n");
      append("trailer\n<< /Size "+offsets.length+" /Root 1 0 R >>\nstartxref\n"+xref+"\n%%EOF\n");
      return new File(parts,name+".pdf",{type:"application/pdf"});
    }
    return {add,finish};
  }

  // Mixed chapters can alternate prose with illustrations. Rasterize the
  // prose using the reader's fonts so Cyrillic and CJK glyphs travel with it.
  async function prose(pdf,paragraphs,signal){
    const canvas=document.createElement("canvas");
    canvas.width=1200;canvas.height=1700;
    const ctx=canvas.getContext("2d");
    ctx.font="32px system-ui, sans-serif";
    const lines=[];
    for(const paragraph of paragraphs){
      let line="";
      for(const word of paragraph.split(/(\s+)/u)){
        if(line&&ctx.measureText(line+word).width>1060){lines.push(line);line="";}
        if(ctx.measureText(word).width>1060){
          for(const letter of word){
            if(ctx.measureText(line+letter).width>1060){lines.push(line);line="";}
            line+=letter;
          }
        }else line+=line?word:word.trimStart();
      }
      if(line)lines.push(line);
      lines.push("");
    }
    while(lines.length&&!lines.at(-1))lines.pop();
    try{
      for(let start=0;start<lines.length;start+=30){
        signal.throwIfAborted();
        const page=lines.slice(start,start+30);
        const height=100+page.length*50;
        canvas.height=height;
        ctx.fillStyle="#fff";ctx.fillRect(0,0,canvas.width,height);
        ctx.fillStyle="#171717";ctx.font="32px system-ui, sans-serif";
        page.forEach((text,i)=>ctx.fillText(text,70,80+i*50));
        await pdf.add(canvas);
      }
    }finally{canvas.width=canvas.height=1;}
  }

  async function panel(pdf,record,index,options,signal){
    const item=record.doc.items[index],canvas=document.createElement("canvas");
    // Reuse loaded originals, including earlier pages evicted from the live blob cache.
    let image=options.getImage?.(index),source;
    if(!image?.complete||!image.naturalWidth){
      image=new Image();
      if(item.src==="assets/last-ferry.webp"){
        image.src=window.FERRY_ASSETS?.["last-ferry.webp"]||item.src;
      }else{
        const blob=record.blobs?.[item.src]||options.getBlob(index)||
          await (item.localImage?FerryImports.blob(item.localImage):options.panelBlob(item.src,signal));
        if(!blob?.size)throw Error("Missing chapter image");
        source=URL.createObjectURL(blob);
        image.src=source;
      }
    }
    let incomplete=false;
    try{
      await image.decode();
      const width=image.naturalWidth,height=image.naturalHeight;
      if(!width||!height)throw Error("Invalid chapter image");
      const regions=FerryLettering.panelRegions(record.doc.items,index);
      const top=options.hidePromotions&&item.promotionTop>0&&item.promotionTop<=.47?Math.round(height*item.promotionTop):0;
      // Keep even very tall scroll strips within mobile canvas limits.
      canvas.width=Math.min(width,4096);
      const scale=canvas.width/width;
      const tileHeight=Math.floor(Math.min(8192,8000000/canvas.width)/scale);
      for(let y=top;y<height;y+=tileHeight){
        signal.throwIfAborted();
        const rows=Math.min(tileHeight,height-y);
        canvas.height=Math.max(1,Math.round(rows*scale));
        const ctx=canvas.getContext("2d");
        ctx.fillStyle="#fff";ctx.fillRect(0,0,canvas.width,canvas.height);
        ctx.scale(scale,canvas.height/rows);
        ctx.drawImage(image,0,y,width,rows,0,0,width,rows);
        for(const region of regions){
          if(!FerryDialogue.visible(region)||!FerryDialogue.needsLettering(region))continue;
          const repair=FerryLettering.artwork(image,region,regions);
          if(!repair){incomplete=true;continue;}
          const [left,upper]=repair.box;
          ctx.drawImage(repair.canvas,Math.round(left*width),Math.round(upper*height)-y);
          repair.canvas.width=repair.canvas.height=1;
        }
        await pdf.add(canvas);
      }
    }finally{
      canvas.width=canvas.height=1;
      if(source)URL.revokeObjectURL(source);
    }
    return incomplete;
  }

  async function prepare(record,options,signal,progress){
    const doc=record.doc;
    const title=doc.translatedTitle||doc.title||"Panel Ferry";
    const base=title.replace(/[\p{Cc}\\/:*?"<>|]+/gu," ").replace(/\s+/gu," ").trim();
    const name=Array.from(base||"Panel Ferry").slice(0,48).join("")+" - "+doc.target;
    const pdf=doc.items.some(it=>it.type==="image"&&!(it.promotion&&options.hidePromotions))?pdfWriter():null;
    const text=pdf?[]:[title];
    let incomplete=false;
    for(const [index,item] of doc.items.entries()){
      signal.throwIfAborted();
      if(item.promotion&&options.hidePromotions)continue;
      if(item.translationIssue||item.ocrReview||item.ocr==="failed"||
        item.regions?.some(r=>r.incomplete||r.translationIssue))incomplete=true;
      if(item.type==="image"){
        if(text.length)await prose(pdf,text.splice(0),signal);
        if(await panel(pdf,record,index,options,signal))incomplete=true;
      }else if(item.translated||item.text)text.push(item.translated||item.text);
      progress(index+1);
    }
    if(pdf&&text.length)await prose(pdf,text,signal);
    if(!pdf&&text.length===1)throw Error("Empty chapter");
    const file=pdf?pdf.finish(name):new File([text.join("\n\n")],name+".txt",{type:"text/plain"});
    return {file,incomplete};
  }

  // Transfer bounded chunks with acknowledgements so a large chapter can't
  // overflow a WebView message or leave a partial file in Downloads.
  async function send(file,share,signal,progress){
    const call=async payload=>{
      const response=await FerryDevice.call("exportChapter",payload);
      if(!response.ok)throw Error("File transfer failed");
      return response;
    };
    const {key}=await call({op:"begin",name:file.name,size:file.size});
    try{
      for(let offset=0;offset<file.size;){
        signal.throwIfAborted();
        const chunk=file.slice(offset,offset+256*1024);
        const data=await new Promise((resolve,reject)=>{
          const reader=new FileReader();
          reader.onload=()=>resolve(reader.result.split(",")[1]);
          reader.onerror=()=>reject(reader.error);
          reader.readAsDataURL(chunk);
        });
        await call({op:"write",key,offset,data});
        offset+=chunk.size;
        progress(offset);
      }
      signal.throwIfAborted();
      await call({op:share?"share":"save",key});
    }catch(error){
      await FerryDevice.call("exportChapter",{op:"cancel",key});
      throw error;
    }
  }

  async function open(record,options){
    const {action,dialog,closeModal,toast}=options;
    if(record.inFlight){toast("Finish translating the chapter before exporting.");return;}
    dialog("Translated chapter",'<div id="chapterExport"><p role="status" id="exportStatus">Preparing your file…</p>'+
      '<progress aria-labelledby="exportStatus"></progress><div class="actions">'+action("close","Cancel")+'</div></div>');
    const box=document.getElementById("chapterExport"),status=box.querySelector("p");
    const bar=box.querySelector("progress"),actions=box.querySelector(".actions");
    const controller=new AbortController(),signal=controller.signal;
    const observer=new MutationObserver(()=>{
      if(!box.isConnected){controller.abort();observer.disconnect();}
    });
    observer.observe(document.getElementById("modal"),{childList:true});
    const update=value=>{bar.value=value;};
    bar.max=record.doc.items.length;update(0);
    try{
      const {file,incomplete}=await prepare(record,options,signal,update);
      if(!box.isConnected)return;
      const native=FerryDevice.apple||typeof window.PanelHost?.exportChapter==="function";
      let sharing=native;
      if(!native&&navigator.share){
        try{sharing=navigator.canShare?.({files:[file]});}catch{sharing=false;}
      }
      bar.hidden=true;
      status.textContent=file.name;
      if(incomplete)actions.insertAdjacentHTML("beforebegin",'<p class="notice warn">Some lines remain in the original language.</p>');
      actions.innerHTML=action("saveFile","Download","download","btn primary")+
        (sharing?action("shareFile","Share"):'<p class="small muted">Download the file to share it from this device.</p>');
      actions.onclick=async event=>{
        const button=event.target.closest("button");
        if(!button||button.disabled)return;
        const share=button.dataset.do==="shareFile";
        for(const b of actions.querySelectorAll("button"))b.disabled=true;
        try{
          if(native){
            status.textContent="Saving your file…";bar.max=file.size;update(0);bar.hidden=false;
            await send(file,share,signal,update);
          }else if(share)await navigator.share({files:[file],title:file.name});
          else{
            const link=document.createElement("a");
            link.href=URL.createObjectURL(file);link.download=file.name;
            document.body.append(link);link.click();link.remove();
            setTimeout(()=>URL.revokeObjectURL(link.href),60000);
          }
          if(box.isConnected)closeModal();
        }catch(error){
          if(!box.isConnected)return;
          bar.hidden=true;
          status.textContent=error.name==="AbortError"?file.name:"Could not save or share the file. Try again.";
          for(const b of actions.querySelectorAll("button"))b.disabled=false;
        }
      };
    }catch{
      if(!box.isConnected)return;
      status.textContent="Could not prepare the chapter. Check that the images are available.";
      bar.hidden=true;
      actions.innerHTML=action("close","Close");
    }
  }
  return {open};
})();
