/* Local files stay in device storage. Comic archives are read in place. */
const FerryImports=(()=>{
  const perFile=16*1048576,totalBytes=72*1048576,maxPages=100;
  const ext=/\.(png|jpe?g|webp)$/i;
  const mime=name=>({png:"image/png",jpg:"image/jpeg",jpeg:"image/jpeg",webp:"image/webp"}[name.toLowerCase().split(".").at(-1)]);
  const validKey=k=>/^local:[a-z0-9-]+\/\d{1,3}$/.test(k);
  async function blob(key){return validKey(key)?(await FerryData.read("session",[key]))[0]:null;}
  function kind(bytes) {
    if([137,80,78,71,13,10,26,10].every((n,i)=>bytes[i]===n))return "image/png";
    if(bytes[0]===255&&bytes[1]===216&&bytes[2]===255)return "image/jpeg";
    if(new TextDecoder().decode(bytes.slice(0,4))==="RIFF"&&new TextDecoder().decode(bytes.slice(8,12))==="WEBP")return "image/webp";
    return "";
  }
  async function unzip(file){
    if(file.size>totalBytes)throw Error("Choose a comic archive under 72 MB.");
    const v=new DataView(await file.arrayBuffer()),u=new Uint8Array(v.buffer);
    let end=v.byteLength-22;
    while(end>=0&&end>=v.byteLength-65557){
      if(v.getUint32(end,true)===0x06054b50&&end+22+v.getUint16(end+20,true)===v.byteLength)break;
      end--;
    }
    if(end<0||end<v.byteLength-65557||v.getUint16(end+4,true)||v.getUint16(end+6,true))throw Error("This ZIP or CBZ archive could not be opened.");
    const count=v.getUint16(end+10,true),start=v.getUint32(end+16,true),cursorEnd=start+v.getUint32(end+12,true);
    if(count>2000||cursorEnd>end||start>cursorEnd)throw Error("This comic archive is too large or incomplete.");
    const images=[],decoder=new TextDecoder();
    let pos=start,size=0;
    for(let i=0;i<count;i++){
      if(pos+46>cursorEnd||v.getUint32(pos,true)!==0x02014b50)throw Error("The comic directory is incomplete.");
      const flags=v.getUint16(pos+8,true),method=v.getUint16(pos+10,true),compressed=v.getUint32(pos+20,true),length=v.getUint32(pos+24,true),
        n=v.getUint16(pos+28,true),extra=v.getUint16(pos+30,true),comment=v.getUint16(pos+32,true),at=v.getUint32(pos+42,true);
      const name=decoder.decode(u.subarray(pos+46,pos+46+n));pos+=46+n+extra+comment;
      if(pos>cursorEnd)throw Error("The comic directory is incomplete.");
      if(!ext.test(name)||name.split("/").some(part=>part.startsWith(".")||part==="__MACOSX"))continue;
      if((flags&1)||![0,8].includes(method)||at+30>start||v.getUint32(at,true)!==0x04034b50)throw Error("This comic contains an encrypted or unsupported image.");
      const offset=at+30+v.getUint16(at+26,true)+v.getUint16(at+28,true);
      if(offset+compressed>start||!length||length>perFile||(size+=length)>totalBytes||images.length>=maxPages)
        throw Error("Use up to 100 images and 72 MB of uncompressed files.");
      images.push({name,offset,compressed,length,method});
    }
    return images.map(({name,offset,compressed,length,method})=>({name,async open(){
      const payload=file.slice(offset,offset+compressed);
      if(method===0){if(payload.size!==length)throw Error("An archived image is incomplete.");return payload;}
      let stream;
      try{stream=payload.stream().pipeThrough(new DecompressionStream("deflate-raw"));}catch{throw Error("This device can’t open compressed archives. Import the extracted images.");}
      const parts=[],reader=stream.getReader();let n=0;
      try{
        while(true){const piece=await reader.read();if(piece.done)break;n+=piece.value.byteLength;if(n>length)throw Error("An archived image exceeds its stated size.");parts.push(piece.value);}
      }finally{await reader.cancel().catch(()=>{});}
      if(n!==length)throw Error("An archived image is incomplete.");return new Blob(parts);
    }}));
  }
  async function importFiles(files){
    if(!files.length)throw Error("Choose images or a comic archive.");
    const archive=files.length===1&&/\.(zip|cbz)$/i.test(files[0].name);
    const items=archive?await unzip(files[0]):files.map(file=>({name:file.name,open:()=>file}));
    if(!items.length||items.length>maxPages)throw Error("Choose between 1 and 100 images.");
    items.sort((a,b)=>a.name.localeCompare(b.name,undefined,{numeric:true,sensitivity:"base"}));
    const token=Date.now().toString(36)+"-"+Math.random().toString(36).slice(2,10);
    const pages=[],saved=[];let bytes=0;
    for(const [i,item] of items.entries()){
      if(!ext.test(item.name))throw Error("Use PNG, JPEG or WebP images, or one ZIP or CBZ file.");
      const src=await item.open(),type=kind(new Uint8Array(await src.slice(0,12).arrayBuffer()));
      if(type!==mime(item.name))throw Error("An image format did not match the file name.");
      if(!src.size||src.size>perFile||(bytes+=src.size)>totalBytes)throw Error("Use up to 16 MB per image and 72 MB in total.");
      const key="local:"+token+"/"+i;pages.push({type:"image",alt:"Page "+(i+1),localImage:key});saved.push([key,src.slice(0,src.size,type)]);
    }
    if(!await FerryData.write("session",saved)){
      await FerryData.write("session",saved.map(([key])=>[key,null]));throw Error("There isn’t enough device storage to save this import.");
    }
    const title=files.length===1?files[0].name.replace(/\.[^.]+$/,""):"Imported chapter";
    return {url:"https://appassets.androidplatform.net/local/"+token,title:title.slice(0,150),local:true,items:pages};
  }
  function remove(items){return FerryData.write("session",items.filter(i=>validKey(i.localImage)).map(i=>[i.localImage,null]));}
  return {validKey,blob,remove,importFiles};
})();
