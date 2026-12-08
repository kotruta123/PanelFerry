/* SentencePiece ModelProto reader. Unknown fields are skipped using their wire type.
   Signed int32 fields in TrainerSpec may occupy ten bytes on the wire. */
class WireReader {
  constructor(bytes){this.bytes=bytes;this.view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);this.at=0;}
  invalid(){throw Error("The downloaded tokenizer data is incomplete or has an unsupported format.");}
  number(limit=0xffffffff){
    let n=0,scale=1;
    for(let i=0;i<5&&this.at<this.bytes.length;i++){
      const b=this.bytes[this.at++];n+=(b&127)*scale;
      if(!(b&128)){if(n>limit)this.invalid();return n;}
      scale*=128;
    }
    this.invalid();
  }
  skipInteger(){
    for(let i=0;i<10&&this.at<this.bytes.length;i++){
      const b=this.bytes[this.at++];if(i===9&&b>1)this.invalid();if(!(b&128))return;
    }
    this.invalid();
  }
  block(n){
    const start=this.at;if(n>this.bytes.length-start)this.invalid();
    this.at+=n;return this.bytes.subarray(start,this.at);
  }
  fields(visit){
    while(this.at<this.bytes.length){
      const tag=this.number(),field=Math.floor(tag/8),wire=tag%8;if(!field)this.invalid();
      if(visit(field,wire,this))continue;
      if(wire===0)this.skipInteger();
      else if(wire===1)this.block(8);
      else if(wire===2)this.block(this.number());
      else if(wire===5)this.block(4);
      else this.invalid();
    }
  }
  message(){return this.block(this.number());}
  float(){const at=this.at;this.block(4);return this.view.getFloat32(at,true);}
}
class Pieces {
  constructor(buffer,vocab){
    this.vocab=vocab;this.scores=new Map();this.trie=new Map();this.specials=new Map();this.minScore=0;
    this.dummy=true;this.spaces=true;this.escape=true;this.bpe=false;this.byteFallback=false;
    this.utf=new TextDecoder("utf-8");this.encoder=new TextEncoder();
    const bytes=new Uint8Array(buffer);if(!bytes.length||bytes.length>20*1024*1024)throw Error("The tokenizer file is empty or too large.");
    new WireReader(bytes).fields((f,w,r)=>{
      if(w!==2||![1,2,3].includes(f))return false;
      const v=r.message(),sub=new WireReader(v);
      if(f===2){
        sub.fields((k,t,q)=>{if(k===3&&t===0){const type=q.number();if(type!==1&&type!==2)throw Error("This segmentation model is not supported.");this.bpe=type===2;return true;}
          if(k===35&&t===0){this.byteFallback=!!q.number();return true;}return false;});
      }else if(f===3){
        sub.fields((k,t,q)=>{if(k===2&&t===2){this.charsmap=q.message();return true;}
          if(t!==0||k<3||k>5)return false;this[["dummy","spaces","escape"][k-3]]=!!q.number();return true;});
      }else{
        let word="",score=0,type=1;
        sub.fields((k,t,q)=>{if(k===1&&t===2){word=this.utf.decode(q.message());return true;}
          if(k===2&&t===5){score=q.float();return true;}if(k===3&&t===0){type=q.number();return true;}return false;});
        if(!word||!Number.isFinite(score))throw Error("A tokenizer entry could not be read.");
        if(type===4)this.specials.set(word,score);
        if(type===1||type===4){this.scores.set(word,score);this.minScore=Math.min(this.minScore,score);
          let node=this.trie;for(const ch of word){if(!node.has(ch))node.set(ch,new Map());node=node.get(ch);}node.set(null,[word,score,type]);}
      }
      return true;
    });
    if(!this.scores.size||!Number.isInteger(vocab["<unk>"]))throw Error("The tokenizer contains no usable vocabulary.");
    if(this.charsmap?.length){
      const b=this.charsmap;if(b.length<8)throw Error("Damaged normalization table.");
      const v=new DataView(b.buffer,b.byteOffset,b.byteLength),n=v.getUint32(0,true);
      if(n<4||n%4||n+4>=b.length)throw Error("Damaged normalization table.");
      this.units=new Uint32Array(n/4);for(let p=0;p<n;p+=4)this.units[p/4]=v.getUint32(p+4,true);
      this.replacements=b.subarray(n+4);
    }
  }
  normalize(txt){
    let s=String(txt);
    if(this.units){
      const raw=this.encoder.encode(s),out=[];let pos=0;
      const off=u=>(u>>>10)<<((u&512)>>>6);
      while(pos<raw.length){
        let node=off(this.units[0]),end=pos,match=-1;
        for(let j=pos;j<raw.length;j++){
          node=(node^raw[j])>>>0;if(node>=this.units.length)break;
          const unit=this.units[node];if((unit&0x800000ff)!==raw[j])break;
          node=(node^off(unit))>>>0;if(node>=this.units.length)break;
          if(unit&256){match=this.units[node]&0x7fffffff;end=j+1;}
        }
        if(match>=0){const stop=this.replacements.indexOf(0,match);if(stop<match)throw Error("Damaged normalization entry.");for(let i=match;i<stop;i++)out.push(this.replacements[i]);pos=end;}
        else{const byte=raw[pos],length=byte<128?1:byte<224?2:byte<240?3:4;for(let i=pos;i<Math.min(pos+length,raw.length);i++)out.push(raw[i]);pos+=length;}
      }
      s=this.utf.decode(Uint8Array.from(out));
    }else{s=s.normalize("NFKC");}
    s=s.replace(/[\t\n\r]/g," ");
    if(this.spaces)s=s.replace(/ +/g," ").replace(/^ | $/g,"");
    if(!s)return "";if(this.dummy)s=" "+s;
    return this.escape?s.replace(/ /g,"▁"):s;
  }
  ids(words){
    const out=[],unk=this.vocab["<unk>"];let previousUnknown=false;
    for(const w of words){
      if(Object.hasOwn(this.vocab,w)){out.push(this.vocab[w]);previousUnknown=false;continue;}
      if(this.byteFallback){const bs=[...this.encoder.encode(w)].map(b=>this.vocab["<0x"+b.toString(16).toUpperCase().padStart(2,"0")+">"]);
        if(bs.every(Number.isInteger)){out.push(...bs);previousUnknown=false;continue;}}
      if(!previousUnknown)out.push(unk);previousUnknown=true;
    }return out;
  }
  encode(txt){
    const chars=Array.from(this.normalize(txt));if(!chars.length)return [];
    if(this.bpe){
      const pieces=[];for(let i=0;i<chars.length;){let node=this.trie,word="",len=0;
        if(this.specials.size)for(let j=i;j<chars.length;j++){node=node.get(chars[j]);if(!node)break;const a=node.get(null);if(a?.[2]===4){word=a[0];len=j-i+1;}}
        pieces.push(len?word:chars[i]);i+=len||1;
      }
      while(pieces.length>1){let best=-Infinity,at=-1;
        for(let i=0;i<pieces.length-1;i++){if(this.specials.has(pieces[i])||this.specials.has(pieces[i+1]))continue;
          const score=this.scores.get(pieces[i]+pieces[i+1]);if(score!==undefined&&score>best){best=score;at=i;}}
        if(at<0)break;pieces.splice(at,2,pieces[at]+pieces[at+1]);
      }return this.ids(pieces);
    }
    const n=chars.length,best=new Float64Array(n+1).fill(-Infinity),back=new Array(n+1);best[0]=0;
    for(let i=0;i<n;i++){
      let node=this.trie,hasChar=false;
      for(let j=i;j<n;j++){
        node=node.get(chars[j]);if(!node)break;const term=node.get(null);
        if(!term)continue;const [word,score,type]=term;
        if(i===j)hasChar=true;
        const next=best[i]+(type===4?(j-i+1)*8:score);
        if(next>best[j+1]){best[j+1]=next;back[j+1]=[i,word];}
      }
      const unknownScore=best[i]+this.minScore-10;
      if(!hasChar&&unknownScore>best[i+1]){best[i+1]=unknownScore;back[i+1]=[i,chars[i]];}
    }
    const words=[];for(let j=n;j;){const [p,s]=back[j];words.push(s);j=p;}return this.ids(words.reverse());
  }
}

