import * as T from "three";

/** A leafless street birch, generated once and instanced across the avenue.
 * Flat twigs, the fine dark lateral bark marks and little ridges of settled
 * snow share the trunk's single vertex-colour draw. */
export function winterTree(variant=0){
  const p:number[]=[],c:number[]=[],indices:number[]=[];
  let seed=711421+Math.trunc(variant)*11931;const rnd=()=>((seed=Math.imul(seed,16807)>>>0)/4294967296);
  const col=new T.Color(),up=new T.Vector3(0,1,0),x=new T.Vector3(1,0,0);
  const dry=new T.Color(0x686661),sky=new T.Color(0x949da4),twig=new T.Color(0x4b4945),white=new T.Color(0xb9c2c8);
  const V=(a:number,b:number,d:number)=>new T.Vector3(a,b,d);
  function stem(a:T.Vector3,b:T.Vector3,r1:number,r2:number,n:number,surface:number,phase=0){
    const dir=b.clone().sub(a).normalize(),u=new T.Vector3().crossVectors(dir,Math.abs(dir.y)>.96?x:up).normalize(),v=new T.Vector3().crossVectors(dir,u);
    const rings=surface===0?9:2,base=p.length/3,normal=new T.Vector3(),q=new T.Vector3();
    for(let i=0;i<rings;i++)for(let j=0;j<n;j++){
      const t=i/(rings-1),theta=2*Math.PI*j/n+phase;
      normal.copy(u).multiplyScalar(Math.cos(theta)).addScaledVector(v,Math.sin(theta));
      q.lerpVectors(a,b,t).addScaledVector(normal,r1+(r2-r1)*t);p.push(q.x,q.y,q.z);
      col.copy(surface===0?sky:surface===1?dry:twig);
      if(surface===0){
        col.lerp(dry,(1-T.MathUtils.smoothstep(q.y,.28,1.7))*.84);
        const bark=.93+.07*Math.sin(q.y*13+theta*7);col.multiplyScalar(bark);
      }
      if(surface===0 && (i*3+j*5)%13<2)col.lerp(dry,.84);
      if(surface!==0 && normal.y>.30 && (j+Math.floor(phase*13))%4!==1)col.lerp(white,.43+.25*Math.sin(phase*13)*Math.sin(phase*13));
      col.multiplyScalar(.52+.20*(normal.x*.5+.5)+.28*(normal.y*.5+.5));c.push(col.r,col.g,col.b);
      if(i){
        const B=base+i*n+j,A=B-n,E=base+i*n+(j+1)%n,D=E-n;
        indices.push(A,D,B,B,D,E);
      }
    }
  }
  // Organic branching, root flares, alternating thin trunks and bent older ones.
  const height=6.2+(variant%3)*.18,lean=(variant%2?.28:-.24),sway=.05+variant*.03;
  const trunk=[V(0,0,0),V(.04,1.3,-.05),V(lean*.22,2.7,.1),V(lean*.84,4.35,-sway),V(lean,5.55,.18),V(lean-.18,height,.09)];
  const girth=[.145+.035*(variant%2),.132,.095,.064,.032,.006];
  for(let i=1;i<trunk.length;i++){
    stem(trunk[i-1],trunk[i],girth[i-1],girth[i],8,0);
    if(i===1)for(let k=0;k<4;k++){
      const a=k*2.39+variant*.8,end=V(Math.cos(a)*(.34+rnd()*.24),.03,Math.sin(a)*(.34+rnd()*.15));
      stem(V(0,.27,0),end,.085,.023,5,1,a);
    }
  }
  const crownSeed=seed;
  for(let k=0;k<74;k++){
    const seg=Math.floor(rnd()*4),t=.04+.92*rnd(),o=trunk[seg].clone().lerp(trunk[seg+1],t);
    const r=T.MathUtils.lerp(girth[seg],girth[seg+1],t)*.966,a=rnd()*Math.PI*2,l=.12+.48*rnd(),b=p.length/3,hh=.005+.035*rnd();
    for(const [angle,dy] of [[a,0],[a+l,.015],[a+l*.48,hh],[a+l*.39,hh+.01],[a+.08,.012]]){
      p.push(o.x+r*Math.cos(angle),o.y+dy,o.z+r*Math.sin(angle));col.setHex(k%5===0?0x666666:0x393b3b);c.push(col.r,col.g,col.b);
    }
    indices.push(b,b+1,b+2,b,b+2,b+4,b+4,b+2,b+3);
  }
  seed=crownSeed;
  function branch(start:T.Vector3,angle:number,spread:number,rise:number,width:number,level:number){
    const dx=Math.cos(angle),dz=Math.sin(angle);
    const elbow=start.clone().add(V(dx*spread*.43,rise*.52,dz*spread*.43));
    const bend=(rnd()-.5)*.24,end=start.clone().add(V(Math.cos(angle+bend)*spread,rise,Math.sin(angle+bend)*spread));
    stem(start,elbow,width,width*.63,level===2?6:4,1,angle);
    stem(elbow,end,width*.63,width*.21,4,level===2?1:2,angle);
    if(!level)return;
    for(let j=0;j<2+(level===2?1:0);j++){
      const t=.28+j*.23,at=elbow.clone().lerp(end,t);
      const side=j%2===0?-1:1,phi=angle+side*(.4+rnd()*.73);
      branch(at,phi,spread*(.32+.17*rnd()),rise*(.42+.2*rnd()),width*.36,level-1);
    }
  }
  const stems=variant%3===2?11:13;
  for(let i=0;i<stems;i++){
    const t=i/stems,y=1.38+height*.66*t,segment=trunk.findIndex(o=>o.y>=y)-1;
    const start=trunk[segment].clone().lerp(trunk[segment+1],(y-trunk[segment].y)/(trunk[segment+1].y-trunk[segment].y));
    const spread=(1.03+.63*Math.sin(t*2.5))*(1-.37*t)*(.69+.40*rnd()),rise=(.75+.39*rnd())*(variant%3===0?1.13:1);
    branch(start,i*2.399+variant*1.23+.6*rnd(),spread,rise,.075-.047*t, i%3===1?1:2);
  }
  const g=new T.BufferGeometry();g.setAttribute("position",new T.Float32BufferAttribute(p,3));
  g.setAttribute("color",new T.Float32BufferAttribute(c,3));g.setIndex(indices);g.computeVertexNormals();
  g.computeBoundingBox();const cap=g.boundingBox!.max.y;if(cap>7.90)g.scale(1,7.90/cap,1);
  g.computeBoundingSphere();return g;
}

