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

  // Failed translations can carry the source text in the translated field.
  // Keep the text file usable even if an illustration cannot be typeset.
  function translation(row,target){
    const text=row.translated?.trim();
    if(!text||row.translationIssue||row.incomplete&&!row.edited)return "";
    if(!row.edited&&!row.translationProvider&&row.lang!==target&&text===row.text?.trim()&&/\p{L}/u.test(text))return "";
    return text;
  }

  function transcript(doc,title,name,hidePromotions){
    const sections=[title];
    let panelNumber=0,review=false,hasDialogue=false,dialogue="",paragraph="";
    for(const item of doc.items){
      const illustrated=item.type==="image";
      if(illustrated)panelNumber++;
      if(item.promotion&&hidePromotions)continue;
      if(illustrated&&(item.regions?.length||item.ocr==="failed"||item.ocrReview))hasDialogue=true;
      if(FerryFlow.needsReview(item))review=true;
      // Only a seam's first strip owns the line. panelRegions would add it twice.
      const lines=[];
      for(const row of illustrated?item.regions||[]:[item]){
        const text=translation(row,doc.target);
        if(!text){
          if(row.text?.trim())review=true;
          continue;
        }
        lines.push(text);
      }
      if(!lines.length)continue;
      if(illustrated){
        dialogue||=lines[0];
        sections.push(FerryUI.text("Panel "+panelNumber,doc.target)+"\n"+lines.join("\n"));
      }else{
        paragraph||=lines[0];
        sections.push(lines[0]);
      }
    }
    if(sections.length===1)return null;
    return {
      file:new File([sections.join("\n\n")],name+".txt",{type:"text/plain"}),
      preview:dialogue||paragraph,review,hasDialogue
    };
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
        const blob=record.blobs?.[item.src]||options.getBlob?.(index)||
          await (item.localImage?FerryImports.blob(item.localImage):options.panelBlob(item.src,signal));
        if(!blob?.size)throw Error("Missing chapter image");
        source=URL.createObjectURL(blob);
        image.src=source;
      }
    }
    let preview="";
    const unplaced=new Set();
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
          if(unplaced.has(region)||!FerryDialogue.needsLettering(region)||!translation(region,record.doc.target))continue;
          if(!FerryDialogue.visible(region)){unplaced.add(region);continue;}
          const repair=FerryLettering.artwork(image,region,regions);
          if(!repair){unplaced.add(region);continue;}
          const [left,upper]=repair.box;
          const offset=Math.round(upper*height)-y;
          if(offset<rows&&offset+repair.canvas.height>0){
            ctx.drawImage(repair.canvas,Math.round(left*width),offset);
            preview||=region.translated.trim();
          }
          repair.canvas.width=repair.canvas.height=1;
        }
        await pdf.add(canvas);
      }
    }finally{
      canvas.width=canvas.height=1;
      if(source)URL.revokeObjectURL(source);
    }
    return {preview,unplaced};
  }

  async function illustratedPDF(record,options,signal,progress,name,hasDialogue){
    const doc=record.doc;
    const pdf=pdfWriter(),text=[];
    let preview="",unplaced=false;
    for(const [index,item] of doc.items.entries()){
      signal.throwIfAborted();
      if(item.promotion&&options.hidePromotions)continue;
      if(item.type==="image"){
        if(text.length)await prose(pdf,text.splice(0),signal);
        const result=await panel(pdf,record,index,options,signal);
        preview||=result.preview;
        unplaced||=result.unplaced.size>0;
        // Keep legible translations when a safe mask cannot be built. Only a
        // placed line or an explicit transcript qualifies an illustrated PDF;
        // if nothing could be placed, preserve the existing text-only fallback.
        for(const row of item.regions||[]){
          if(!row.unplaced&&!result.unplaced.has(row))continue;
          const label=translation(row,doc.target);
          if(label){text.push(label);if(row.unplaced)preview||=label;}
        }
      }else{
        const paragraph=translation(item,doc.target);
        if(paragraph)text.push(paragraph);
      }
      progress(index+1);
    }
    if(text.length)await prose(pdf,text,signal);
    if(hasDialogue&&!preview)return {file:null,warning:"No translated dialogue could be placed safely. The translations are available as text."};
    return {file:pdf.finish(name),preview,warning:unplaced?"Some original lettering remains in the PDF. The text file includes all available translations.":""};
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
    const doc=record.doc;
    if(record.inFlight||doc.items.some(item=>!item.promotion&&(item.ocr==="pending"||item.outputTarget&&item.outputTarget!==doc.target))){
      toast("Finish translating the chapter before exporting.");
      return;
    }
    const title=doc.translatedTitle||doc.title||"Panel Ferry";
    const base=title.replace(/[\p{Cc}\\/:*?"<>|]+/gu," ").replace(/\s+/gu," ").trim();
    const name=Array.from(base||"Panel Ferry").slice(0,48).join("")+" - "+doc.target;
    const text=transcript(doc,title,name,options.hidePromotions);
    if(!text){
      dialog("Translated chapter",'<p>No translated text is ready. Review the chapter before exporting.</p>'+action("close","Close"));
      return;
    }
    dialog("Translated chapter",'<div id="chapterExport"><p role="status" id="exportStatus">Preparing your file…</p>'+
      '<progress aria-labelledby="exportStatus"></progress><select id="exportFormat" aria-label="Export format" hidden>'+
      '<option value="pdf">Illustrated chapter (PDF)</option><option value="txt">Translated text (TXT)</option></select>'+
      '<p class="export-preview" dir="auto"></p><p id="exportWarning" class="notice warn" hidden></p>'+
      '<div class="actions">'+action("close","Cancel")+'</div></div>');
    const box=document.getElementById("chapterExport"),status=box.querySelector("p");
    const bar=box.querySelector("progress"),actions=box.querySelector(".actions");
    const preview=box.querySelector(".export-preview"),format=box.querySelector("select");
    preview.lang=doc.target;
    preview.textContent=text.preview.slice(0,320);
    const controller=new AbortController(),signal=controller.signal;
    const observer=new MutationObserver(()=>{
      if(!box.isConnected){controller.abort();observer.disconnect();}
    });
    observer.observe(document.getElementById("modal"),{childList:true});
    const update=value=>{bar.value=value;};
    bar.max=doc.items.length;update(0);
    let pdf;
    if(doc.items.some(it=>it.type==="image"&&!(it.promotion&&options.hidePromotions))){
      try{
        pdf=await illustratedPDF(record,options,signal,update,name,text.hasDialogue);
      }catch{
        pdf={file:null,warning:"Could not load all images. The translations are available as text."};
      }
    }
    if(!box.isConnected)return;
    const native=FerryDevice.apple||typeof window.PanelHost?.exportChapter==="function";
    const warning=box.querySelector("#exportWarning");
    format.hidden=!pdf?.file;
    format.value=pdf?.file?"pdf":"txt";
    bar.hidden=true;
    function selectFormat(){
      const illustrated=format.value==="pdf";
      const file=illustrated?pdf.file:text.file;
      status.textContent=file.name;
      preview.textContent=(illustrated&&pdf.preview||text.preview).slice(0,320);
      let note=illustrated||!pdf?.file?pdf?.warning:"";
      if(!note&&text.review)note=illustrated?
        "Some sections need review. Original lettering may remain in the PDF.":
        "Some sections need review. The text file omits missing translations.";
      warning.hidden=!note;
      warning.textContent=note||"";
      let sharing=native;
      if(!native&&navigator.share){
        try{sharing=navigator.canShare?.({files:[file]});}catch{sharing=false;}
      }
      actions.innerHTML=action("saveFile","Download","download","btn primary")+
        (sharing?action("shareFile","Share"):'<p class="small muted">Download the file to share it from this device.</p>');
      actions.onclick=async event=>{
        const button=event.target.closest("button");
        if(!button||button.disabled)return;
        const share=button.dataset.do==="shareFile";
        format.disabled=true;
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
          format.disabled=false;
          for(const b of actions.querySelectorAll("button"))b.disabled=false;
        }
      };
    }
    format.onchange=selectFormat;
    selectFormat();
  }
  return {open};
})();
