import * as T from "three";
import type {CityBuilding} from "./citygeometry.ts";
import type {UrbanAssets} from "./urbanassets.ts";
import type {StreetDetails} from "./citydetails.ts";
// Shared atlas; real recesses, piers, eaves, hip roof and balcony geometry.
// Stone, historic plaster and timber-tinted brick vary between attached
// wings at a building scale, rather than randomly recoloring single windows.
const palettes=[
 [0xbd9b82,0xdfc5aa,0xd1c2a8,0x6a6770],
 [0x9ca8a7,0xb8c0bd,0xbbb4a7,0x566270],
 [0x657a89,0x869ba5,0xa2adb0,0x3e5867],
 [0xaa8d78,0xc0ad9b,0xb8b9b3,0x646e72],
];
const districtStone=[
 [0xc4bda8,0xc2a591,0xa98570,0xb2bdba,0xd1beaa,0xb5a796],
 [0x9eb0b6,0xb5b6ad,0xb5a89a,0x97a59b,0x9ca7b4,0xa5aaa0],
 [0x657d8a,0x6a7481,0x869098,0x587787,0x75918e,0x82919a],
 [0xc09c81,0xa7b0a7,0xbb998b,0xab9f8c,0xacaeb3,0x9a998b],
];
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
   if(i<4){q.drawImage(i===0?assets.brick:assets.facade,0,0,s,s);fill("#c1c0bb70",0,0,s,s);if(i===2){fill("#40485043",0,1,s,3);fill("#dfe3dd66",0,4,s,1);}}
   else if(i<12){
      const on=i>=8,v=i%4,g=q.createLinearGradient(0,0,0,s),t=["#d9b795","#d8c8a9","#acb9cc","#dfc69e"][v];
      g.addColorStop(0,on?t:"#354652");g.addColorStop(.24,on?"#a8b2ae":"#23343e");g.addColorStop(.55,on?"#cfb28f":"#1d292f");g.addColorStop(1,on?"#675946":"#131d24");q.fillStyle=g;q.fillRect(0,0,s,s);
      if(on){if(v===0||v===2){fill("#25344c88",0,0,70,194);fill("#b6ab8da2",184,0,72,s)}else if(v===1){for(let j=0;j<12;j++)fill(j%2?"#5f61537f":"#d6cbbb7f",0,j*9,s,5)}else for(let j=0;j<7;j++)fill("#80756866",j*39,0,14,s);
       fill("#323330a3",24,180,51,76);fill("#434138a7",135,166,43,90);fill("#fff1d2aa",57,13,142,4);}
      fill("#101c2380",0,0,s,8);fill("#f2f4ed26",9,12,s-18,3);
   }else if(i===12){fill("#92999f",0,0,s,s);for(let n=0;n<10;n++){fill("#525b63",n*28,0,2,s);fill("#cfd4d6",n*28+2,0,1,s)}}
   else if(i===13){fill("#adb4bb",0,0,s,s);for(let n=0;n<1500;n++)fill("#ffffff20",dice(n*13)*s,dice(n*31)*s,1+dice(n*73)*2,1+dice(n*19)*3)}
   else if(i===14){fill("#62696d",0,0,s,s);for(let n=0;n<19;n++){fill("#394349",0,n*14,s,3);fill("#929a9e",0,n*14+3,s,2);}}
   else {fill("#848b90",0,0,s,s);fill("#646e75",0,0,s,5);fill("#929a9d",0,5,s,2);fill("#46494b",0,0,3,s);}
   q.restore();
 }
 const t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;t.anisotropy=4;
 return new T.MeshBasicMaterial({map:t,vertexColors:true,side:T.DoubleSide});
}
export class Architecture {
 readonly vertices:number[]=[];readonly uv:number[]=[];readonly colors:number[]=[];readonly index:number[]=[];
 private current!:CityBuilding;private high=true;private clr=new T.Color();
 private rect(a:V,b:V,c:V,d:V,tile:number,col:number,shade:number){
   const p=this.current,cs=Math.cos(p.angle),sn=Math.sin(p.angle),u=tile%4/4,v=1-(Math.floor(tile/4)+1)/4,l=u+.0013,r=u+.2487,f=v+.0013,t=v+.2487;
   // The atlas is prelit for night. Darken construction surfaces, not
   // occupied windows; lower overlay opacity also preserves masonry detail.
   const night=tile>=8&&tile<12?1:tile>=4&&tile<8?.88:.75;
   this.clr.setHex(col).multiplyScalar(shade*night);
   const i=this.vertices.length/3;this.index.push(i,i+1,i+2,i,i+2,i+3);
   for(const [a0,ux,uy] of [[a,l,f],[b,r,f],[c,r,t],[d,l,t]] as const){
     this.vertices.push(p.x+a0[0]*cs+a0[2]*sn,a0[1],p.z-a0[0]*sn+a0[2]*cs);this.uv.push(ux,uy);this.colors.push(this.clr.r,this.clr.g,this.clr.b);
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
 private facade(x:number,z:number,w:number,d:number,y:number,h:number,kind:number,pal:number[],seed:number,details?:StreetDetails,partySides=0){
   const B=this.current,ground=y===0?Math.min(h*.89,kind===0?4.1:kind===3?4.2:3.6):0,upper=h-ground,floors=Math.max(1,Math.round(upper/(kind===1?3.13:3.5))),pitch=upper/floors;
   for(let face=0;face<4;face++){
    const span=face%2?d:w,nx=[0,1,0,-1][face],nz=[1,0,-1,0][face],tx=nz,tz=-nx,depth=(face%2?w:d)*.5,back=depth-(kind===2?.18:.30);
    const front=(face===0&&B.front>0)||(face===2&&B.front<0),fine=this.high&&(front||face%2===1&&kind===2),shade=[.88,.75,.66,.82][face],wall=pal[0],edge=pal[1],tile=kind===0||kind===3?0:kind===1?2:1;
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
    const bays=Math.max(2,Math.round(span/(kind===0?3.2:kind===3?3.8:kind===2?2.65:3.35))),bw=span/bays;
    for(let n=0;n<bays;n++){
     const l=-span*.5+n*bw,r=l+bw,u=(l+r)*.5;
     if(ground){
      q(l,y,r,y+ground,back,tile,wall);
      if(!commercial){const gw=bw*(kind===3?.79:.60);
        q(u-gw*.5,y+.26,u+gw*.5,y+ground*.73,back+.02,kind===3?14:7+(n+seed)%2,0xc0c7ca,shade*.73);
        trim(u-gw*.5-.09,y+.26,u-gw*.5,y+ground*.79,back,depth,15,edge);
        trim(u+gw*.5,y+.26,u+gw*.5+.09,y+ground*.79,back,depth,15,edge);}
     }
     for(let i=0;i<floors&&upper>.7;i++){
      const b=y+ground+i*pitch; q(l,b,r,b+pitch,back,tile,wall);
      const on=dice(seed+face*101+n*151+i*311)<(kind===2?.30:kind===1?.28:.34)*(i===0?1.12:1)*(dice(seed*7+Math.floor(n/2)*67)>.73?.72:1.04),glass=(on?8:4)+Math.floor(dice(n*533+face*113+i*27+seed)*4),balcony=kind===1&&front&&((n+seed%3)%4===1||(n+seed%3)%4===2)&&i<10;
      const top=b+pitch*.82,bottom=b+pitch*(kind===2?.10:balcony?.14:.24),ww=bw*(kind===2?.9:kind===0?.52:kind===3?.64:balcony?.83:.67),wl=u-ww*.5,wr=u+ww*.5;
      if(kind===0&&fine&&i===0&&n%2===0){
        const rise=Math.min(ww*.43,pitch*.22),rad=ww*.5,base=top-rise;
        q(wl,bottom,wr,base,back+.015,glass,0xffffff);
        for(let j=0;j<6;j++){
          const a=Math.PI-j*Math.PI/6,k=Math.PI-(j+1)*Math.PI/6,ua=u+Math.cos(a)*rad,ub=u+Math.cos(k)*rad,va=base+Math.sin(a)*rise,vb=base+Math.sin(k)*rise;
          this.rect(P(ua,base,back+.016),P(ub,base,back+.016),P(ub,vb,back+.016),P(ua,va,back+.016),glass,0xffffff,shade);
          this.rect(P(ua,va,depth),P(ub,vb,depth),P(u+Math.cos(k)*(rad+.115),base+Math.sin(k)*(rise+.13),depth),P(u+Math.cos(a)*(rad+.115),base+Math.sin(a)*(rise+.13),depth),15,edge,shade);
        }
        q(wl-.11,bottom,wl,base,depth,15,edge);q(wr,bottom,wr+.11,base,depth,15,edge);
      }else {
        q(wl,bottom,wr,top,back+.014,glass,0xffffff);
        if(fine&&kind!==2&&i<5){q(wl-.09,bottom,wl,top+.055,depth,15,edge);q(wr,bottom,wr+.09,top+.055,depth,15,edge);}
        else if(kind===2&&fine)q(wl-.026,bottom,wl+.039,top,depth,15,edge);
      }
      if(fine&&kind!==2){
        q(u-.028,bottom,u+.028,top,back+.026,15,0x30363c,shade*.66);
        if(i<6)q(wl-.14,bottom-.09,wr+.14,bottom,depth,15,edge);
      }
      if(balcony){
        const o=depth+Math.min(.48,bw*.19),lo=l+.13,hi=r-.13;
        if(this.high)trim(lo,b+pitch*.12,hi,b+pitch*.19,depth,o,15,pal[2]);else q(lo,b+pitch*.12,hi,b+pitch*.19,o,15,pal[2]);
        q(lo,b+pitch*.19,hi,b+pitch*.42,o,2,pal[1]);q(lo,b+pitch*.42,hi,b+pitch*.45,o+.025,15,edge);
      }
     }
     const start=y+(commercial?ground+.12:.12),stop=y+h-.12;
     if(kind===2&&n%(this.high?2:4)===0)trim(l+.018,start,l+.1,stop,back,depth+.07,15,edge);
     else if((kind===0&&fine)||(kind===3&&this.high&&n%2===0)||n%3===0)trim(l+.025,start,l+(kind===0?.35:.23),stop,back,depth,15,edge);
    }
    if(ground)trim(-span*.5,y+ground-.10,span*.5,y+ground+.12,back,depth+.055,15,pal[2]);
    for(let j=kind===0?2:1;j<floors;j+=kind===0?2:1){const level=y+ground+j*pitch;
      if(kind===0)trim(-span*.5,level-.08,span*.5,level+.065,back,depth+.03,15,pal[2]);
      else if(kind===2)q(-span*.5,level-.105,span*.5,level+.105,depth+.032,15,pal[2]);}
    trim(-span*.5,y+h-.29,span*.5,y+h-.14,back,depth+.08,15,pal[2]);trim(-span*.5,y+h-.14,span*.5,y+h,back,depth+.19,15,edge);
    if(commercial&&details){
     const top=ground-.28,lower=.28,shopH=Math.max(.85,top-lower);
     for(const f of streetFrontages(span,seed+face*137,kind)){
      const u=f.left+f.width*.5,pos=P(u,lower+shopH*.50,back+.043),cs=Math.cos(B.angle),sn=Math.sin(B.angle);
      // Recessed doors, sign over the actual shop width, and real stone piers
      // between units. A corner block can wrap its front onto the side street.
      details.panel(B.x+pos[0]*cs+pos[2]*sn,pos[1],B.z-pos[0]*sn+pos[2]*cs,f.width-.09,shopH,B.angle+face*Math.PI/2,f.slot);
      const pier=.12;
      if(this.high){
       trim(f.left-pier,lower,f.left+.08,top,back,depth+.045,15,pal[1]);
       trim(f.left+f.width-.08,lower,f.left+f.width+pier,top,back,depth+.045,15,pal[1]);
      }else q(f.left-pier,lower,f.left+.08,top,depth,15,pal[1]);
      q(f.left,lower-.14,f.left+f.width,lower,back+.064,15,0x727c83);
     }
     trim(-span*.5+.09,top,span*.5-.09,top+.13,back,depth+.19,15,pal[2]);
     trim(-span*.5+.13,top+.13,span*.5-.13,top+.20,back,depth+.035,15,pal[1]);
    }
   }
   this.box(x,y+h+.04,z,w+.14,.12,d+.14,13,0x8b969e);
 }
 build(p:CityBuilding,details:StreetDetails,high=true){
  this.current=p;this.high=high;const k=archetype(p),s=p.variant,w=p.w,d=p.d,h=k===0?Math.min(p.h,17.2+(s%7)*1.25):p.h;
  const makePalette=(slot:number)=>palettes[k].map((col,i)=>new T.Color(col)
    .lerp(new T.Color(districtStone[k][slot%6]),i===0?.63:i===1?.18:.08).multiplyScalar(.92+dice(s*23+slot)*.12).getHex());
  const pal=makePalette(s%6);
  this.box(0,.29,0,w,.58,d,15,0x545e65);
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
       this.roof(wing.x,height+.06,wing.z,wing.w+.07,wing.d+.07,Math.min(2.6,wing.w*.17));
       if(wing.slot%3===1)this.box(wing.x-wing.w*.17,height+1.10,wing.z+wing.d*.08,.62,1.95,.88,0,wp[0]);
     }else if(wing.slot%3!==0){
       this.roof(wing.x,height+.07,wing.z,wing.w+.05,wing.d+.05,Math.min(1.75,wing.w*.12));
     }else this.box(wing.x,height+.27,wing.z,Math.min(2.6,wing.w*.28),.53,wing.d*.26,12,wp[2]);
   }
  }else if(k===2){
   const cap=s%3===1?Math.min(7,h*.20):0,base=Math.min(h*.29,8.5),dir=s%2===0?-1:1;
   this.facade(0,0,w,d,0,base,k,pal,s,details);
   this.facade(dir*w*.025,-p.front*d*.045,w*.91,d*.85,base,h-base-cap,k,makePalette((s+1)%6),s+7);
   if(cap>0)this.facade(dir*w*.06,-p.front*d*.09,w*.70,d*.63,h-cap,cap,k,pal,s+2);
   if(Math.hypot(p.x+1075,p.z-65)<265){const ext=20+s%23;this.facade(dir*w*.055,0,w*.65,d*.62,h,ext,k,pal,s+8);this.facade(dir*w*.10,0,w*.45,d*.47,h+ext,6.8,k,pal,s+13);}
   else this.box(dir*w*.12,h+.34,0,Math.min(w*.49,p.roof*1.35),.68,p.roof*.86,12,pal[2]);
  }else if(s%3!==2&&h>15){
   const base=6.75+s%3*1.2,dir=s%2===0?-1:1,upper=h-base,step=Math.max(3.10,Math.min(upper*.31,10));
   this.facade(0,0,w,d,0,base,k,pal,s,details);
   this.facade(dir*w*.245,-p.front*d*.048,w*.43,d*.88,base,upper,k,makePalette((s+2)%6),s+7);
   this.facade(-dir*w*.24,-p.front*d*.064,w*.443,d*.83,base,upper-step,k,makePalette((s+5)%6),s+19);
   this.box(dir*w*.245,h+.50,0,p.roof,.96,p.roof*.78,15,pal[2]);this.box(-dir*w*.24,h-step+.48,0,p.roof*.85,.85,p.roof*.72,12,pal[2]);
  }else{
   this.facade(0,0,w,d,0,h,k,pal,s,details);
   this.box(-w*.20,h+.51,0,p.roof,1.02,p.roof*.88,15,pal[2]);
  }
 }
 geometry(){
  const g=new T.BufferGeometry();g.setAttribute("position",new T.Float32BufferAttribute(this.vertices,3));g.setAttribute("uv",new T.Float32BufferAttribute(this.uv,2));g.setAttribute("color",new T.Float32BufferAttribute(this.colors,3));g.setIndex(this.index);g.computeBoundingSphere();return g;
 }
}
