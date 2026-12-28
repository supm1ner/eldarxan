// The original EG asset already includes a separate wheel and dashboard
// silhouette inside its merged Trim mesh. Keep those exact authored surfaces.
import * as T from "three";

type WheelParts={fixed:T.BufferGeometry,wheel:T.BufferGeometry,wheelIndices:number};

export function splitOriginalCivicWheel(geometry:T.BufferGeometry):WheelParts|null {
  const attr=geometry.getAttribute("position"),index=geometry.index;
  if(!attr||!index)return null;
  const count=attr.count,parent=Int32Array.from({length:count},(_,i)=>i),positions=new Map<string,number>();
  function find(i:number){while(parent[i]!==i){parent[i]=parent[parent[i]];i=parent[i];}return i;}
  function join(a:number,b:number){const x=find(a),y=find(b);if(x!==y)parent[x]=y;}
  const p=new T.Vector3();
  // Weld coincident triangle vertices only for component analysis. Original
  // UVs/normals are left untouched and remain in the per-instance geometry.
  for(let i=0;i<count;i++){
    p.fromBufferAttribute(attr,i);
    const k=Math.round(p.x*10000)+":"+Math.round(p.y*10000)+":"+Math.round(p.z*10000);
    const old=positions.get(k);if(old!==undefined)join(i,old);else positions.set(k,i);
  }
  for(let i=0;i<index.count;i+=3){join(index.getX(i),index.getX(i+1));join(index.getX(i),index.getX(i+2));}
  const components=new Map<number,{n:number,box:T.Box3}>();
  for(let i=0;i<count;i++){
    const root=find(i),part=components.get(root)??{n:0,box:new T.Box3()};
    part.n++;part.box.expandByPoint(p.fromBufferAttribute(attr,i));components.set(root,part);
  }
  const wheelRoots=new Set<number>();
  for(const [root,{n,box}] of components){
    // Measured from the original user asset, not a replacement steering wheel.
    if(n>100&&box.min.x>.165&&box.max.x<.56&&box.min.y>.64&&box.max.y<1.035&&box.min.z>.17&&box.max.z<.322)
      wheelRoots.add(root);
  }
  // If the mesh is replaced later, don't accidentally cut the dash or trim.
  if(wheelRoots.size!==2)return null;
  const fixedIndices:number[]=[],originalWheel:number[]=[];
  for(let i=0;i<index.count;i+=3){
    const a=index.getX(i),b=index.getX(i+1),c=index.getX(i+2);
    const dst=wheelRoots.has(find(a))?originalWheel:fixedIndices;dst.push(a,b,c);
  }
  if(originalWheel.length<500||originalWheel.length>=index.count*.25)return null;
  const fixed=geometry.clone();fixed.setIndex(fixedIndices);
  // Compact the exact triangles; no extra full-car vertex buffer for the wheel.
  const remap=new Map<number,number>(),source:number[]=[],indices=originalWheel.map(i=>{
    let n=remap.get(i);if(n===undefined){n=source.length;source.push(i);remap.set(i,n);}return n;
  });
  const wheel=new T.BufferGeometry();
  for(const [name,a] of Object.entries(geometry.attributes)){
    const data=new Float32Array(source.length*a.itemSize);
    source.forEach((src,i)=>{for(let k=0;k<a.itemSize;k++)data[i*a.itemSize+k]=a.getComponent(src,k);});
    wheel.setAttribute(name,new T.BufferAttribute(data,a.itemSize));
  }
  wheel.setIndex(indices);wheel.computeBoundingBox();wheel.computeBoundingSphere();
  return {fixed,wheel,wheelIndices:originalWheel.length};
}

function clusterGeometry(trim:T.Mesh) {
  // Fit the small gauge face onto the *curved* front of the existing dash pod.
  // Each vertex is measured against the actual original trim surface with a
  // 4mm offset toward the driver. No detached generic slab or oversized screen.
  const g=new T.BufferGeometry(),pos:number[]=[],uv:number[]=[],index:number[]=[];
  const sample=new T.Mesh(trim.geometry,trim.material),ray=new T.Raycaster(),origin=new T.Vector3(),forward=new T.Vector3(0,0,1);
  sample.updateMatrixWorld(true);const nx=18,ny=8;
  for(let j=0;j<=ny;j++)for(let i=0;i<=nx;i++){
    const u=i/nx,v=j/ny,x=.205+.310*u,y=.851+.068*v; // upper binnacle, visible through the original wheel opening
    origin.set(x,y,.290);ray.set(origin,forward);ray.near=.009;ray.far=.26;
    const hit=ray.intersectObject(sample,false)[0];
    const estimate=.296+1.9*(x-.36)**2+10*(y-.84)**2;
    const z=Math.max(.292,Math.min(.495,(hit?.point.z??estimate)-.004));
    pos.push(x,y,z);uv.push(1-u,v);
    if(i<nx&&j<ny){const a=j*(nx+1)+i;index.push(a,a+nx+1,a+1,a+1,a+nx+1,a+nx+2);}
  }
  g.setAttribute("position",new T.Float32BufferAttribute(pos,3));
  g.setAttribute("uv",new T.Float32BufferAttribute(uv,2));g.setIndex(index);g.computeVertexNormals();
  return g;
}

