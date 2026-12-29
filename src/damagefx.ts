import * as T from 'three';

export type ImpactZone='front'|'side'|'rear';
export type Hit={side:number;power:number;zone:ImpactZone};
export type Panel={mesh:T.Mesh;frame:T.Matrix4;original?:T.BufferGeometry;cache?:Float32Array;normalCache?:Float32Array;bounds?:T.Box3};
type Finish=T.MeshStandardMaterial|T.MeshPhongMaterial;
const clamp=(v:number,lo=0,hi=1)=>Math.max(lo,Math.min(hi,v));
const falloff=(q:number)=>q>=1?0:(1-q)**2*(1+2*q);

// The slot numbers are fixed, allowing a bounded shader loop and no growing
// damage lists. A centered collision remains centered, not assigned to one side.
const slots:readonly [ImpactZone,number][]=[['front',-1],['front',0],['front',1],['rear',-1],['rear',0],['rear',1],['side',-1],['side',1]];
export function damageState(){
 const hits:Hit[]=[],active={value:0},marks={value:slots.map(()=>new T.Vector4())};
 function sync(){
   active.value=hits.length;
   for(const [i,[zone,side]] of slots.entries()){
      const power=hits.find(v=>v.zone===zone&&v.side===side)?.power??0;
      marks.value[i].set(zone==='side'?.94*side:.48*side,.70,zone==='front'?2.20:zone==='rear'?-2.20:0,power);
   }
 }
 return {
   hits,active,marks,
   add(side:number,strength:number,zone:ImpactZone){
     if(!Number.isFinite(strength)||strength<.025)return false;
     const s=side<0?1:side>0?-1:zone==='side'?-1:0,p=clamp(strength);
     const old=hits.find(h=>h.side===s&&h.zone===zone);
     if(old){
       const next=1-(1-old.power)*(1-p*.68);if(next-old.power<.012)return false;old.power=next;
     }else hits.push({side:s,power:p,zone});
     sync();return true;
   },
   reset(){hits.length=0;sync();}
 };
}
export type DamageState=ReturnType<typeof damageState>;

// One continuous deformation in metre-scale body coordinates. It is applied
// equally to adjacent panel seams, tail lenses, bumpers and trim. No random
// per-vertex noise: two pieces sharing a point can never pull apart.
export function crushPoint(x:number,y:number,z:number,hits:readonly Hit[],out:T.Vector3){
 let dx=0,dy=0,dz=0;
 for(const hit of hits){
   const p=hit.power,side=hit.side;
   // Parking taps scuff the finish; significant displacement begins only
   // above a threshold. Curved compression and one broad folded crease.
   const crush=clamp((p-.10)/.90);if(!crush)continue;
   if(hit.zone==='side'){
     const q=((x-.96*side)/.73)**2+((y-.70)/.73)**2+(z/1.49)**2;
     const f=falloff(q);
     const crease=falloff(((z-.28)/.81)**2+((y-.91+.11*z)/.17)**2)*falloff(((x-.96*side)/.63)**2);
     // A fold at the upper edge of a concentrated side impact rather than
     // uniform balloon warping. Narrowly supported, continuous at the seams.
     const ridge=falloff(((z-.24)/.78)**2+((y-1.09+.13*z)/.19)**2)*falloff(((x-.96*side)/.63)**2);
     dx-=side*(.207*crush*f+.055*crush*crease-.026*crush*crush*ridge);
     dy+=.038*crush*f*(y-.62);
     dz+=.045*crush*f*(z-.1);
   }else{
     const end=hit.zone==='front'?1:-1,center=side*.48;
     const w=side===0?1.34:1.09;
     const q=((x-center)/w)**2+((y-.69)/1.03)**2+((z-2.22*end)/1.31)**2;
     const wheelEdge=falloff(((Math.abs(x)-.90)/.35)**2+((Math.abs(z)-1.45)/.62)**2+((y-.49)/.52)**2);
     const f=falloff(q)*(1-.80*wheelEdge);
     // Front/rear compression on the bumper and bonnet; the folded metal ridge
     // rises near the edge of the strike instead of oscillating across the car.
     dz-=end*.435*crush*f;
     dx+=(x-center)*.105*crush*f;
     const buckle=falloff(((x-center)/.93)**2+((y-.91)/.63)**2+((z*end-1.52)/.59)**2);
     const shear=falloff(((x-center)/.92)**2+((y-.84)/.45)**2+((z*end-1.81-(x-center)*side*.24)/.268)**2);
     // Collapsed front apron pushes a genuine broad ridge into the hood.
     dz-=end*.032*crush*crush*shear;
     dy+=.105*crush*crush*buckle+.032*crush*f+.032*crush*crush*shear;
   }
 }
 out.set(x+clamp(dx,-.26,.26),y+clamp(dy,-.075,.145),z+clamp(dz,-.49,.49));return out;
}
function affected(p:T.Vector3,hits:readonly Hit[]){
 for(const h of hits){
   if(h.power<.10)continue;
   if(h.zone==='side'){
     if(Math.abs(p.x-.96*h.side)<.74&&Math.abs(p.y-.70)<.74&&Math.abs(p.z)<1.50)return true;
   }else if(Math.abs(p.z-(h.zone==='front'?2.22:-2.22))<1.32&&Math.abs(p.x-.48*h.side)<1.35&&Math.abs(p.y-.69)<1.04)return true;
 }
 return false;
}