/** One continuous ploughed cross-section. Melt-grit sits in the lower belt,
 * a cool overhanging lip catches the streetlight, and every ridge changes width. */
export function ploughBank(variant=0){
  const p:number[]=[],c:number[]=[],uv:number[]=[],ix:number[]=[];
  const base=new T.Color(0x333a43),powder=new T.Color(0x8795a1),dirty=new T.Color(0x534e49),col=new T.Color();
  const along=45,profile=10;
  for(let i=0;i<=along;i++)for(let j=0;j<=profile;j++){
    const t=i/along,z=(t-.5)*24,v=j/profile,angle=Math.PI*v;
    const phase=variant*3.23;
    const wind=.09*Math.sin(z*.82+phase)+.046*Math.cos(z*2.3+phase)+.038*Math.sin(z*1.6+angle);
    const cut=.11*Math.sin(z*.48+phase)*Math.cos(z*1.23);
    const taper=.30+.70*Math.pow(Math.sin(Math.PI*t),.33);
    const x=Math.cos(angle)*(.88+wind*1.1+cut)*taper+.076*Math.sin(z*.70+phase);
    const lumps=.07*Math.sin(z*1.6+v*5)+.033*Math.cos(z*2.9-v*6);
    const h=(.45+wind+lumps)*Math.sin(angle)**(.75+.23*Math.cos(z*.8))*taper;
    p.push(x,h-.018,z);uv.push(v*1.75,z/2);
    const top=Math.sin(angle),grain=Math.sin(i*81.3+j*74.73)*43758.5453;
    const strata=Math.sin(z*.64+phase+top*6.4)*Math.cos(z*1.1-top*4);
    col.copy(base).lerp(powder,.10+.76*top).lerp(dirty,(1-top)*(.29+.15*strata));
    if(top>.8)col.lerp(new T.Color(0xb7c0c6),.15+.09*strata);
    col.multiplyScalar(.79+.23*(grain-Math.floor(grain)));c.push(col.r,col.g,col.b);
    if(i>0&&j>0){const k=i*(profile+1)+j,a=k-profile-2,b=k-profile-1,d=k-1;ix.push(a,b,d,b,k,d);}
  }
  const g=new T.BufferGeometry();g.setAttribute("position",new T.Float32BufferAttribute(p,3));
  g.setAttribute("color",new T.Float32BufferAttribute(c,3));g.setAttribute("uv",new T.Float32BufferAttribute(uv,2));g.setIndex(ix);g.computeVertexNormals();g.computeBoundingSphere();return g;
}

