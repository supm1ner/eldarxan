import * as T from "three";
import { cafeOffset } from "./route.ts";
import { urbanProp, type UrbanAssets } from "./urbanassets";

let seed = 777;
const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

// Photo-based walls, distinct apartment, office, brick and industrial
// typologies. Interiors are baked luminous details, not floodlit whole blocks.
export function facade(kind:number,software:boolean,assets?:UrbanAssets){
  const c=document.createElement("canvas");
  const scale=software?.5:.8;c.width=Math.floor(1024*scale);c.height=Math.floor(2048*scale);
  const ctx=c.getContext("2d")!;ctx.scale(c.width/1024,c.height/2048);
  const rect=(col:string,x:number,y:number,w:number,h:number)=>{ctx.fillStyle=col;ctx.fillRect(x,y,w,h);};
  const tall=kind<3, office=kind===2||kind===4, industrial=kind===5,brick=kind===3||kind===5;
  const floors=tall?16:industrial?3:kind===3?7:8, cols=tall?(office?16:8):industrial?5:kind===3?7:10;
  const pitch=2048/floors,width=1024/cols;
  rect(brick?"#51423c":office?"#25303b":"#4a4a49",0,0,1024,2048);
  if(assets&&kind!==2){
    const image=brick?assets.brick:assets.facade;
    for(let y=0;y<2048;y+=128)for(let x=0;x<1024;x+=128)ctx.drawImage(image,x,y,128,128);
    rect(brick?"#261e1dae":"#252b31ad",0,0,1024,2048);
  }
  const litPalette=["#d6a979","#c9b696","#e9c8a0","#7fabc4","#b0bac2"];
  for(let row=0;row<floors;row++){
    const y=row*pitch,rowLit=random(), groundFloor=!tall&&row===floors-1;
    // Long bands of windows, separate sills and realistic dark mullions.
    for(let col=0;col<cols;col++){
      const x=col*width, on=random()<(groundFloor?.56:office?rowLit*.4:.22);
      const inset=width*(kind===2?.045:kind===4?.13:industrial?.15:.19),ww=width-2*inset;
      const y0=y+pitch*(groundFloor?.08:.15),h=pitch*(groundFloor?.75:kind===2?.78:.60);
      const tint=litPalette[Math.floor(random()*litPalette.length)];
      rect("#101419",x+inset-4,y0-4,ww+8,h+8);
      const grad=ctx.createLinearGradient(x,y0,x,y0+h);
      grad.addColorStop(0,on?tint:"#17212b");grad.addColorStop(1,on?"#73583f":"#090e17");
      ctx.fillStyle=grad;ctx.fillRect(x+inset,y0,ww,h);
      if(on){
        const blinds=random();
        rect("#2320247d",x+inset,y0,ww,h*blinds*.55);
        if(random()>.36)rect("#eacfaa",x+inset+ww*.12,y0+h*.18,ww*.66,Math.max(2,h*.014));
        rect("#22212c7d",x+inset+ww*.08,y0+h*.70,ww*.34,h*.26);
        if(groundFloor){
          rect("#2b221e",x+inset+ww*.06,y0+h*.61,ww*.88,h*.06);
          rect("#d0b08e",x+inset+ww*.08,y0+h*.71,ww*.16,h*.16);
        }
      }
      rect("#0b1016",x+width*.5-2,y0,4,h);
      if(office)rect("#1a2129",x+inset,y0+h*.54,ww,3);
      rect("#77706455",x+inset-5,y0+h+3,ww+10,3);
    }
    rect("#15191f83",0,y+pitch-9,1024,5);
  }
  if(!tall){
    // First-floor shop signs and recessed entrance bands. No fake text on
    // distant buildings; lighted volumes give the street its human scale.
    rect("#1b2023",0,2048-2048/floors-15,1024,25);
    for(let i=0;i<4;i++)rect(i%2?'#7e7246':'#817b67',50+i*245,2048-2048/floors-9,150,5);
  }
  const map=new T.CanvasTexture(c);map.wrapS=map.wrapT=T.RepeatWrapping;map.anisotropy=4;map.colorSpace=T.SRGBColorSpace;
  // Night luminance is baked into the street-wall atlas so the same light
  // pattern is preserved on low-end and high-end renderers.
  return new T.MeshBasicMaterial({map});
}

