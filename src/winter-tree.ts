import * as T from "three";

/** A leafless street birch, generated once and instanced across the avenue.
 * Flat twigs, the fine dark lateral bark marks and little ridges of settled
 * snow share the trunk's single vertex-colour draw. */
export function winterTree(){
  const p:number[]=[],c:number[]=[],indices:number[]=[];
  let seed=711421;const rnd=()=>((seed=Math.imul(seed,16807)>>>0)/4294967296);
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
      if(surface===0 && (i*3+j*5)%13<2)col.lerp(dry,.84);
      if(surface!==0 && normal.y>.30 && (j+Math.floor(phase*13))%4!==1)col.lerp(white,.65);
      col.multiplyScalar(.52+.20*(normal.x*.5+.5)+.28*(normal.y*.5+.5));c.push(col.r,col.g,col.b);
      if(i){
        const B=base+i*n+j,A=B-n,E=base+i*n+(j+1)%n,D=E-n;
        indices.push(A,D,B,B,D,E);
      }
    }
  }
  const trunk=[V(0,0,0),V(.04,1.9,-.05),V(-.12,3.8,.07),V(.08,5.75,-.10),V(.20,6.7,.06)];
  const girth=[.16,.128,.091,.058,.013];
  for(let i=1;i<trunk.length;i++)stem(trunk[i-1],trunk[i],girth[i-1],girth[i],7,0);
  // Thin paper-bark scars: broken, offset arcs, not dark stripes painted all
  // round every trunk. They stay within the same instanced geometry.
  const crownSeed=seed;
  for(let k=0;k<37;k++){
    const seg=Math.floor(rnd()*3),t=.06+.87*rnd(),o=trunk[seg].clone().lerp(trunk[seg+1],t);
    const r=T.MathUtils.lerp(girth[seg],girth[seg+1],t)*1.012,a=rnd()*Math.PI*2,l=.20+.58*rnd(),b=p.length/3;
    for(const [angle,dy] of [[a,0],[a+l,.015],[a+l*.48,.029],[a+l*.39,.046],[a+.08,.040]]){
      p.push(o.x+r*Math.cos(angle),o.y+dy,o.z+r*Math.sin(angle));col.setHex(0x515354);c.push(col.r,col.g,col.b);
    }
    indices.push(b,b+1,b+2,b,b+2,b+4,b+4,b+2,b+3);
  }
  seed=crownSeed; // Bark microdetail never changes the authored crown silhouette.
  for(let i=0;i<16;i++){
    const t=i/16,a=i*2.399+.3*rnd(),dx=Math.cos(a),dz=Math.sin(a);
    const start=V(.07*Math.sin(t*7),1.85+4.0*t,.05*Math.cos(t*7));
    const spread=(1.03+.7*(1-t))*(.9+.3*rnd()),rise=1.05+.6*rnd();
    const mid=start.clone().add(V(dx*spread*.5,rise*.52,dz*spread*.5));
    const end=start.clone().add(V(dx*spread,rise,dz*spread));
    stem(start,mid,.076-.040*t,.043,5,1,a);
    stem(mid,end,.043,.018,4,1,a);
    for(let j=0;j<3;j++){
      const l=.4+.53*rnd(),theta=a+(j-1)*.86,base=mid.clone().lerp(end,j*.33);
      const far=base.clone().add(V(Math.cos(theta)*l,.45+.6*rnd(),Math.sin(theta)*l));
      stem(base,far,.027,.008,3,2,theta);
      const split=base.clone().lerp(far,.60);
      stem(split,far.clone().add(V(-Math.sin(theta)*.24,.32,Math.cos(theta)*.24)),.015,.004,3,2);
    }
  }
  const g=new T.BufferGeometry();g.setAttribute("position",new T.Float32BufferAttribute(p,3));
  g.setAttribute("color",new T.Float32BufferAttribute(c,3));g.setIndex(indices);g.computeVertexNormals();g.computeBoundingSphere();return g;
}

/** One continuous ploughed cross-section. Melt-grit sits in the lower belt,
 * a cool overhanging lip catches the streetlight, and every ridge changes width. */
export function ploughBank(){
  const p:number[]=[],c:number[]=[],uv:number[]=[],ix:number[]=[];
  const base=new T.Color(0x333a43),powder=new T.Color(0x8795a1),dirty=new T.Color(0x534e49),col=new T.Color();
  const along=45,profile=10;
  for(let i=0;i<=along;i++)for(let j=0;j<=profile;j++){
    const t=i/along,z=(t-.5)*24,v=j/profile,angle=Math.PI*v;
    const wind=.09*Math.sin(z*.82)+.046*Math.cos(z*2.3)+.038*Math.sin(z*1.6+angle);
    const taper=.30+.70*Math.pow(Math.sin(Math.PI*t),.33);
    const x=Math.cos(angle)*(.88+wind*1.1)*taper+.076*Math.sin(z*.70);
    const lumps=.07*Math.sin(z*1.6+v*5)+.033*Math.cos(z*2.9-v*6);
    const h=(.45+wind+lumps)*Math.sin(angle)**(.75+.23*Math.cos(z*.8))*taper;
    p.push(x,h-.018,z);uv.push(v*1.75,z/2);
    const top=Math.sin(angle),grain=Math.sin(i*81.3+j*74.73)*43758.5453;
    col.copy(base).lerp(powder,.12+.79*top).lerp(dirty,(1-top)*.34);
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
