import * as T from './vendor/three.module.min.js';
let cache=null;
export async function measuredEnvironment(){
 if(cache)return cache;cache=(async()=>{const res=await fetch('./assets/learner-park-512.rgbe');if(!res.ok)throw Error('Environment texture missing');const data=new Uint8Array(await res.arrayBuffer());if(data.length!==512*256*4)throw Error('Environment texture has unexpected size');let rgba=new Uint16Array(data.length);
 for(let i=0;i<data.length;i+=4){let e=data[i+3],scale=e?Math.pow(2,e-136):0;rgba[i]=T.DataUtils.toHalfFloat(Math.min(65504,data[i]*scale));rgba[i+1]=T.DataUtils.toHalfFloat(Math.min(65504,data[i+1]*scale));rgba[i+2]=T.DataUtils.toHalfFloat(Math.min(65504,data[i+2]*scale));rgba[i+3]=T.DataUtils.toHalfFloat(1);}
 let tex=new T.DataTexture(rgba,512,256,T.RGBAFormat,T.HalfFloatType);tex.colorSpace=T.LinearSRGBColorSpace;tex.mapping=T.EquirectangularReflectionMapping;tex.flipY=true;tex.minFilter=T.LinearFilter;tex.magFilter=T.LinearFilter;tex.generateMipmaps=false;tex.needsUpdate=true;return tex;})();return cache;
}