export function* winterStages(
  scene: T.Scene,
  garage: T.Group,
  road: T.Group,
  kit: T.Group,
  software:boolean,
  assets?:UrbanAssets,
) {
  const faces: T.Material[] = [];
  for(const kind of [0,1,2,3,4,5]){faces.push(facade(kind,software,assets));yield;}
  const snow = new T.MeshBasicMaterial({
    color: 0x384456,
    vertexColors: true,
    side: T.DoubleSide,
  });
  const trim = new T.MeshStandardMaterial({
    color: 0x3b4554,
    vertexColors: true,
    roughness: 0.72,
  });
  const blocks:T.Group[]=[];
  const cityCube=new T.BoxGeometry(1,1,1);
  const cityMats:Record<string,T.Material>={
    UrbanBrick:faces[3],UrbanPanel:faces[4],UrbanIndustrial:faces[5],
    UrbanRoof:new T.MeshBasicMaterial({color:0x454852}),
    UrbanBase:new T.MeshBasicMaterial({color:0x373b42}),
    UrbanGlass:new T.MeshBasicMaterial({color:0x5c513f}),
    UrbanSign:new T.MeshBasicMaterial({color:0x9e8756}),
  };
  function build(parent: T.Group, driving: boolean, blockId=0) {
    const matrices = new Map<string, T.Matrix4[]>();
    function add(
      name: string,
      x: number,
      y: number,
      z: number,
      w: number,
      h: number,
      d: number,
      angle = 0,
    ) {
      const o = new T.Object3D();
      o.position.set(x, y, z);
      o.scale.set(w, h, d);
      o.rotation.y = angle;
      o.updateMatrix();
      if (!matrices.has(name)) matrices.set(name, []);
      matrices.get(name)!.push(o.matrix);
    }
    function tower(
      kind: number,
      x: number,
      y: number,
      z: number,
      w: number,
      h: number,
      d: number,
      angle: number,
    ) {
      for (const name of ["Facade", "Roof"])
        add(name + kind, x, y, z, w, h, d, angle);
    }
    if(driving){
      for(const side of [-1,1]){
        // Alternating inhabited mid-rise blocks, older brick compounds,
        // industrial lots and spaced high-rise towers beyond the first row.
        // Street setbacks and roof levels change along the highway.
        for(let i=0;i<3;i++){
          const z=9-i*31+random()*3,kind=(blockId+i+(side>0?1:0))%5;
          const long=18+random()*9,w=11+random()*6;
          const h=kind===3?7+random()*4:kind===4?14+random()*4:19+random()*11;
          const setback=(side<0?18:38)+(kind===3?5:0)+random()*2.5;
          const xx=side*(setback+w*.5),name=kind===3?"UrbanIndustrial":kind===0||kind===4?"UrbanBrick":"UrbanPanel";
          const front=xx-side*w*.5;
          if(i!==2||blockId%3!==1){
            add(name,xx,h*.5,z,w,h,long,0);
            add("UrbanRoof",xx,h+.13,z,w+.34,.28,long+.34);
            add("UrbanBase",xx,.58,z,w+.34,1.16,long+.32);
            add("UrbanRoof",xx+side*.8,h+.8,z-long*.21,3.2,1.25,4.7);
            add("UrbanRoof",xx-side*1.6,h+.57,z+long*.23,2.7,.72,2.4);
            // Real ground-floor overhangs and warm shop vestibules.
            add("UrbanBase",front-side*.72,3.1,z,1.46,.24,long*.78);
            for(let j=0;j<3;j++)add("UrbanGlass",front-side*.054,1.7,z-long*.30+j*long*.3,.11,2.1,2.38);
            add("UrbanSign",front-side*1.4,3.19,z,.1,.13,long*.53);
          }
        }
        for(let i=0;i<2;i++){
          const kind=(blockId+i+(side>0?1:0))%3;
          tower(kind,side*(61+random()*13),-6,4-i*44,.88+random()*.2,.58+random()*.55,.85+random()*.22,random()*.22-.11);
          if((blockId+i)%3!==1)
            tower((kind+1)%3,side*(94+random()*10),-9,-i*48-12,1.24,.75+random()*.64,1.16,.09);
        }
        // Trees in periodic planted pockets, rather than an endless wall.
        for(let i=0;i<5;i++){
          const k=.68+random()*.64,z=13-i*20+random()*4;
          add("Spruce",side*((side<0?15:34)+random()*2),-.20,z,k,k,k,random()*6);
        }
      }
      if(assets){
        const box=urbanProp(assets.utility,-13.8,-17,.24,1.1,.08,.85);
        parent.add(box);
      }
    } else {
      add("Bank", 0, 0, 24, 1, 1.3, 1, Math.PI / 2);
      for (const s of [-1, 1]) {
        for (let i = 0; i < 6; i++) {
          const scale = 0.54 + random() * 0.66;
          add(
            "Spruce",
            s * (34 + random() * 2),
            -0.46,
            20 - i * 12,
            scale,
            scale,
            scale,
            random() * 6,
          );
        }
        add("Bank", s * 32, 0, -3, 0.97, 1.33, 1);
      }
      for (let j = 0; j < 7; j++) {
        for (const side of [-1, 1])
          tower(
            j % 3,
            side * 56,
            -5,
            j * 32 - 100,
            1,
            0.6 + random() * 0.55,
            1,
            0.15,
          );
        tower(
          (j + 2) % 3,
          j * 31 - 93,
          -7,
          68,
          1,
          0.56 + random() * 0.4,
          1,
          0.07,
        );
        if (j !== 3)
          tower(
            (j + 1) % 3,
            j * 31 - 93,
            -6,
            -82,
            1,
            0.55 + random() * 0.5,
            1,
            0.06,
          );
      }
      for (let i = -5; i <= 5; i++) {
        const k = (i + 6) % 3;
        tower(
          k,
          i * 29,
          -20,
          -140 - random() * 18,
          1,
          0.42 + random() * 0.27,
          1,
          0.42,
        );
        if (i !== 0 && i !== 2)
          tower(
            (k + 1) % 3,
            i * 36 + 6,
            -30,
            -203,
            1.2,
            0.89 + random() * 0.47,
            1.1,
            -0.28,
          );
      }
    }
    for (const [name, transforms] of matrices) {
      const isCity=name.startsWith("Urban");
      const source=kit.getObjectByName(name) as T.Mesh;
      const mat=isCity?cityMats[name]:name.startsWith("Facade")
        ? faces[Number(name.at(-1))]
        : name.startsWith("Roof")
          ? trim
          : snow;
      const mesh = new T.InstancedMesh(isCity?cityCube:source.geometry,mat,transforms.length);
      transforms.forEach((v, i) => mesh.setMatrixAt(i, v));
      parent.add(mesh);
    }
  }
  build(garage, false); yield;
  for (let i = 0; i < 6; i++) {
    const block = new T.Group();
    build(block,true,i);
    blocks.push(block);
    road.add(block); yield;
  }
  // Stable world-volume snowfall, not a layer of screen-facing white blobs.
  // Seeded position/depth, independent fall speeds, a gentle crosswind and a
  // short camera-relative exposure trail. One GPU draw; no per-frame CPU loops.
  const particles = new T.BufferGeometry();
  const coords = new Float32Array((software ? 3800 : 6400)*3);
  for(let i=0;i<coords.length;i++)coords[i]=random();
  particles.setAttribute("position",new T.BufferAttribute(coords,3));
  const uniforms={
    time:{value:0},offset:{value:0},speed:{value:0},height:{value:0},
    shelterZ:{value:0},pixelRatio:{value:1}
  };
  const shader=new T.ShaderMaterial({
    uniforms,transparent:true,depthWrite:false,
    vertexShader:`
      uniform float time,offset,speed,height,shelterZ,pixelRatio;
      varying float alpha,shape;varying vec2 streak;varying vec3 tint;
      void main(){
        float r=fract(position.x*431.),r2=fract(position.y*719.);
        float fall=.65+1.25*r;
        float wx=.23+.38*r2, drift=sin(time*.73+position.z*31.)*.41;
        vec3 p=vec3(position.x*52.+time*wx+drift,
          mod(position.y*12.-time*fall,12.),
          position.z*106.+offset+sin(time*.5+position.x*34.)*.53);
        p.x=cameraPosition.x+mod(p.x-cameraPosition.x+26.,52.)-26.;
        p.z=cameraPosition.z+mod(p.z-cameraPosition.z+53.,106.)-53.;
        // No heavy reflected-camera pass and no flakes in the solid café roof.
        alpha=0.;shape=1.;streak=vec2(0.);tint=vec3(.75,.82,.90);
        if(cameraPosition.y<-.065||
          (p.x>21.92&&p.x<30.1&&abs(p.z-shelterZ)<4.24&&p.y<3.84)){
          gl_Position=vec4(2.,2.,2.,1.);gl_PointSize=1.;return;
        }
        vec4 mv=viewMatrix*vec4(p,1.);
        float dist=-mv.z;
        if(dist<.65||dist>93.){
          gl_Position=vec4(2.,2.,2.,1.);gl_PointSize=1.;return;
        }
        gl_Position=projectionMatrix*mv;
        float focal=height*.5*projectionMatrix[1][1];
        float rawDiameter=(.015+.023*pow(r,2.3))*focal/max(.7,dist);
        float diameter=clamp(rawDiameter,.88*pixelRatio,3.35*pixelRatio);
        // Exposure vector from perspective projection of a flake's physical velocity.
        // Cap apparent trail to avoid arrows/sparks at racing speed.
        vec3 vel=(viewMatrix*vec4(wx,-fall,speed,0.)).xyz;
        vec2 pixVel=focal*(vel.xy*dist+mv.xy*vel.z)/(dist*dist);
        vec2 trail=pixVel*.016;
        float lengthTrail=length(trail), maxTrail=mix(1.65,4.55,smoothstep(2.,36.,speed))*pixelRatio;
        trail*=min(1.,maxTrail/max(.01,lengthTrail));
        float extent=diameter+length(trail)+pixelRatio*.48;
        gl_PointSize=clamp(extent,1.,6.6*pixelRatio);
        streak=vec2(trail.x,-trail.y)*.5/max(gl_PointSize,1.);
        shape=diameter*.49/max(gl_PointSize,1.);
        float nightFog=1.-smoothstep(36.,92.,dist);
        float subpixel=clamp(rawDiameter/(.65*pixelRatio) ,.58,1.);
        float lamp=exp(-pow((mod(p.z-offset+12.,24.)-12.)/4.1,2.))*exp(-pow((p.y-5.)/7.,2.));
        float nearFade=smoothstep(.7,2.1,dist);
        alpha=(.36+.56*r2)*nightFog*nearFade*subpixel*(.74+.26*lamp);
        tint=mix(vec3(.68,.81,.94),vec3(.98,.875,.70),lamp*.48);
      }`,
    fragmentShader:`
      varying float alpha,shape;varying vec2 streak;varying vec3 tint;
      void main(){
        vec2 p=gl_PointCoord-.5;
        float d=length(p-streak*clamp(dot(p,streak)/max(dot(streak,streak),.0001),-1.,1.));
        float a=(1.-smoothstep(shape*.39,max(shape,.095),d))*alpha;
        if(a<.012)discard;
        gl_FragColor=vec4(tint,a);
      }`
  });
  const flakes = new T.Points(particles, shader);
  flakes.frustumCulled = false;
  flakes.renderOrder = 10;
  flakes.layers.set(0);
  scene.add(flakes);
  return (dt: number, distance: number, speed: number) => {
    blocks.forEach((group,i)=>{
      group.position.z=(((distance + i*96) % 576 + 576) % 576)-240;
      // Buildings are already deep in the fog before this cutoff. Avoid
      // drawing extra rows of towers just to support the rear view on CPUs.
      group.visible=Math.abs(group.position.z-40)<(software?220:300);
    });
    uniforms.time.value += dt;
    uniforms.height.value = innerHeight*Math.min(devicePixelRatio,1.65);
    uniforms.pixelRatio.value=Math.min(devicePixelRatio,1.45);
    uniforms.speed.value = speed;
    uniforms.offset.value = distance % 106;
    uniforms.shelterZ.value=cafeOffset(distance);
  };
}