// Differential normal transport preserves the baked smoothing/tangents on
// untouched faces. The local Jacobian carries normals with the folded metal,
// instead of recomputing every normal and visibly altering the whole car.
export function crush(panel:Panel,hits:readonly Hit[]){
 const source=panel.original??panel.mesh.geometry;
 const raw=source.getAttribute('position'),srcNormal=source.getAttribute('normal');
 const v=new T.Vector3(),p=new T.Vector3(),tx=new T.Vector3(),ty=new T.Vector3(),tz=new T.Vector3();
 const inv=panel.frame.clone().invert(),outMat=new T.Matrix3().getNormalMatrix(inv),inMat=new T.Matrix3().getNormalMatrix(panel.frame),jac=new T.Matrix3(),n=new T.Vector3();
 if(!panel.cache){
   const points=new Float32Array(raw.count*3),normals=srcNormal?new Float32Array(raw.count*3):undefined;
   for(let i=0;i<raw.count;i++){
     v.fromBufferAttribute(raw,i).applyMatrix4(panel.frame).toArray(points,i*3);
     if(normals)n.fromBufferAttribute(srcNormal,i).applyMatrix3(inMat).normalize().toArray(normals,i*3);
   }
   panel.cache=points;panel.normalCache=normals;
 }
 const flat=panel.cache,normals=panel.normalCache;
 let changed=false;
 for(let i=0;i<raw.count;i++){if(affected(v.fromArray(flat,3*i),hits)){changed=true;break;}}
 if(!changed)return;
 if(!panel.original){
   panel.original=source;const copy=source.clone();
   const pos=new Float32Array(raw.count*3),normal=srcNormal?new Float32Array(raw.count*3):undefined;
   for(let i=0;i<raw.count;i++){v.fromBufferAttribute(raw,i).toArray(pos,i*3);if(normal)n.fromBufferAttribute(srcNormal,i).toArray(normal,i*3);}
   copy.setAttribute('position',new T.BufferAttribute(pos,3));
   if(normal)copy.setAttribute('normal',new T.BufferAttribute(normal,3));
   // Original tangents correspond to pristine surface, so derivative-built
   // normal maps are preferred when a cloned panel is actually deformed.
   if(copy.attributes.tangent)copy.deleteAttribute('tangent');
   panel.mesh.geometry=copy;
 }
 const dst=panel.mesh.geometry.attributes.position,dstNormal=panel.mesh.geometry.attributes.normal;
 const h=.0013,invH=1/h;
 for(let i=0;i<raw.count;i++){
   v.fromArray(flat,i*3);
   if(!affected(v,hits)){
     dst.setXYZ(i,raw.getX(i),raw.getY(i),raw.getZ(i));
     if(dstNormal&&srcNormal)dstNormal.setXYZ(i,srcNormal.getX(i),srcNormal.getY(i),srcNormal.getZ(i));
     continue;
   }
   const {x,y,z}=v;
   crushPoint(x,y,z,hits,p);v.copy(p).applyMatrix4(inv);
   dst.setXYZ(i,v.x,v.y,v.z);
   if(dstNormal&&normals){
     crushPoint(x+h,y,z,hits,tx).sub(p).multiplyScalar(invH);
     crushPoint(x,y+h,z,hits,ty).sub(p).multiplyScalar(invH);
     crushPoint(x,y,z+h,hits,tz).sub(p).multiplyScalar(invH);
     jac.set(tx.x,ty.x,tz.x,tx.y,ty.y,tz.y,tx.z,ty.z,tz.z).invert().transpose();
     n.fromArray(normals,i*3).applyMatrix3(jac).applyMatrix3(outMat).normalize();
     if(n.lengthSq()>.5)dstNormal.setXYZ(i,n.x,n.y,n.z);
   }
 }
 dst.needsUpdate=true;if(dstNormal)dstNormal.needsUpdate=true;
 // Keep local raycasting/culling accurate after dents.
 panel.mesh.geometry.computeBoundingBox();panel.mesh.geometry.computeBoundingSphere();
}
export function repair(panel:Panel){
 if(panel.original){panel.mesh.geometry.dispose();panel.mesh.geometry=panel.original;panel.original=undefined;}
 panel.cache=panel.normalCache=undefined;
}