export function civicCockpit(model:T.Object3D) {
  const trim=model.getObjectByName("civic-egTrim") as T.Mesh|undefined;
  const pivot=new T.Group();pivot.name="Civic original steering pivot";
  const axis=new T.Vector3(0,-.30,1).normalize();
  pivot.position.set(.362,.839,.245);
  model.add(pivot);
  if(trim?.isMesh){
    const pieces=splitOriginalCivicWheel(trim.geometry);
    if(pieces){
      trim.geometry=pieces.fixed;
      const m=(trim.material as T.MeshStandardMaterial).clone();m.name="CivicSteering";
      const wheel=new T.Mesh(pieces.wheel,m);wheel.name="Original Civic steering wheel";
      wheel.position.copy(pivot.position).negate();pivot.add(wheel);
    }
  }
  const material=new T.MeshBasicMaterial({color:0xffffff,side:T.DoubleSide});
  const instruments = new T.Mesh(trim?.isMesh?clusterGeometry(trim):new T.PlaneGeometry(.310,.068),material);
  if(!trim?.isMesh){instruments.position.set(.36,.885,.33);instruments.rotation.y=Math.PI;}
  instruments.name="Civic analog instruments";model.add(instruments);
  instruments.userData.kmh=0;instruments.userData.rpm=900;
  let canvas:HTMLCanvasElement|undefined,texture:T.CanvasTexture|undefined,ctx:CanvasRenderingContext2D|null=null;
  if(typeof document!=="undefined"){
    canvas=document.createElement("canvas");canvas.width=624;canvas.height=158;ctx=canvas.getContext("2d");
    if(ctx){texture=new T.CanvasTexture(canvas);texture.colorSpace=T.SRGBColorSpace;texture.minFilter=T.LinearFilter;texture.generateMipmaps=false;material.map=texture;}
  }else material.color.set(0x202621);
  let prevK=-1,prevR=-1,elapsed=1;
  function paint(kmh:number,rpm:number){
    instruments.userData.kmh=kmh;instruments.userData.rpm=rpm;
    if(!ctx||!canvas||!texture)return;
    const c=ctx,W=canvas.width,H=canvas.height;
    c.fillStyle="#0b1010";c.fillRect(0,0,W,H);
    c.strokeStyle="#292e28";c.lineWidth=3;c.strokeRect(2,2,W-4,H-4);
    // Two restrained, period-appropriate analog dials. Values are game telemetry:
    // the speed is exact and tachometer follows the game's simulated rev signal.
    const start=Math.PI*.75,sweep=Math.PI*1.5;
    function dial(x:number,r:number,max:number,value:number,interval:number,label:string,redline?:number){
      c.lineWidth=3;c.strokeStyle="#484a42";c.beginPath();c.arc(x,79,r,start,start+sweep);c.stroke();
      for(let i=0;i<=max/interval*4;i++){
        const f=i/(max/interval*4),angle=start+sweep*f,major=i%4===0;
        c.strokeStyle=redline!==undefined&&f*max>=redline?"#bd5949":major?"#c8c6b3":"#757f72";
        c.lineWidth=major?2.9:1.25;
        const inner=r-(major?10:5);c.beginPath();c.moveTo(x+Math.cos(angle)*inner,79+Math.sin(angle)*inner);c.lineTo(x+Math.cos(angle)*r,79+Math.sin(angle)*r);c.stroke();
        if(major){c.fillStyle="#cfcebd";c.font="800 12px sans-serif";c.textAlign="center";c.textBaseline="middle";
          c.fillText(String(Math.round(f*max)),x+Math.cos(angle)*(r-22),79+Math.sin(angle)*(r-22));}
      }
      const a=start+sweep*Math.max(0,Math.min(1,value/max));
      c.strokeStyle="#ea915d";c.lineWidth=3.5;c.lineCap="round";c.beginPath();c.moveTo(x,79);c.lineTo(x+Math.cos(a)*(r-12),79+Math.sin(a)*(r-12));c.stroke();
      c.fillStyle="#b6baab";c.beginPath();c.arc(x,79,4.5,0,Math.PI*2);c.fill();
      c.font="800 11px sans-serif";c.textAlign="center";c.fillStyle="#a6ad9d";c.fillText(label,x,122);
    }
    dial(167,74,8,rpm/1000,1,"x1000 RPM",6.5);
    dial(407,74,220,kmh,20,"km/h");
    c.fillStyle="#444c3e";c.fillRect(537,39,55,82);c.fillStyle="#111713";c.fillRect(540,42,49,76);
    c.font="700 11px monospace";c.textAlign="center";c.fillStyle="#b3baa1";c.fillText("EG",565,60);
    c.font="800 21px monospace";c.fillStyle="#dce9c8";c.fillText(String(kmh).padStart(3,"0"),565,84);
    c.font="700 9px sans-serif";c.fillStyle="#a5ac9a";c.fillText("km/h",565,104);
    texture.needsUpdate=true;
  }
  paint(0,900);
  return {pivot,instruments,update(dt:number,speed:number,steering:number,rev:number){
    if(dt<=0)return;
    pivot.quaternion.setFromAxisAngle(axis,-steering*3.4);
    const k=Math.max(0,Math.round(Math.abs(speed)*3.6)),r=Math.round(Math.max(.12,Math.min(1,rev))*7500/50)*50;
    elapsed+=dt;if(elapsed>=.10&&(k!==prevK||r!==prevR)){paint(k,r);prevK=k;prevR=r;elapsed=0;}
  },reset(){pivot.quaternion.identity();prevK=prevR=-1;elapsed=1;paint(0,900);}};
}
