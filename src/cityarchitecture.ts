import * as T from "three";
import {accentStages,cityAccent} from "./cityaccents.ts";
import {roomPlate} from "./cityrooms.ts";
import type {CityBuilding} from "./citygeometry.ts";
import type {UrbanAssets} from "./urbanassets.ts";
import type {StreetDetails} from "./citydetails.ts";
// Shared atlas; real recesses, piers, eaves, hip roof and balcony geometry.
// Stone, historic plaster and timber-tinted brick vary between attached
// wings at a building scale, rather than randomly recoloring single windows.
// Four separate construction families. Finishes are mineral, not painted
// on randomly by floor: warm lime render, precast/slab concrete, anodised
// metal and glazing, and ochre/brown brick. The trim remains lighter at night.
const palettes=[
 [0xd2b89d,0xe5d6bd,0xb3a38e,0x697f76],
 [0xb2b1a7,0xd7d7ca,0x969b98,0x586c73],
 [0x899aa1,0xc1ccca,0x707c81,0x455b67],
 [0xb08a70,0xd5c4a8,0x897d72,0x5a676c],
];
const districtStone=[
 [0xe3c7a6,0xc6a090,0xd2b8a0,0xb5bcaa,0xe4d5b9,0xc2b7a0],
 [0xd0cec0,0xb7bfc0,0xbd9e81,0xc0c1a8,0x9caab2,0xcec1ae],
 [0x78909b,0xa0a5a9,0x89999d,0x618493,0x95a498,0x8595a3],
 [0xc29277,0xb6aea1,0x9d7770,0xbfa482,0xb7b7ab,0xa28b78],
];
// Structural planes have coherent profiles at the scale of a street, not
// rows of unrelated ornament. Depths are metres relative to the parcel.
export function facadeProfile(kind:number,seed:number){
 const rhythm=(seed%3+3)%3;
 return {
  recession:[.46,.57,.42,.49][kind],
  // Historic rustication, articulated slab sections, office fins and the
  // deeper brick mullion of an old workshop all read at different cadence.
  pier:[.29,.21,.115,.39][kind],
  band:[.23,.29,.32,.27][kind],
  lower:[.27,.45,.24,.31][kind],
  rhythm,
  casing:kind===2?.06:kind===1?.10:.12
 };
}
const dice=(n:number)=>{const a=Math.imul(n+97,1597334677);return((a^(a>>>16))>>>0)/4294967295};
type V=[number,number,number];
type Wing={x:number,z:number,w:number,d:number,h:number,slot:number};
/** Connected street frontage with varying cornices. The plan stays within
 * existing collision parcels and can be evaluated without a browser. */