type WearKind='paint'|'glass'|'trim';
export function installWear(mat:Finish,frame:T.Matrix4,state:DamageState,kind:WearKind){
 const previous=mat.onBeforeCompile,prevKey=mat.customProgramCacheKey();
 mat.onBeforeCompile=function(shader,renderer){
   previous.call(this,shader,renderer);
   shader.uniforms.damageFrame={value:frame};
   shader.uniforms.damageCount=state.active;
   shader.uniforms.damageMarks=state.marks;
   shader.vertexShader='uniform mat4 damageFrame; varying vec3 wearPoint;\n'+shader.vertexShader;
   shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nwearPoint=(damageFrame*vec4(transformed,1.)).xyz;');
   shader.fragmentShader=`uniform float damageCount; uniform vec4 damageMarks[8]; varying vec3 wearPoint;
      float wearHash(vec2 p){return fract(sin(dot(p,vec2(81.17,207.73)))*43758.55);}
      float wearNoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
        return mix(mix(wearHash(i),wearHash(i+vec2(1,0)),f.x),mix(wearHash(i+vec2(0,1)),wearHash(i+vec2(1,1)),f.x),f.y);}
   `+shader.fragmentShader;
   shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
   float abrasion=0.; float gouge=0.; float stress=0.; float fracture=0.;
   if(damageCount>.5) {
      for(int i=0;i<8;i++){
        vec4 m=damageMarks[i];
        if(m.w<.025)continue;
        bool fl=i<6;
        vec3 d=wearPoint-m.xyz;
        vec2 uv=fl?vec2(d.x,d.y):vec2(d.z,d.y);
        float dep=fl?abs(d.z):abs(d.x);
        vec2 extent=fl?vec2(.83,.42):vec2(1.13,.35);
        float center=length(uv/extent);
        float mask=(1.-smoothstep(.40,1.,center))*(1.-smoothstep(.32,.83,dep));
        // Contact marks are a handful of interrupted, mostly parallel scores.
        // Irregular pressure and staggered lengths prevent a grid / stipple look.
        vec2 track=uv;
        track.y+=.095*track.x+.012*sin(track.x*9.+float(i)*1.7);
        float row=floor(track.y*24.);
        float seed=wearHash(vec2(row,float(i)));
        float stripe=1.-smoothstep(.032+.028*seed,.105+.05*seed,abs(fract(track.y*24.)-(.29+.42*seed)));
        float taper=1.-smoothstep(.15,.48,abs(track.x+(seed-.5)*.78));
        float draw=smoothstep(.25,.57,wearNoise(vec2(track.x*9.,row*.42+float(i)*4.)));
        float rough=wearNoise(uv*vec2(5.5,16.)+float(i));
        float a=smoothstep(.18,.79,mask*m.w*(.42+.85*rough));
        abrasion=max(abrasion,a*(.54+.46*rough));
        gouge=max(gouge,mask*stripe*taper*draw*smoothstep(.25,.78,seed)*smoothstep(.025,.4,m.w));
        stress=max(stress,mask*smoothstep(.36,.93,m.w));
        ${kind==='glass'?`// Fracture rays start at this contact, not at a fixed global coordinate.
        vec2 cp=uv-vec2((wearHash(vec2(float(i),7.))-.5)*.09,(wearHash(vec2(float(i),5.))-.5)*.065);
        float radius=length(cp)+.0001,angle=atan(cp.y,cp.x);
        float reach=.10+.38*m.w;
        float sectors=(angle+.16*sin(radius*19.+float(i)))*1.114085;
        float rayDist=abs(fract(sectors+.5)-.5)*radius;
        float fw=min(.008,max(.001,fwidth(radius)));
        float radial=1.-smoothstep(.0012,.0027+fw,rayDist);
        float ring=abs(radius-(.088+.013*sin(angle*7.+float(i))));
        float branch=(1.-smoothstep(.0013,.0032+fw,ring))*smoothstep(.43,.64,wearNoise(7.*cp+float(i)));
        fracture=max(fracture,max(radial,branch*.85)*(1.-smoothstep(.035,reach,radius))*mask*smoothstep(.36,.89,m.w));
        `:''}
      }
   }
   ${kind==='paint'?`diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.080,.081,.079),abrasion*.72);
      // Fine bright exposed metal in a darker chipped primer/scuff bed.
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.32,.27,.25),clamp(gouge*.94+abrasion*.21,0.,.74));
      diffuseColor.rgb+=vec3(.045,.047,.045)*smoothstep(.35,.8,gouge);`
      :kind==='glass'?`float crack=fracture;
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.52,.61,.64),clamp(crack+gouge*.55,0.,.86));diffuseColor.a=max(diffuseColor.a,crack*.72);`
      : 'diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.055,.058,.06),abrasion*.55);'}
   `);
   shader.fragmentShader=shader.fragmentShader.replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\nroughnessFactor=mix(roughnessFactor,.88,clamp(abrasion+gouge,0.,1.));');
   shader.fragmentShader=shader.fragmentShader.replace('#include <lights_physical_fragment>',`#include <lights_physical_fragment>
    #ifdef USE_CLEARCOAT
     material.clearcoat*=1.-clamp(abrasion*.70+gouge,0.,1.);material.clearcoatRoughness=mix(material.clearcoatRoughness,.65,abrasion);
    #endif
    `);
   shader.fragmentShader=shader.fragmentShader.replace('#include <emissivemap_fragment>','#include <emissivemap_fragment>\ntotalEmissiveRadiance*=1.-stress*.82;');
 };
 mat.customProgramCacheKey=()=>prevKey+'/wear/'+kind;mat.needsUpdate=true;
}
