import {defineConfig} from 'vite';
import {readdirSync,readFileSync} from 'node:fs';
import {join,relative} from 'node:path';
import {gzipSync,gunzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';

// Separate player build for the interactive 3D island (`manor.html`).
function formalResources(){
 const root=join(process.cwd(),'public');
 const allowed=['audio','birthday','clouds','manor-v1','models','textures','ui'];
 const packed=new Set(JSON.parse(readFileSync(join(process.cwd(),'src/manor-v1/startup-packed.json'),'utf8')));
 const originals=JSON.parse(readFileSync(join(process.cwd(),'src/manor-v1/startup-integrity.json'),'utf8'));
 const authorContent=JSON.parse(readFileSync(join(process.cwd(),'src/manor-v1/author-content.json'),'utf8'));
 return{name:'formal-resources',buildStart(){
  const requiredMedia=['models/whale/humpback_albedo.png','models/whale/humpback_height.png'];
  for(const track of authorContent?.music?.tracks||[]){
   const asset=typeof track?.asset==='string'?track.asset.trim():'';
   if(asset)requiredMedia.push('manor-v1/'+asset);
  }
  for(const name of requiredMedia){
   let source;try{source=readFileSync(join(root,name));}catch{this.error('Missing runtime media: '+name);}
   if(!source.length)this.error('Empty runtime media: '+name);
  }
  if(authorContent?.cinematics?.enabled===true){
   for(const chapter of ['invitation','arrival','night','voyage','epilogue']){
    const name=`manor-v1/cinematics/${chapter}-remake-v2.mp4`;
    let source;try{source=readFileSync(join(root,name));}catch{this.error('Missing chapter film: '+name);}
    if(source.length<1024||source.toString('ascii',4,8)!=='ftyp')this.error('Invalid chapter film: '+name);
   }
  }
 },generateBundle(){
  const packing=[];
  const visit=dir=>{for(const e of readdirSync(dir,{withFileTypes:true})){
   const file=join(dir,e.name);if(e.isDirectory())visit(file);
   else if(e.isFile()){
    const name=relative(root,file).replaceAll('\\','/');
    if(name==='manor-v1/explorer-shared-identity.glb')continue;
    const source=readFileSync(file);this.emitFile({type:'asset',fileName:name,source});
    if(packed.has(name)){
     const compressed=gzipSync(source,{level:9});
     if(!gunzipSync(compressed).equals(source))throw Error('Lossless packing mismatch: '+name);
     this.emitFile({type:'asset',fileName:name+'.gz',source:compressed});
     const sha=b=>createHash('sha256').update(b).digest('hex');
     if(originals[name]?.rawBytes!==source.length||originals[name]?.rawSha256!==sha(source))throw Error('Startup integrity metadata mismatch: '+name);
     packing.push({path:name,rawBytes:source.length,packedBytes:compressed.length,rawSha256:sha(source),packedSha256:sha(compressed),restoresOriginalBytes:true});
    }
   }
  }};
  for(const dir of allowed)visit(join(root,dir));
  if(packing.length!==packed.size)throw Error('Missing packed startup resource');
  this.emitFile({type:'asset',fileName:'startup-packing-manifest.json',source:JSON.stringify({format:'gzip',level:9,assets:packing},null,2)});
 }};
}
export default defineConfig({base:'./',publicDir:false,plugins:[formalResources()],build:{outDir:'dist-manor-v1',target:'esnext',manifest:true,rollupOptions:{input:{manor:'manor.html'}}}});