export function ploughGrain(){
  const n=96,rgba=new Uint8Array(n*n*4);let seed=76513;
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    const q=seed/4294967296,vein=.5+.5*Math.sin(2*Math.PI*(x/n*5+Math.sin(y/n*2*Math.PI*3)*.10));
    const intensity=238+10*vein+5*q-(q<.05?27:0);
    const k=4*(y*n+x);rgba[k]=intensity;rgba[k+1]=intensity;rgba[k+2]=intensity;rgba[k+3]=255;
  }
  const m=new T.DataTexture(rgba,n,n);m.wrapS=m.wrapT=T.RepeatWrapping;m.magFilter=T.LinearFilter;
  m.generateMipmaps=true;m.minFilter=T.LinearMipmapLinearFilter;m.needsUpdate=true;return m;
}

export function snowSpruce(variant=0){
  const pos:number[]=[],colors:number[]=[],idx:number[]=[];
  const green=new T.Color(0x293f3a),shadow=new T.Color(0x162e2c),snow=new T.Color(0xb4c5d0),bark=new T.Color(0x5d5650),col=new T.Color();
  let s=31973+variant*617;const rand=()=>((s=Math.imul(s,16807)>>>0)/4294967296);
  function face(vertices:T.Vector3[],c:T.Color){
    const n=pos.length/3;
    for(const v of vertices){pos.push(v.x,v.y,v.z);colors.push(c.r,c.g,c.b);}
    for(let i=2;i<vertices.length;i++)idx.push(n,n+i-1,n+i);
  }
  const Y=new T.Vector3(0,1,0),V=(x:number,y:number,z:number)=>new T.Vector3(x,y,z);
  for(let i=0;i<8;i++){
    const a=2*Math.PI*i/8,b=a+Math.PI/4;
    face([V(Math.cos(a)*.12,0,Math.sin(a)*.12),V(Math.cos(b)*.12,0,Math.sin(b)*.12),V(Math.cos(b)*.035,5.2,Math.sin(b)*.035),V(Math.cos(a)*.035,5.2,Math.sin(a)*.035)],bark);
  }
  for(let layer=0;layer<12;layer++){
    const t=layer/12,y=1.1+t*4.5;
    const width=(1.77*(1-.89*t))*(.91+.2*rand());
    const count=Math.floor(8-layer*.32);
    for(let j=0;j<count;j++){
      const a=j*6.283/count+layer*2.4+rand()*.32,ux=V(Math.cos(a),0,Math.sin(a)),side=V(-ux.z,0,ux.x);
      const length=width*(.72+.35*rand()),w=length*(.20+.06*rand()),drop=length*(.28+.17*rand());
      const base=V(0,y,0),elbow=base.clone().addScaledVector(ux,length*.53).addScaledVector(Y,-drop*.76),tip=base.clone().addScaledVector(ux,length).addScaledVector(Y,-drop);
      const crown=elbow.clone().addScaledVector(Y,length*.128),bottom=elbow.clone().addScaledVector(Y,-length*.10);
      const left=elbow.clone().addScaledVector(side,w),right=elbow.clone().addScaledVector(side,-w);
      col.copy(green).multiplyScalar(.79+.37*rand());
      for(const [a0,b0] of [[base,left],[left,tip],[tip,right],[right,base]]){
        face([a0,b0, crown],col);face([b0,a0,bottom],shadow);
      }
      for(const sign of [-1,1])for(let n=0;n<3;n++){
        const root=base.clone().lerp(tip,.35+.17*n),tip0=root.clone().addScaledVector(ux,length*.13).addScaledVector(side,sign*w*(.88+.23*rand())).addScaledVector(Y,-length*.06);
        const p=root.clone().lerp(tip0,.5).addScaledVector(Y,length*.04);
        col.copy(green).multiplyScalar(.73+.20*rand());
        const l=p.clone().addScaledVector(ux,length*.07),r=p.clone().addScaledVector(ux,-length*.07);
        face([root,l,tip0,r],col);
      }
      if(rand()>.16){
        const cap=crown.clone().addScaledVector(Y,.03+.035*rand()),a0=base.clone().lerp(elbow,.34).addScaledVector(Y,length*.055),
          e0=elbow.clone().lerp(tip,.65+rand()*.16).addScaledVector(Y,length*.07),
          l0=elbow.clone().lerp(left,.78).addScaledVector(Y,.025),r0=elbow.clone().lerp(right,.81).addScaledVector(Y,.028);
        col.copy(snow).multiplyScalar(.70+.24*rand());
        face([a0,l0,cap],col);face([l0,e0,cap],col);face([cap,e0,r0],col);face([cap,r0,a0],col);
      }
    }
  }
  const g=new T.BufferGeometry();g.setAttribute("position",new T.Float32BufferAttribute(pos,3));
  g.setAttribute("color",new T.Float32BufferAttribute(colors,3));g.setIndex(idx);g.computeVertexNormals();g.computeBoundingSphere();return g;
}

