/* One short-lived OCR worker per active reader scan. */
const FerryPaddle=(()=>{
  function scanner(){
    let worker,failed=false,rejectPending,timer;
    function close(){
      clearTimeout(timer);
      worker?.terminate();worker=null;
      rejectPending?.(Error("Scan stopped."));
    }
    async function read(img,detail){
      const width=img.naturalWidth,height=img.naturalHeight;
      if(failed||!self.OffscreenCanvas||!self.createImageBitmap||width<140||height>width*5||width*height>8500000)return;
      try{
        worker??=new Worker("paddle-worker.js");
        const image=await createImageBitmap(img);
        const rows=await new Promise((resolve,reject)=>{
          rejectPending=reject;
          timer=setTimeout(()=>reject(Error("OCR timeout")),45000);
          worker.onmessage=({data})=>{
            clearTimeout(timer);
            if(data.error)reject(Error(data.error));else resolve(data.rows);
          };
          worker.onerror=event=>{clearTimeout(timer);reject(Error(event.message));};
          worker.postMessage({image,detail},[image]);
        });
        return rows;
      }catch{
        failed=true;close();
      }finally{rejectPending=null;}
    }
    return {read,close};
  }
  function regions(rows,width,height){
    const accepted=[];
    let uncertain=false;
    for(const row of rows){
      const [x,y,w,h]=row.box;
      // A low row of dots is often decoded as a string of zeroes.
      if(/^[oO0.·…]{3,}$/u.test(row.text)){
        const line=accepted.at(-1);
        if(line&&h<line.box[3]*.68&&y-line.box[1]<line.box[3]*1.65&&
          Math.abs(x+w/2-line.box[0]-line.box[2]/2)<line.box[2]*.28){
          line.text+="…";
          line.box[3]=y+h-line.box[1];
        }
        continue;
      }
      const letters=row.text.match(/[가-힣]/gu)?.length||0;
      if(!letters||h*height>width*.22||w*width<.72*h*height)continue;
      if(h*height>width*.13&&/^([가-힣])\1+$/u.test(row.text))continue;
      if(row.confidence<.60){
        // Isolated oversized effects next to a bubble are not another horizontal dialogue line.
        if(letters>=2&&(h*height<width*.12||w*width>h*height*1.7))uncertain=true;
        continue;
      }
      // Separate words on a baseline can arrive in detection order, right to left.
      const neighbor=accepted.find(line=>{
        const [l,t,a,b]=line.box;
        const gap=Math.max(l-x-w,x-l-a)*width;
        return gap>=-2&&gap<Math.min(h,b)*height*.7&&Math.abs(t+b/2-y-h/2)<Math.min(h,b)*.35;
      });
      if(neighbor){
        const [l,t,a,b]=neighbor.box;
        neighbor.text=x<l?row.text+" "+neighbor.text:neighbor.text+" "+row.text;
        neighbor.box=[Math.min(l,x),Math.min(y,t),Math.max(x+w,l+a)-Math.min(l,x),Math.max(t+b,y+h)-Math.min(y,t)];
        neighbor.confidence=(neighbor.confidence+row.confidence)/2;
      }else accepted.push({...row,box:row.box.slice(),cropped:true,lang:"ko",
        paddleFragment:letters===1&&row.confidence>=.85,group:"crop-paddle"});
    }
    const result=FerryDialogue.finish(accepted,width,height,()=>"ko","ko");
    for(const r of result)r.paddle=true;
    result.review=uncertain;
    return result;
  }
  return {scanner,regions};
})();