export function streetWings(p:CityBuilding,kind:number,height:number):Wing[]{
 const count=p.w>27?3:2,weights=Array.from({length:count},(_,i)=>.86+.30*dice(p.variant+i*2371)),sum=weights.reduce((a,b)=>a+b,0);
 let cur=-p.w*.5;const base=p.w;
 return weights.map((weight,i)=>{
   const w=base*weight/sum,x=cur+w*.5;cur+=w;
   const setback=(kind===0?.08:.04)+dice(p.variant*11+i*71)*.05,depth=p.d*(1-setback),z=-p.front*p.d*setback*.48;
   const shift=i===p.variant%count?0:Math.min(height*.32,kind===0?2.8+1.6*dice(p.variant+i*47):2+2.5*dice(p.variant+i*97));
   return{x,z,w:Math.max(3,w-.08),d:depth,h:Math.min(height,Math.max(kind===3?3.15:4.50,height-shift)),slot:(p.variant+i*5)%6};
 });
}
/** Human-scale, nonoverlapping frontages over the majority of a street wall. */
export function streetFrontages(span:number,seed:number,kind:number){
 const margin=Math.min(1.05,span*.07),count=Math.max(2,Math.min(5,Math.round((span-margin*2)/(kind===2?8.2:6.4)))),seam=.16;
 const width=(span-margin*2-(count-1)*seam)/count;
 return Array.from({length:count},(_,i)=>({left:-span*.5+margin+i*(width+seam),width,slot:(seed+i*3+Math.floor(seed/19))%8}));
}
export function archetype(p:CityBuilding){
 return Math.hypot(p.x,p.z)<1400&&p.style!==2&&p.variant%5<3?0:p.style===0?1:p.style===1?2:3;
}
export function architectureMaterial(assets:UrbanAssets){
 const c=document.createElement("canvas");c.width=c.height=1024;const q=c.getContext("2d")!,s=256;
 const fill=(col:string,x:number,y:number,w:number,h:number)=>{q.fillStyle=col;q.fillRect(x,y,w,h)};
 for(let i=0;i<16;i++){
   q.save();q.translate((i%4)*s,Math.floor(i/4)*s);
   if(i<4){
     // Neutralise the photo's hue before tinting in linear lighting with
     // coherent building-scale colours. Unlike the old all-concrete
     // treatment, smooth render and deep brick joints have different scale.
     q.save();q.filter="grayscale(1)";
     if(i===3)q.drawImage(assets.brick,0,0,s,s);
     else q.drawImage(assets.facade,0,0,s,s);
     q.restore();
     fill(["#e8e4d7b5","#c0c6c47b","#d8d8cf80","#c9b5a441"][i],0,0,s,s);
     if(i===0){
       // Soft render on old masonry; low-contrast surface aggregate rather
       // than every photo seam appearing as a tiled plaster grid.
       for(let n=0;n<640;n++)fill(n%2?"#7a746709":"#fff7e713",dice(n*237)*s,dice(n*107)*s,1+dice(n*41)*4,1+dice(n*103)*3);
     }else if(i===1){
       // Anodised panel, broad vertical sheen then a thin drained joint.
       const sheen=q.createLinearGradient(0,0,s,0);sheen.addColorStop(0,"#313d4745");sheen.addColorStop(.24,"#b8c2c32d");sheen.addColorStop(.8,"#d4dfe522");sheen.addColorStop(1,"#303a4447");q.fillStyle=sheen;q.fillRect(0,0,s,s);
       fill("#4b565f75",2,0,2,s);fill("#c4cbc354",4,0,2,s);
     }else if(i===2){
       fill("#40485051",0,1,s,4);fill("#e0e5df7a",0,5,s,1);
       fill("#434f5946",0,0,3,s);fill("#d3dfd84f",3,0,1,s);
     }else{
       // Slight salt efflorescence and diffuse moisture on actual brick
       // joints. No fake black outline per brick.
       const dry=q.createLinearGradient(0,s*.64,0,s);dry.addColorStop(0,"#0000");dry.addColorStop(.95,"#baaa8d32");q.fillStyle=dry;q.fillRect(0,s*.64,s,s*.36);
     }
     const mark=q.createLinearGradient(0,0,0,s);mark.addColorStop(0,"#28313824");mark.addColorStop(.10,"#6b675314");mark.addColorStop(.28,"#0000");mark.addColorStop(.95,"#0000");mark.addColorStop(1,"#4f555125");q.fillStyle=mark;q.fillRect(0,0,s,s);
   }else if(i<12){roomPlate(q,i);
   }else if(i===12){fill("#92999f",0,0,s,s);for(let n=0;n<10;n++){fill("#525b63",n*28,0,2,s);fill("#cfd4d6",n*28+2,0,1,s)}}
   else if(i===13){fill("#adb4bb",0,0,s,s);for(let n=0;n<1500;n++)fill("#ffffff20",dice(n*13)*s,dice(n*31)*s,1+dice(n*73)*2,1+dice(n*19)*3)}
   else if(i===14){fill("#62696d",0,0,s,s);for(let n=0;n<19;n++){fill("#394349",0,n*14,s,3);fill("#929a9e",0,n*14+3,s,2);}}
   else {fill("#a5aaab",0,0,s,s);
     const bevel=q.createLinearGradient(0,0,0,s);bevel.addColorStop(0,"#f1e8d734");bevel.addColorStop(.18,"#c0c4bd10");bevel.addColorStop(.86,"#5a66700f");bevel.addColorStop(1,"#28354138");q.fillStyle=bevel;q.fillRect(0,0,s,s);
     fill("#646c7270",0,0,s,3);fill("#d2d6cf63",0,3,s,1);}
   q.restore();
 }
 const t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;t.anisotropy=4;
 const mat=new T.MeshBasicMaterial({map:t,vertexColors:true,side:T.DoubleSide});
 // Room depth uses a view-dependent offset and box-side occlusion within the
 // same atlas cell. No alpha sorting, secondary texture or added draw call.
 mat.onBeforeCompile=shader=>{
   shader.vertexShader="attribute vec2 roomAxis; varying vec3 roomView;\n"+shader.vertexShader;
   shader.vertexShader=shader.vertexShader.replace("#include <project_vertex>",`#include <project_vertex>
    vec3 dirToEye=cameraPosition-(modelMatrix*vec4(transformed,1.)).xyz;
    vec2 wallU=roomAxis;
    roomView=vec3(dot(dirToEye.xz,wallU),dirToEye.y,abs(dot(dirToEye.xz,vec2(-wallU.y,wallU.x))));`);
   shader.fragmentShader="varying vec3 roomView;\n"+shader.fragmentShader;
   shader.fragmentShader=shader.fragmentShader.replace("#include <map_fragment>",`
     vec2 sampleAt=vMapUv;
     float jamb=0.; float rim=0.;
     if(roomView.z>.001 && vMapUv.y>.25 && vMapUv.y<.75){
       vec2 grid=vMapUv*4.,cell=floor(grid),uv=fract(grid);
       vec2 shift=clamp(-roomView.xy/max(roomView.z,.25),vec2(-2.2),vec2(2.2))*.135;
       vec2 hit=uv+shift;
       vec2 spill=max(max(-hit,hit-1.),0.);
       jamb=clamp(max(spill.x,spill.y)*4.4,0.,.70);
       vec2 faceHit=clamp(hit,vec2(.014),vec2(.986));
       sampleAt=(cell+faceHit)*.25;
       rim=clamp(length(shift)*.57,0.,.14);
     }
     vec4 atlasSample=texture2D(map,sampleAt);
     atlasSample.rgb=mix(atlasSample.rgb,vec3(.036,.054,.072),rim)*mix(1.,.51,jamb);
     diffuseColor*=atlasSample;`);
 };
 mat.customProgramCacheKey=()=>"eldar-facade-rooms-v1";return mat;
}
export class Architecture {
 readonly vertices:number[]=[];readonly uv:number[]=[];readonly colors:number[]=[];readonly roomAxis:number[]=[];readonly index:number[]=[];
 private current!:CityBuilding;private high=true;private clr=new T.Color();
 private rect(a:V,b:V,c:V,d:V,tile:number,col:number,shade:number){
   const p=this.current,cs=Math.cos(p.angle),sn=Math.sin(p.angle),u=tile%4/4,v=1-(Math.floor(tile/4)+1)/4,l=u+.0013,r=u+.2487,f=v+.0013,t=v+.2487;
   // The atlas is prelit for night. Darken construction surfaces, not
   // occupied windows; lower overlay opacity also preserves masonry detail.
   const night=tile>=8&&tile<12?1:tile>=4&&tile<8?.91:tile===15?.82:.81;
   this.clr.setHex(col).multiplyScalar(shade*night);
   const i=this.vertices.length/3;
   const dx=b[0]-a[0],dz=b[2]-a[2],len=tile>=4&&tile<12&&Math.abs(a[1]-b[1])<.001?Math.hypot(dx,dz):0,glassAxis=len>.0001;
   const ux8=glassAxis?Math.round(127*(cs*dx+sn*dz)/len):0,uz8=glassAxis?Math.round(127*(-sn*dx+cs*dz)/len):0;
   this.index.push(i,i+1,i+2,i,i+2,i+3);
   for(const [a0,ux,uy] of [[a,l,f],[b,r,f],[c,r,t],[d,l,t]] as const){
     this.vertices.push(p.x+a0[0]*cs+a0[2]*sn,a0[1],p.z-a0[0]*sn+a0[2]*cs);this.uv.push(ux,uy);this.colors.push(this.clr.r,this.clr.g,this.clr.b);this.roomAxis.push(ux8,uz8);
   }
 }
 private box(x:number,y:number,z:number,w:number,h:number,d:number,slot:number,col:number){
   const l=x-w*.5,r=x+w*.5,b=y-h*.5,t=y+h*.5,f=z+d*.5,k=z-d*.5;
   this.rect([l,b,f],[r,b,f],[r,t,f],[l,t,f],slot,col,.72);this.rect([r,b,k],[l,b,k],[l,t,k],[r,t,k],slot,col,.56);
   this.rect([r,b,f],[r,b,k],[r,t,k],[r,t,f],slot,col,.61);this.rect([l,b,k],[l,b,f],[l,t,f],[l,t,k],slot,col,.75);
   this.rect([l,t,k],[l,t,f],[r,t,f],[r,t,k],slot,col,.90);
 }
 private roof(x:number,y:number,z:number,w:number,d:number,rise:number){
   const x1=x-w/2,x2=x+w/2,z1=z-d/2,z2=z+d/2,peak=y+rise,a=x-w*.32,b=x+w*.32,c=0x84919b;
   this.rect([x1,y,z2],[x2,y,z2],[b,peak,z],[a,peak,z],12,c,.85);
   this.rect([x2,y,z1],[x1,y,z1],[a,peak,z],[b,peak,z],12,c,.76);
   this.rect([x1,y,z1],[x1,y,z2],[a,peak,z],[a,peak,z],12,c,.75);
   this.rect([x2,y,z2],[x2,y,z1],[b,peak,z],[b,peak,z],12,c,.67);
 }
 // Extrude the *actual* skyline, not a flat ornament pasted on a box.
 // Profile runs left to right with a flat base. Repeated steep glazed rises
 // on workshop roofs face north in local space, with a masonry end gable.
 private roofMonitor(x:number,y:number,z:number,w:number,d:number,rise:number,teeth:number,frontSign:number,wall:number){
   const face=z+frontSign*d*.5,back=z-frontSign*d*.5,interval=w/teeth,l=x-w*.5;
   for(let i=0;i<teeth;i++){
    const a=l+i*interval,b=a+interval*.25,c=a+interval,top=y+rise;
    for(const [zz,light] of [[face,.94],[back,.63]] as const)this.rect([a,y,zz],[c,y,zz],[b,top,zz],[b,top,zz],3,wall,light);
    this.rect([b,top,face],[c,y,face],[c,y,back],[b,top,back],12,0x80939d,.88);
    this.rect([a,y,back],[a,y,face],[b,top,face],[b,top,back],5,0xb5c6cb,.98);
    const bars=this.high?4:2;
    for(let j=0;j<=bars;j++){
      const zz=face+(back-face)*j/bars,k=zz+(j===bars?1:-1)*frontSign*.09;
      this.rect([a,y+.012,k],[a,y+.012,zz],[b,top+.015,zz],[b,top+.015,k],15,0x7f9199,.87);
    }
    this.rect([b-.06,top+.014,face],[b+.12,top+.014,face],[b+.12,top+.014,back],[b-.06,top+.014,back],15,0xafbdc0,.95);
   }
 }
 // Chamfered mansard with inset dormers and standing seams. The front
 // profile has two slopes, so even an entirely unlit roof has a real eave.
 private mansard(wg:Wing,y:number,sign:number,col:number){
   const {x,z,w,d}=wg,rise=Math.min(3.55,w*.32,d*.29),hip=Math.min(w*.16,1.9);
   const ring=(sx:number,sz:number,h:number):V[]=>[[-1,1],[1,1],[1,-1],[-1,-1]].map(([i,j])=>[x+i*sx*.5,h,z+j*sz*.5]);
   const e=ring(w+.06,d+.06,y),k=ring(w-hip,d-Math.min(d*.28,3.8),y+rise*.78),c=ring(w-hip*1.72,d*.41,y+rise);
   for(let i=0;i<4;i++){const j=(i+1)%4;this.rect(e[i],e[j],k[j],k[i],12,0x758785,i%2?.86:.98);this.rect(k[i],k[j],c[j],c[i],12,0x8c9996,.84);}
   this.rect(c[0],c[1],c[2],c[3],12,0x8c9996,.94);
   const count=w>10.9?2:1,depth=Math.min(d*.07,.7);
   for(let i=0;i<count;i++){
    const cx=x+(i-(count-1)*.5)*w*.36,cz=z+sign*(d*.5-depth),face=cz+sign*.22,behind=cz-sign*1.12,span=Math.min(1.66,w*.20),bottom=y+.13,lintel=y+rise*.51,crown=lintel+.48,l=cx-span*.5,r=cx+span*.5;
    this.rect([l,bottom,face],[r,bottom,face],[r,lintel,face],[l,lintel,face],15,col,.85);
    this.rect([l+.14,bottom+.14,face+sign*.012],[r-.14,bottom+.14,face+sign*.012],[r-.14,lintel-.08,face+sign*.012],[l+.14,lintel-.08,face+sign*.012],(wg.slot+i)%3===0?9:5,0xdedbc8,.96);
    this.rect([l,lintel,face],[r,lintel,face],[cx,crown,face],[cx,crown,face],0,col,.91);
    this.rect([l-.12,lintel,face+sign*.09],[cx,crown+.04,face+sign*.09],[cx,crown+.04,behind],[l-.12,lintel,behind],12,0x657879,.91);
    this.rect([cx,crown+.04,face+sign*.09],[r+.12,lintel,face+sign*.09],[r+.12,lintel,behind],[cx,crown+.04,behind],12,0x80908f,.96);
   }
 }
 // Prefabricated stair tower: split landings in a continuous vertical
 // recess distinguish a stairwell from neighboring flats, even at distance.
 private stairwell(x:number,z:number,w:number,d:number,y:number,h:number,sign:number,col:number,seed:number){
   if(h-y<5.2)return;
   const cw=Math.min(3.6,w*.34),center=x+(seed%2?1:-1)*w*.19,face=z+sign*(d*.5+.035),front=face+sign*.22,behind=face-sign*.72,bottom=y+.15,cap=h+1.55,steps=Math.max(2,Math.round((cap-bottom)/3.12));
   this.rect([center-cw*.5,bottom,front],[center+cw*.5,bottom,front],[center+cw*.5,cap,front],[center-cw*.5,cap,front],2,col,.82);
   for(const e of [-1,1]){const xx=center+cw*.5*e;this.rect([xx,bottom,behind],[xx,bottom,front],[xx,cap,front],[xx,cap,behind],15,col,.64);}
   const strip=cw*.31,face2=front+sign*.02;
   for(let j=0;j<steps;j++){
     const yy=bottom+(j+.21)*(cap-bottom)/steps,hh=(cap-bottom)/steps*.47,land=center+(j%2?1:-1)*cw*.13,hol=j%3===seed%3;
     this.rect([land-strip*.5,yy,face2],[land+strip*.5,yy,face2],[land+strip*.5,yy+hh,face2],[land-strip*.5,yy+hh,face2],hol?9:5,hol?0xdbd3b3:0xc2cccf,hol?.90:.76);
   }
   this.box(center,cap+.15,face-sign*d*.095,cw+.38,.30,d*.2+.53,12,0x79868a);
 }
 // A canted oriel has three genuinely differently oriented panes. The full
 // polygon has a shallow lower corbel and cornice: no new collidable volume
 // at pedestrian height. On glass offices it becomes a larger splayed atrium.
 private foldedBay(wg:Wing,b:number,t:number,kind:0|2,sign:number,col:number,seed:number){
  if(t-b<(kind===0?5.5:6.5))return;
  const w=Math.min(wg.w*(kind===0?.37:.43),kind===0?4.5:12),shift=kind===0?0:((seed%2)*2-1)*wg.w*.13,x=wg.x+shift,z=wg.z+sign*wg.d*.5,
        reach=Math.min(kind===0?1.25:2.36, Math.max(.18,this.current.d*.5+.28-sign*z));
  const edge=[[-w*.53,0],[-w*.33,reach],[w*.31,reach],[w*.53,0]],nr=Math.max(2,Math.round((t-b)/(kind===0?3.45:3.74))),pitch=(t-b)/nr;
  const path=(a:number[],b:number[],u:number,y:number,offset=0):V=>[x+a[0]+(b[0]-a[0])*u,y,z+sign*(a[1]+(b[1]-a[1])*u+offset)];
  for(let i=0;i<3;i++){
   const a=edge[i],k=edge[i+1],lit=(seed+i)%5,side=i===1?1.03:i===0?.82:.70;
   const q=(l:number,r:number,bot:number,top:number,offset:number,slot:number,color:number,intensity=side)=>
     this.rect(path(a,k,l,bot,offset),path(a,k,r,bot,offset),path(a,k,r,top,offset),path(a,k,l,top,offset),slot,color,intensity);
   this.rect([x+a[0],b-.38,z],[x+k[0],b-.38,z],path(a,k,1,b),path(a,k,0,b),kind===0?0:15,col,side*.8);
   for(let j=0;j<nr;j++){
    const yy=b+j*pitch,litPane=kind===0?(j+lit)%4===0:(j+Math.floor(seed/5))%5===1,win=(litPane?8:4)+(i+j+seed)%4;
    q(0,1,yy,yy+pitch,0,kind===0?0:15,col);
    q(kind===0?.12:.025,kind===0?.88:.975,yy+pitch*(kind===0?.21:.12),yy+pitch*.85,.016,win,0xe3e6e1);
    if(i===1&&this.high)q(.485,.511,yy+pitch*.15,yy+pitch*.85,.035,15,kind===0?col:0x5d7079);
    // The narrow second drip lip is subpixel at the far tier.
    if(this.high||j%2===0)q(0,1,yy+pitch*.9,yy+pitch*.96,.05,15,col,side*1.12);
   }
   q(-.016,1.016,t-.07,t+.13,.055,15,col,side*1.13);
   this.rect(path(a,k,0,t+.13,.055),path(a,k,1,t+.13,.055),[x+k[0],t+.22,z],[x+a[0],t+.22,z],12,0x84949a,.99);
  }
 }
 private facade(x:number,z:number,w:number,d:number,y:number,h:number,kind:number,pal:number[],seed:number,details?:StreetDetails,partySides=0){
   const B=this.current,profile=facadeProfile(kind,seed),
     // The high-rise above a stone podium is a curtain wall, not a second
     // precast housing grid. Keep the low-rise and podium exactly as built.
     officeTower=kind===2&&B.h>=25&&y>0,ground=y===0?Math.min(h*.89,kind===0?4.1:kind===3?4.2:3.6):0,upper=h-ground,floors=Math.max(1,Math.round(upper/(kind===1?3.13:3.5))),pitch=upper/floors;
   for(let face=0;face<4;face++){
    const span=face%2?d:w,nx=[0,1,0,-1][face],nz=[1,0,-1,0][face],tx=nz,tz=-nx,depth=(face%2?w:d)*.5,back=depth-(officeTower?.34:profile.recession);
    const front=(face===0&&B.front>0)||(face===2&&B.front<0),fine=this.high&&(front||face%2===1&&kind===2),shade=[.91,.79,.69,.85][face],wall=pal[0],edge=pal[1],tile=kind===3?3:kind===0?0:kind===1?2:1;
    // The street side is a constructed facade, not a row of dark textures
    // intersecting a flat wall. Continuous masonry piers, a true recess and
    // full-width spandrels are much cheaper than four bevels for every pane.
    const layered=(front||fine&&kind===2)&&upper>.7;
    const windowRatio=officeTower?.945:kind===2?.88:kind===0?.53:kind===3?.67:.69;
    const commercial=!!ground&&!!details&&(front||((kind===0||kind===3)&&face%2===1&&seed%5===1));
    const P=(u:number,v:number,ext:number):V=>[x+tx*u+nx*ext,v,z+tz*u+nz*ext];
    const q=(l:number,b:number,r:number,t:number,dep:number,slot:number,col:number,light=shade)=>this.rect(P(l,b,dep),P(r,b,dep),P(r,t,dep),P(l,t,dep),slot,col,light);
    const trim=(l:number,b:number,r:number,t:number,inner:number,outer:number,slot:number,col:number)=>{
      if(t<=b)return;
      q(l,b,r,t,outer,slot,col);
      this.rect(P(l,b,inner),P(l,b,outer),P(l,t,outer),P(l,t,inner),slot,col,shade*.72);
      this.rect(P(r,b,outer),P(r,b,inner),P(r,t,inner),P(r,t,outer),slot,col,shade*.84);
      this.rect(P(l,t,outer),P(r,t,outer),P(r,t,inner),P(l,t,inner),slot,col,shade*1.12);
    };
    // Internal side walls of the attached row remain physically closed.
    // They are party walls, not costly hidden rows of windows behind another
    // building. The exposed upper edge still reads as real masonry.
    if((face===1&&(partySides&1))||(face===3&&(partySides&2))){
      q(-span*.5,y,span*.5,y+h,back,tile,wall);
      trim(-span*.5,y+h-.14,span*.5,y+h,back,depth+.045,15,edge);
      continue;
    }
    const bays=Math.max(2,Math.round(span/(kind===0?3.2:kind===3?3.8:kind===2?2.85:3.55))),bw=span/bays;
    const bottomY=y+ground,topY=y+h;
    if(layered){
      // A single darker rear wall sits under the construction. Wide piers
      // and structural spandrels project from it, leaving the glass behind.
      q(-span*.5,bottomY,span*.5,topY,back,tile,wall,shade*.75);
      const pierWidth=Math.min(bw*.47,Math.max(officeTower?.105:profile.pier*1.50,bw*(1-windowRatio)*.84));
      const cladding=officeTower?new T.Color(pal[3]).lerp(new T.Color(wall),.34).getHex():new T.Color(wall).lerp(new T.Color(edge),kind===2?.44:.37).getHex();
      for(let n=0;n<=bays;n++){
        const mid=-span*.5+n*bw,l=Math.max(-span*.5,mid-pierWidth*.5),r=Math.min(span*.5,mid+pierWidth*.5);
        const oversize=n===0||n===bays||kind===0&&n%3===profile.rhythm||kind===1&&n%3===profile.rhythm;
        const section=kind===1&&(n+profile.rhythm)%4===2&&n>0&&n<bays;
        const tint=officeTower?(oversize?0xa9b8ba:cladding):section?new T.Color(cladding).lerp(new T.Color(pal[3]),.30).getHex():oversize?edge:cladding,
              ext=depth+(oversize?.055:.015);
        trim(l,bottomY+.015,r,topY-.07,back,ext,kind===2?15:tile,tint);
        if(oversize&&fine&&kind===0&&n>0&&n<bays){
          q(l-.055,bottomY+.025,r+.055,bottomY+.20,ext+.055,15,edge);
          q(l-.045,topY-.38,r+.045,topY-.17,ext+.07,15,edge);
        }
      }
      const under=officeTower?.072:kind===2?.10:kind===1?.11:.23,over=officeTower?.094:.17;
      for(let j=0;j<=floors;j++){
        const level=bottomY+j*pitch,min=Math.max(bottomY,level-pitch*over),max=Math.min(topY,level+pitch*under-.018);
        if(max<=min)continue;
        const strong=(kind===0&&j%2===0)||(kind===1&&(j===0||j===floors))||kind===2;
        const outer=depth-(strong?.022:.068),
          col=officeTower?new T.Color(cladding).lerp(new T.Color(0x788d99),j%3===0?.4:.16).getHex():strong?cladding:wall;
        q(-span*.5,min,span*.5,max,outer,kind===2?1:tile,col);
        this.rect(P(-span*.5,max,outer),P(span*.5,max,outer),P(span*.5,max,back),P(-span*.5,max,back),15,kind===2?edge:col,shade*.93);
        if(fine&&j>0&&j<floors&&strong){
          if(!officeTower)q(-span*.5,min+.04,span*.5,min+.09,depth+.045,15,edge,shade*.93);
          else if(j%3===0)q(-span*.5,min+.038,span*.5,min+.065,depth+.026,15,0xc0caca,shade*.98);
        }
      }
    }
    for(let n=0;n<bays;n++){
     const l=-span*.5+n*bw,r=l+bw,u=(l+r)*.5;
     if(ground){
      // Taller rusticated/stone podium below a glazed or rendered
      // upper facade. Keep storefronts deeply seated behind the door casing.
      const groundCol=new T.Color(wall).lerp(new T.Color(pal[2]),.47).getHex();
      q(l,y,r,y+ground,back,kind===0?0:tile,groundCol);
      if(!commercial)q(l,.59,r,.89,depth+.032,15,pal[2]);
      if(!commercial){const gw=bw*(kind===3?.79:.60);
        q(u-gw*.5,y+.26,u+gw*.5,y+ground*.73,back+.02,kind===3?14:7+(n+seed)%2,0xc0c7ca,shade*.73);
        trim(u-gw*.5-.09,y+.26,u-gw*.5,y+ground*.79,back,depth,15,edge);
        trim(u+gw*.5,y+.26,u+gw*.5+.09,y+ground*.79,back,depth,15,edge);}
     }
     for(let i=0;i<floors&&upper>.7;i++){
      const b=y+ground+i*pitch;
      if(!layered)q(l,b,r,b+pitch,back,tile,wall);
      const occupied=dice(seed+face*101+n*151+i*311)<(kind===2?.26:kind===1?.30:kind===3?.28:.35)*(i===0?1.12:1)*(dice(seed*7+Math.floor(n/2)*67)>.73?.72:1.04),
        on=officeTower?dice(seed*5+face*177+i*311+Math.floor(n/2)*163)<.32||dice(seed*13+face*31+i*571+n*223)>.94:occupied,
        rv=Math.floor(dice(n*533+face*113+i*27+seed)*4),room=kind===2?(rv===3?3:2):kind===3?(rv<2?1:3):rv,
        glass=(on?8:4)+room,balcony=kind===1&&front&&((n+seed%3)%4===1||(n+seed%3)%4===2)&&i<10,
        glassCol=officeTower?(on?0xffffff:0xe1e8eb):kind===2?(on?0xf2eee3:0xc2d5dc):kind===3?(on?0xeedbc1:0xcbd6d8):0xffffff,
        glassShade=officeTower&&on?shade*1.23:shade;
      const top=b+pitch*(officeTower?.90:.82),bottom=b+pitch*(officeTower?.074:kind===2?.10:balcony?.14:.24),ww=bw*(officeTower?.95:kind===2?.89:kind===0?.53:kind===3?.67:balcony?.74:.69),wl=u-ww*.5,wr=u+ww*.5;
      if(kind===0&&fine&&i===0&&n%2===0){
        const rise=Math.min(ww*.43,pitch*.22),rad=ww*.5,base=top-rise;
        q(wl,bottom,wr,base,back+.015,glass,glassCol);
        for(let j=0;j<6;j++){
          const a=Math.PI-j*Math.PI/6,k=Math.PI-(j+1)*Math.PI/6,ua=u+Math.cos(a)*rad,ub=u+Math.cos(k)*rad,va=base+Math.sin(a)*rise,vb=base+Math.sin(k)*rise;
          this.rect(P(ua,base,back+.016),P(ub,base,back+.016),P(ub,vb,back+.016),P(ua,va,back+.016),glass,glassCol,shade);
          this.rect(P(ua,va,depth),P(ub,vb,depth),P(u+Math.cos(k)*(rad+.115),base+Math.sin(k)*(rise+.13),depth),P(u+Math.cos(a)*(rad+.115),base+Math.sin(a)*(rise+.13),depth),15,edge,shade);
        }
        q(wl-.11,bottom,wl,base,depth,15,edge);q(wr,bottom,wr+.11,base,depth,15,edge);
      }else {
        q(wl,bottom,wr,top,back+.014,glass,glassCol,glassShade);
        if(fine&&kind!==2&&i<5&&!layered){q(wl-.09,bottom,wl,top+.055,depth,15,edge);q(wr,bottom,wr+.09,top+.055,depth,15,edge);}
        if(layered&&fine&&kind!==2&&i<3){
          q(wl-.09,bottom-.055,wr+.09,bottom,depth-.08,15,edge);
          this.rect(P(wl-.09,bottom,depth-.08),P(wr+.09,bottom,depth-.08),P(wr+.09,bottom,back+.015),P(wl-.09,bottom,back+.015),15,edge,shade*.87);
        }
        else if(kind===2&&fine){
          if(officeTower)q(wl-.014,bottom,wl+.023,top,back+.027,15,0xbecbce,shade*.97);
          else q(wl-.026,bottom,wl+.039,top,depth,15,edge);
        }
      }
      if(fine&&kind!==2){
        q(u-.028,bottom,u+.028,top,back+.026,15,0x30363c,shade*.66);
        if(i<6&&!layered)q(wl-.14,bottom-.09,wr+.14,bottom,depth,15,edge);
      }
      if(balcony){
        const o=depth+Math.min(.48,bw*.19),lo=l+.13,hi=r-.13;
        if(this.high)trim(lo,b+pitch*.12,hi,b+pitch*.19,depth,o,15,pal[2]);else q(lo,b+pitch*.12,hi,b+pitch*.19,o,15,pal[2]);
        // Enclosed Soviet loggias alternate with open ones in vertical
        // stacks, rather than a random pattern of flats on every floor.
        const enclosed=(n+seed)%3===0&&i!==1;
        q(lo,b+pitch*.19,hi,b+pitch*.42,o,2,enclosed?pal[2]:pal[1]);
        q(lo,b+pitch*.42,hi,b+pitch*.45,o+.025,15,edge);
        if(this.high&&i<5){
          this.rect(P(lo,b+pitch*.19,depth),P(lo,b+pitch*.19,o),P(lo,b+pitch*.42,o),P(lo,b+pitch*.42,depth),2,pal[1],shade*.69);
          this.rect(P(hi,b+pitch*.19,o),P(hi,b+pitch*.19,depth),P(hi,b+pitch*.42,depth),P(hi,b+pitch*.42,o),2,pal[1],shade*.81);
        }
        if(enclosed){q(lo,b+pitch*.45,hi,b+pitch*.85,o,5+(i%2),0xadbcb8,.85);q(u-.046,b+pitch*.45,u+.046,b+pitch*.86,o+.008,15,edge);}
        else if(this.high&&i<6){q(lo,b+pitch*.47,hi,b+pitch*.49,o+.032,15,0x687a80);q(lo+.05,b+pitch*.4,lo+.09,b+pitch*.49,o+.02,15,0x74818a); }
      }
     }
     const start=y+(commercial?ground+.12:.12),stop=y+h-.12;
     if(!layered&&kind===2&&n%(this.high?2:4)===0)trim(l+.018,start,l+.1,stop,back,depth+.07,15,edge);
     else if(!layered&&((kind===0&&fine)||(kind===3&&this.high&&n%2===0)||n%3===0))trim(l+.025,start,l+(kind===0?.35:.23),stop,back,depth,15,edge);
    }
    if(ground)trim(-span*.5,y+ground-.10,span*.5,y+ground+.12,back,depth+.055,15,pal[2]);
    for(let j=kind===0?2:1;j<floors;j+=kind===0?2:1){const level=y+ground+j*pitch;
      if(kind===0&&!layered)trim(-span*.5,level-.08,span*.5,level+.065,back,depth+.03,15,pal[2]);
      else if(kind===2&&!layered){
        // A continuous opaque spandrel and bright drip edge read as office
        // floors; mullions and recessed panes are not a second residential grid.
        q(-span*.5,level-.23,span*.5,level+.09,depth+.032,15,0x71858c);
        if(fine&&j%3===0)trim(-span*.5,level-.05,span*.5,level+.04,back,depth+.32,15,pal[2]);
      }}
    const cornice=kind===0?.36:kind===3?.27:kind===1?.23:.17;
    trim(-span*.5,topY-cornice-.14,span*.5,topY-.14,back,depth+cornice*.40,15,pal[2]);
    trim(-span*.5,topY-.14,span*.5,topY,back,depth+cornice,15,edge);
    if(commercial&&details){
     const top=ground-.28,lower=.28,shopH=Math.max(.85,top-lower);
     for(const f of streetFrontages(span,seed+face*137,kind)){
      const u=f.left+f.width*.5,pos=P(u,lower+shopH*.50,back+.043),cs=Math.cos(B.angle),sn=Math.sin(B.angle);
      // Recessed doors, sign over the actual shop width, and real stone piers
      // between units. A corner block can wrap its front onto the side street.
      details.panel(B.x+pos[0]*cs+pos[2]*sn,pos[1],B.z-pos[0]*sn+pos[2]*cs,f.width-.09,shopH,B.angle+face*Math.PI/2,f.slot);
      // Folded metal shop canopy has a visible underside, fascia and
      // return at either end; units not open at night keep their shutter.
      if((f.slot===1||f.slot===3||f.slot===6)&&kind!==2){
       const left=f.left+.09,right=f.left+f.width-.09,from=back+.08,to=depth+.46,hh=top+.045,
             fabric=f.slot===3?0x7b3936:f.slot===6?0x485b4d:0x705952;
       this.rect(P(left,hh+.14,from),P(right,hh+.14,from),P(right,hh-.01,to),P(left,hh-.01,to),15,fabric,1.05);
       q(left,hh-.15,right,hh-.015,to,15,fabric,.81);
       this.rect(P(left,hh+.14,from),P(left,hh-.15,to),P(left,hh-.008,to),P(left,hh-.008,to),15,fabric,.82);
       this.rect(P(right,hh+.14,from),P(right,hh-.15,to),P(right,hh-.008,to),P(right,hh-.008,to),15,fabric,.67);
      }
      const pier=kind===0?.20:kind===3?.23:kind===2?.10:.17;
      if(this.high){
       trim(f.left-pier,lower,f.left+.08,top,back,depth+.045,kind===2?15:tile,pal[1]);
       trim(f.left+f.width-.08,lower,f.left+f.width+pier,top,back,depth+.045,kind===2?15:tile,pal[1]);
       q(f.left,top-.045,f.left+f.width,top+.008,depth+.055,15,pal[2]);
      }else q(f.left-pier,lower,f.left+.08,top,depth,15,pal[1]);
      q(f.left,lower-.14,f.left+f.width,lower,back+.064,15,0x727c83);
     }
     trim(-span*.5+.09,top+.07,span*.5-.09,top+.19,back,depth+.27,15,pal[2]);
     trim(-span*.5+.13,top+.13,span*.5-.13,top+.20,back,depth+.035,15,pal[1]);
    }
   }
   this.box(x,y+h+.04,z,w+.14,.12,d+.14,13,0x8b969e);
 }
 // The occasional lime-rendered gable of an otherwise modest roof:
 // a real front-facing pediment whose sheet-metal returns merge into the
 // hip behind it; an attic opening is cut visibly into its small elevation.
 private pediment(wg:Wing,y:number,sign:number,col:number){
   const rise=Math.min(2.6,wg.w*.17)*.90,width=wg.w*.56,left=wg.x-width*.5,right=wg.x+width*.5,face=wg.z+sign*(wg.d*.5-.13),back=face-sign*Math.min(wg.d*.19,2.1);
   const p=(u:number,h:number,z=face):V=>[u,h,z],y0=y+.06,cap=y0+rise,mid=wg.x,bright=new T.Color(col).lerp(new T.Color(0xe4d6be),.46).getHex();
   this.rect(p(left,y0),p(right,y0),p(mid,cap),p(mid,cap),0,col,.93);
   for(const [a,b] of [[left,mid],[mid,right]]){
     const ah=a===mid?cap:y0,bh=b===mid?cap:y0;
     this.rect(p(a,ah+.08,face+sign*.09),p(b,bh+.08,face+sign*.09),p(b,bh,back),p(a,ah,back),12,0x7d938d,.91);
     this.rect(p(a,ah-.095,face+sign*.094),p(b,bh-.095,face+sign*.094),p(b,bh+.055,face+sign*.094),p(a,ah+.055,face+sign*.094),15,bright,1);
   }
   const rr=Math.min(rise*.23,.45),cy=y0+rise*.38;
   for(let j=0;j<12;j++){
     const a=j*Math.PI/6,k=(j+1)*Math.PI/6;
     const P=(theta:number,r:number):V=>p(mid+Math.cos(theta)*r,cy+Math.sin(theta)*r,face+sign*.021);
     this.rect(P(a,rr),P(k,rr),p(mid,cy,face+sign*.021),p(mid,cy,face+sign*.021),5,0xc0cfcb,.85);
     this.rect(P(a,rr),P(k,rr),P(k,rr+.085),P(a,rr+.085),15,bright,.97);
   }
 }
 // The northern ring has one authored 1950s-inspired clock tower beyond
 // the old gantry. It is an architectural landmark on an existing pad,
 // not a billboard or a new wall in the carriageway.
 private clockTower(p:CityBuilding,details:StreetDetails){
   const q=accentStages(p)!,s=p.variant,pal=[0xbba18b,0xd8c6a9,0xc0ad96,0x596566];
   this.facade(0,0,q[0].w,q[0].d,0,q[0].height,0,pal,s,details);
   for(const side of [-1,1]){
    const x=side*p.w*.313,w=p.w*.23;
    this.facade(x,0,w,p.d*.80,10.4,3.8,0,pal,s+side+6);
    this.box(x,14.33,0,w+.12,.30,p.d*.81,15,0xc4b9a2);
   }
   this.facade(0,0,q[2].w,q[2].d,10.4,q[2].height-10.4,0,pal,s+51);
   this.facade(0,0,q[3].w,q[3].d,30.3,q[3].height-30.3,0,pal,s+83);
   // Strong central shaft with genuinely stepped cornices and corner piers.
   for(const [w,d,y] of [[q[2].w,q[2].d,29.9],[q[3].w,q[3].d,43.85]]){
     this.box(0,y,0,w+.39,.34,d+.39,15,0xe4d0b1);
     this.box(0,y+.34,0,w+.24,.32,d+.24,15,0xb6a997);
   }
   const w=q[4].w,d=q[4].d,b=44.2,top=50.1,mid=46.82;
   this.box(0,(b+top)*.5,0,w,top-b,d,0,0xa99d8d);
   this.box(0,b+.2,0,w+.25,.40,d+.25,15,0xe1cfb1);
   this.box(0,top-.24,0,w+.48,.48,d+.48,15,0xc8beac);
   // Four clock faces (front, back and both ends) are real concentric geometry,
   // so the landmark still reads from the opposite carriageway.
   const circle=(n:number)=>Math.PI*2*n/24;
   for(let f=0;f<4;f++){
    const nx=[0,1,0,-1][f],nz=[1,0,-1,0][f],tx=nz,tz=-nx,dep=(f%2?w:d)*.5,r=Math.min(1.47,(f%2?d:w)*.24);
    const P=(u:number,y:number,offset:number):V=>[tx*u+nx*(dep+offset),y,tz*u+nz*(dep+offset)];
    const shade=[1.20,.95,.79,1.05][f],panel=0xe5d6be;
    for(let j=0;j<24;j++){
      const a=circle(j),z=circle(j+1),ax=Math.sin(a),ay=Math.cos(a),bx=Math.sin(z),by=Math.cos(z);
      this.rect(P(r*ax,mid+r*ay,.09),P(r*bx,mid+r*by,.09),P(0,mid,.092),P(0,mid,.092),15,panel,shade*1.14);
      this.rect(P(r*ax,mid+r*ay,.12),P(r*bx,mid+r*by,.12),P((r+.11)*bx,mid+(r+.11)*by,.12),P((r+.11)*ax,mid+(r+.11)*ay,.12),15,0x38494c,shade);
    }
    const bar=(angle:number,len:number,bw:number,start:number,col:number)=>{
      let ux=Math.sin(angle),uy=Math.cos(angle),vx=uy*bw*.5,vy=-ux*bw*.5;
      this.rect(P(ux*start-vx,mid+uy*start-vy,.13),P(ux*start+vx,mid+uy*start+vy,.13),P(ux*len+vx,mid+uy*len+vy,.13),P(ux*len-vx,mid+uy*len-vy,.13),15,col,1);
    };
    for(let j=0;j<12;j++)bar(circle(j*2),r*.90,j%3===0?.092:.046,r*(j%3===0?.72:.80),0x41494b);
    bar(Math.PI*2*.17,r*.68,.095,-.14,0x333e42);bar(Math.PI*2*.82,r*.86,.062,-.15,0x333e42);
   }
   const ring=(w:number,d:number,y:number):V[]=>Array.from({length:8},(_,i)=>[Math.cos((i+.5)*Math.PI/4)*w*.5,y,Math.sin((i+.5)*Math.PI/4)*d*.5]);
   const a=ring(w+.14,d+.14,50.08),c=ring(q[5].w,q[5].d,53.35),e=ring(q[5].w*.51,q[5].d*.51,54.8);
   for(let i=0;i<8;i++){
     const j=(i+1)%8,shade=.72+.27*Math.max(0,Math.sin(i*Math.PI/4+.4));
     this.rect(a[i],a[j],c[j],c[i],12,0x79958e,shade);
     this.rect(c[i],c[j],e[j],e[i],12,0x9ca99e,shade);
     this.rect(e[i],e[j],[0,54.82,0],[0,54.82,0],12,0x9ca99e,shade);
   }
   const low=ring(.42,.42,54.75),peak:[number,number,number]=[0,57.5,0];
   for(let i=0;i<8;i++)this.rect(low[i],low[(i+1)%8],peak,peak,15,0xc3c7c0,.98);
 }
 // A chamfered corner glazes actual diagonally oriented planes. On a
 // driver's approach the old square blind gable now turns into the street.
 private cornerHall(p:CityBuilding,details:StreetDetails){
   const q=accentStages(p)!,heritage=p.variant%2===1,pal=heritage?[0xc8ac91,0xeee0bf,0xb2a28f,0x626e71]:[0x8e9da3,0xc0caca,0x879497,0x4c6069];
   this.facade(0,0,p.w,p.d,0,5.25,2,pal,p.variant,details);
   // One turn-of-the-century influenced corner uses continuous cream stone
   // ribbons; the other is a deeper contemporary anodised curtain wall.
   // Twelve actual planes round each corner instead of the prior square box.
   const block=(w:number,d:number,b:number,t:number,cap:boolean)=>{
     const x=w*.5,z=d*.5,ch=Math.min(heritage?3.2:2.55,w*.18,d*.23),ring:number[][]=[];
     for(const [cx,cz,a] of [[x-ch,z-ch,Math.PI*.5],[x-ch,-z+ch,0],[-x+ch,-z+ch,-Math.PI*.5],[-x+ch,z-ch,-Math.PI]]){
       for(let j=0;j<3;j++){const v=a-j*Math.PI*.25;ring.push([cx+Math.cos(v)*ch,cz+Math.sin(v)*ch]);}
     }
     const count=Math.max(1,Math.round((t-b)/3.45)),pitch=(t-b)/count,inset=heritage?.32:.27,
           body=heritage?0xc1ac96:0x7d919b,rim=heritage?0xead8b8:0xb5c6cb;
     for(let i=0;i<ring.length;i++){
       const a=ring[i],e=ring[(i+1)%ring.length],dx=e[0]-a[0],dz=e[1]-a[1],len=Math.hypot(dx,dz),nx=-dz/len,nz=dx/len;
       const P=(u:number,y:number,off:number):V=>[a[0]+u*dx+off*nx,y,a[1]+u*dz+off*nz];
       const shade=.77+.20*Math.max(0,.82*nz-.32*nx),cells=Math.max(1,Math.round(len/(cap?3.7:3.1)));
       const rect=(l:number,r:number,y:number,top:number,offset:number,k:number,col:number,light=shade)=>this.rect(P(l,y,offset),P(r,y,offset),P(r,top,offset),P(l,top,offset),k,col,light);
       // Continuous dark recess beneath the bands, not an overlapping pane
       // pasted onto the outside of an already opaque office wall.
       rect(0,1,b,t,-inset,heritage?0:1,body,shade*.72);
       const low=heritage?.55:.35,high=heritage?.45:.31;
       for(let j=0;j<count;j++){
         const y=b+j*pitch;
         rect(0,1,y,y+low,.015,heritage?0:1,body);
         rect(0,1,y+pitch-high,y+pitch,.012,heritage?0:1,body);
         this.rect(P(0,y+low,.015),P(1,y+low,.015),P(1,y+low,-inset),P(0,y+low,-inset),15,rim,shade*.92);
         for(let n=0;n<cells;n++){
           const l=n/cells+.025/cells,r=(n+1)/cells-.025/cells,on=(n+2*i+3*j+p.variant)%7<2;
           rect(l,r,y+low,y+pitch-high,-inset+.017,(on?8:4)+(heritage?(n+i)%2:2),on?0xf2eee3:heritage?0xcbd6d6:0xb6ced8);
           if(this.high)rect(r-.036/cells,r,y+low-.018,y+pitch-high+.018,.025,15,heritage?0xb6ada0:0x70858d);
         }
         const lip=heritage?.13:.10;
         rect(0,1,y+.13,y+.28,lip,15,rim,shade);
         if(j%2===0||cap)rect(0,1,y+pitch-.26,y+pitch-.14,lip+.022,15,rim,shade);
       }
       this.rect(P(0,t,0),P(1,t,0),[0,t,0],[0,t,0],12,0x798684,.84);
     }
   };
   block(q[1].w,q[1].d,q[0].height,q[1].height,false);
   block(q[2].w,q[2].d,q[1].height,q[2].height,true);
 }
 private gallery(p:CityBuilding,details:StreetDetails){
   const q=accentStages(p)!,pal=[0xb4a995,0xd0cbb8,0x8e9da0,0x5c7583];
   this.facade(0,0,p.w,p.d,0,4.7,3,pal,p.variant,details);
   this.facade(0,0,q[1].w,q[1].d,4.7,5.2,2,pal,p.variant+11);
   // Folded, asymmetrical long canopy creates a distinct low silhouette on
   // the other side of the road, rather than a second high-rise.
   this.roofMonitor(0,10.04,0,q[2].w,q[2].d,3.44,3,p.front,0xc1aa94);
 }
 build(p:CityBuilding,details:StreetDetails,high=true){
  this.current=p;this.high=high;const k=archetype(p),s=p.variant,w=p.w,d=p.d,h=k===0?Math.min(p.h,17.2+(s%7)*1.25):p.h;
  const makePalette=(slot:number)=>palettes[k].map((col,i)=>new T.Color(col)
    .lerp(new T.Color(districtStone[k][slot%6]),i===0?.63:i===1?.18:.08).multiplyScalar(.92+dice(s*23+slot)*.12).getHex());
  const pal=makePalette(s%6);
  this.box(0,.29,0,w,.58,d,15,0x545e65);
  const accent=cityAccent(p);
  if(accent==="clock-tower"){this.clockTower(p,details);return;}
  if(accent==="rounded-corner"){this.cornerHall(p,details);return;}
  if(accent==="gallery"){this.gallery(p,details);return;}
  if(k===0||k===3){
   // Continuous base and individually articulated rooflines of attached
   // tenements, rather than repeating standalone block shapes.
   const base=Math.min(h*.53,k===0?4.35:4.48),upper=h-base;
   this.facade(0,0,w,d,0,base,k,pal,s,details);
   const wings=streetWings(p,k,upper);
   for(const [i,wing] of wings.entries()){
     const wp=makePalette(wing.slot),height=base+wing.h;
     this.facade(wing.x,wing.z,wing.w,wing.d,base,wing.h,k,wp,s+wing.slot*23,undefined,(i<wings.length-1?1:0)|(i>0?2:0));
     if(k===0){
       if((i+s)%3===1)this.foldedBay(wing,base+.24,height-.38,0,p.front,wp[1],s+wing.slot);
       if(wing.slot%3!==0)this.mansard(wing,height+.06,p.front,wp[1]);
       else {
         this.roof(wing.x,height+.06,wing.z,wing.w+.07,wing.d+.07,Math.min(2.6,wing.w*.17));
         if((i+s)%3!==0)this.pediment(wing,height+.06,p.front,wp[1]);
       }
       if(wing.slot%3===1)this.box(wing.x-wing.w*.17,height+1.10,wing.z+wing.d*.08,.62,1.95,.88,0,wp[0]);
     }else if((s+i)%4<2){
       this.roofMonitor(wing.x,height+.10,wing.z,wing.w*.94,wing.d*.84,Math.min(2.75,wing.w*.22),(wing.w>12?3:2),p.front,wp[0]);
     }else if(wing.slot%3!==0){
       this.roof(wing.x,height+.07,wing.z,wing.w+.05,wing.d+.05,Math.min(1.75,wing.w*.12));
     }else this.box(wing.x,height+.27,wing.z,Math.min(2.6,wing.w*.28),.53,wing.d*.26,12,wp[2]);
   }
  }else if(k===2){
   const cap=s%3===1?Math.min(7,h*.20):0,base=Math.min(h*.29,8.5),dir=s%2===0?-1:1;
   this.facade(0,0,w,d,0,base,k,pal,s,details);
   this.facade(dir*w*.025,-p.front*d*.045,w*.91,d*.85,base,h-base-cap,k,makePalette((s+1)%6),s+7);
   if(s%3!==0)this.foldedBay({x:dir*w*.025,z:-p.front*d*.045,w:w*.91,d:d*.85,h:h-base-cap,slot:s%6},base+.16,h-cap-.31,2,p.front,pal[3],s);
   if(cap>0)this.facade(dir*w*.06,-p.front*d*.09,w*.70,d*.63,h-cap,cap,k,pal,s+2);
   if(Math.hypot(p.x+1075,p.z-65)<265){const ext=20+s%23;this.facade(dir*w*.055,0,w*.65,d*.62,h,ext,k,pal,s+8);this.facade(dir*w*.10,0,w*.45,d*.47,h+ext,6.8,k,pal,s+13);}
   else this.box(dir*w*.12,h+.34,0,Math.min(w*.49,p.roof*1.35),.68,p.roof*.86,12,pal[2]);
  }else if(s%3!==2&&h>15){
   const base=6.75+s%3*1.2,dir=s%2===0?-1:1,upper=h-base,step=Math.max(3.10,Math.min(upper*.31,10));
   this.facade(0,0,w,d,0,base,k,pal,s,details);
   this.facade(dir*w*.245,-p.front*d*.048,w*.43,d*.88,base,upper,k,makePalette((s+2)%6),s+7);
   this.facade(-dir*w*.24,-p.front*d*.064,w*.443,d*.83,base,upper-step,k,makePalette((s+5)%6),s+19);
   this.stairwell(dir*w*.245,-p.front*d*.048,w*.43,d*.88,base,h,p.front,makePalette((s+4)%6)[1],s);
   this.box(dir*w*.245,h+.50,0,p.roof,.96,p.roof*.78,15,pal[2]);this.box(-dir*w*.24,h-step+.48,0,p.roof*.85,.85,p.roof*.72,12,pal[2]);
  }else{
   this.facade(0,0,w,d,0,h,k,pal,s,details);
   this.stairwell(0,0,w,d,Math.min(h*.60,3.6),h,p.front,pal[1],s);
   this.box(-w*.20,h+.51,0,p.roof,1.02,p.roof*.88,15,pal[2]);
  }
 }
 geometry(){
  const g=new T.BufferGeometry();g.setAttribute("position",new T.Float32BufferAttribute(this.vertices,3));g.setAttribute("uv",new T.Float32BufferAttribute(this.uv,2));g.setAttribute("color",new T.Float32BufferAttribute(this.colors,3));g.setAttribute("roomAxis",new T.Int8BufferAttribute(this.roomAxis,2,true));g.setIndex(this.index);g.computeBoundingSphere();return g;
 }
}