export function snowCrust(){
  const p:number[]=[],c:number[]=[],ix:number[]=[],uv:number[]=[];
  const snow=new T.Color(0x838991),slush=new T.Color(0x4d565f),col=new T.Color();
  let s=5172;const rnd=()=>((s=Math.imul(s,16807)>>>0)/4294967296);
  const n=28;
  for(let ring=0;ring<7;ring++)for(let j=0;j<n;j++){
    const t=ring/6,a=2*Math.PI*j/n,edge=1-.065*Math.sin(a*7)-.11*Math.cos(a*3+1.6)+.047*Math.sin(a*15);
    const x=Math.cos(a)*t*edge,z=Math.sin(a)*t*(edge-.038*Math.sin(a*5));
    const r=rnd(),h=.024*(1-t)*(.66+r*.34);
    p.push(x,h,z);uv.push(x*.75+.5,z*.75+.5);
    col.copy(slush).lerp(snow,(1-t)*(.71+.23*r));col.multiplyScalar(.82+.18*rnd());
    c.push(col.r,col.g,col.b,ring===6?0:(1-T.MathUtils.smoothstep(t,.59,1))*(.47+.40*r));
    if(ring>0){const k=ring*n+j,l=ring*n+(j+1)%n;ix.push(k-n,k,l-n,l-n,k,l);}
  }
  const geo=new T.BufferGeometry();geo.setAttribute("position",new T.Float32BufferAttribute(p,3));geo.setAttribute("uv",new T.Float32BufferAttribute(uv,2));
  geo.setAttribute("color",new T.Float32BufferAttribute(c,4));geo.setIndex(ix);geo.computeVertexNormals();geo.computeBoundingSphere();return geo;
}
