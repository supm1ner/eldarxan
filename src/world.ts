import { pavement } from "./asphalt";
import { winterStages } from "./winter";
import { cafeOffset, driveRightAt } from "./route.ts";
import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

function canvas(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c.getContext("2d")!;
}
function texture(ctx: CanvasRenderingContext2D) {
  const t = new T.CanvasTexture(ctx.canvas);
  t.colorSpace = T.SRGBColorSpace;
  return t;
}
export function environment() {
  const c = canvas(1024, 512);
  const g = c.createLinearGradient(0, 0, 0, 512);
  for (const [i, col] of [
    "#444c83",
    "#798acf",
    "#b9ceff",
    "#252338",
    "#171932",
  ].entries())
    g.addColorStop(i / 4, col);
  c.fillStyle = g;
  c.fillRect(0, 0, 1024, 512);
  for (let i = 0; i < 64; i++) {
    c.fillStyle = ["#ffffff", "#ffa281", "#77acff"][i % 3];
    c.fillRect(
      Math.random() * 1024,
      150 + Math.random() * 110,
      2 + Math.random() * 12,
      Math.random() * 75,
    );
  }
  c.fillStyle = "white";
  c.fillRect(300, 75, 260, 36);
  c.fillRect(720, 100, 170, 25);
  const t = texture(c);
  t.mapping = T.EquirectangularReflectionMapping;
  return t;
}
function nightSky() {
  // World-space dome. The background used to be a camera-aligned 2D image.
  const dome = new T.Mesh(
    new T.SphereGeometry(290, 48, 32),
    new T.ShaderMaterial({
      side: T.BackSide,
      depthWrite: false,
      vertexShader: `varying vec3 dir;
    void main(){dir=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `varying vec3 dir;
    void main(){
      vec3 ray=normalize(dir);
      float y=max(ray.y,0.);
      vec3 sky=mix(vec3(.006,.011,.036),vec3(.079,.122,.217),exp(-y*6.));
      float moon=distance(ray,normalize(vec3(.27,.29,-1.)));
      sky+=vec3(.55,.65,.82)*(.19*exp(-moon*10.)+1.-smoothstep(.0175,.0188,moon));
      gl_FragColor=vec4(sky,1.);
      #include <colorspace_fragment>
    }`,
    }),
  );
  dome.renderOrder = -5;
  return dome;
}
const plane = new T.PlaneGeometry();
export function glow(
  parent: T.Object3D,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  color: number,
  opacity: number,
) {
  const mesh = new T.Mesh(
    plane,
    new T.MeshBasicMaterial({
      map: halo,
      color,
      transparent: true,
      opacity,
      depthWrite: false,
      blending: T.AdditiveBlending,
    }),
  );
  mesh.position.set(x, y, z);
  mesh.scale.set(w, h, 1);
  parent.add(mesh);
  return mesh;
}
const halo = (() => {
  const c = canvas(128, 128),
    g = c.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, "white");
  g.addColorStop(0.24, "#ffffff68");
  g.addColorStop(1, "#ffffff00");
  c.fillStyle = g;
  c.fillRect(0, 0, 128, 128);
  return texture(c);
})();
export function ground(
  parent: T.Object3D,
  x: number,
  z: number,
  w: number,
  h: number,
  color: number,
  opacity: number,
) {
  const mesh = glow(parent, x, 0.024, z, w, h, color, opacity);
  mesh.rotation.x = -Math.PI / 2;
  if (!color) mesh.material.blending = T.NormalBlending;
  return mesh;
}
// Material and mesh count do not grow with distance; absolute stations drive all
// placement. Batches prevent hundreds of individual lamp/reflection draw calls.
function highwayFurniture(parent: T.Group) {
  const slots=50, span=12, dummy=new T.Object3D(), cube=new T.BoxGeometry(1,1,1);
  function batch(n:number, geom:T.BufferGeometry, mat:T.Material) {
    const b=new T.InstancedMesh(geom,mat,n); b.frustumCulled=false;
    b.instanceMatrix.setUsage(T.DynamicDrawUsage); parent.add(b); return b;
  }
  const solid=(color:number)=>new T.MeshBasicMaterial({color});
  const guard=batch(slots*2,cube,solid(0x77899a)), cap=batch(slots*2,cube,solid(0xaebdc7));
  const post=batch(slots*2,cube,solid(0x434e5e)), reflect=batch(slots*2,cube,solid(0xfbae52));
  const pole=batch(slots*2,cube,solid(0x424c61)), arm=batch(slots*2,cube,solid(0x68788a));
  const bulb=batch(slots*2,cube,solid(0xffe7c2));
  const glowMat=(op:number)=>new T.MeshBasicMaterial({map:halo,color:0xffb678,transparent:true,depthWrite:false,opacity:op,blending:T.AdditiveBlending});
  const pool=batch(slots*2,plane,glowMat(.19)), bloom=batch(slots*2,plane,glowMat(.76));
  // Triangular section of ploughed, dirty snow at the outer shoulder.
  const ridgeGeom=new T.BufferGeometry();
  ridgeGeom.setAttribute("position",new T.Float32BufferAttribute([
    -.5,0,-.5,0,1,-.5,0,1,.5, -.5,0,-.5,0,1,.5,-.5,0,.5,
    0,1,-.5,.5,0,-.5,.5,0,.5, 0,1,-.5,.5,0,.5,0,1,.5],3));
  const ridge=batch(slots*2,ridgeGeom,new T.MeshBasicMaterial({color:0x8494a7,side:T.DoubleSide}));
  const all=[guard,cap,post,reflect,pole,arm,bulb,pool,bloom,ridge];
  function put(b:T.InstancedMesh,x:number,y:number,z:number,w:number,h:number,d:number,ry=0,rx=0) {
    dummy.position.set(x,y,z); dummy.rotation.set(rx,ry,0); dummy.scale.set(w,h,d);
    dummy.updateMatrix(); b.setMatrixAt(b.count++,dummy.matrix);
  }
  const group=new T.Group(); parent.add(group); for(const b of all)group.add(b);
  let previous=Infinity;
  return (distance:number)=>{
    const base=Math.floor(distance/span);
    group.position.z=distance-base*span;
    if(base===previous)return;
    previous=base; all.forEach(b=>b.count=0);
    for(let i=-slots/2;i<slots/2;i++) {
      const s=(base+i)*span, z=-i*span, apron=Math.abs(cafeOffset(s));
      for(const side of [-1,1]) {
        const edge=(d:number)=>side<0?-8.35:driveRightAt(d)+.35;
        const a=edge(s), b=edge(s+span), spanX=b-a, mid=(a+b)/2;
        if(side<0 || apron>86) {
          put(ridge,mid+side*.56,-.045,z-span*.5,1.28,.19+.06*Math.cos(s*.11),Math.hypot(spanX,span)+.02,-Math.atan2(spanX,span));
          const yaw=-Math.atan2(spanX,span), len=Math.hypot(spanX,span)+.04;
          put(guard,mid,.63,z-span*.5,.14,.32,len,yaw);
          put(cap,mid,.81,z-span*.5,.18,.05,len,yaw);
          put(post,a,.38,z,.13,.76,.18);
          put(reflect,a-side*.1,.69,z,.08,.12,.25);
        }
        if((base+i)%2===0 && (side<0||apron>27)) {
          const x=a+side*.45, tip=x-side*2.45;
          put(pole,x,4.35,z,.16,8.7,.17);
          put(arm,x-side*1.22,8.65,z,2.6,.12,.18);
          put(bulb,tip,8.52,z,1.05,.12,.34);
          put(pool,tip,.014,z,6,17,1,0,-Math.PI/2);
          put(bloom,tip,8.51,z+.2,5.2,3.4,1);
        }
      }
    }
    all.forEach(b=>b.instanceMatrix.needsUpdate=true);
  };
}
function lettering(text:string, bg:string, ink:string, w:number, h:number, sub='') {
  const c=canvas(768,160); c.fillStyle=bg; c.fillRect(0,0,768,160);
  c.strokeStyle=ink; c.lineWidth=3; c.strokeRect(7,7,754,146);
  c.fillStyle=ink; c.textAlign="center"; c.font='bold '+(sub?68:78)+'px sans-serif';
  c.fillText(text,384,sub?86:105,730);
  if(sub){ c.font='27px sans-serif';c.fillText(sub,384,129,725); }
  return new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({map:texture(c)}));
}
function coffeeStop(parent:T.Group) {
  const g=new T.Group();parent.add(g);
  const groups=new Map<number,T.BufferGeometry[]>();
  function box(x:number,y:number,z:number,w:number,h:number,d:number,colour:number) {
    if(!groups.has(colour))groups.set(colour,[]);
    groups.get(colour)!.push(new T.BoxGeometry(w,h,d).translate(x,y,z));
  }
  const wood=0xae7653, steel=0x333b42, gold=0xffcf91, tile=0xb7a38b, snow=0xb3c4cc;
  // Raised footpath is free of parked cars. The front has an actual open
  // 2.8 m entrance rather than a texture of a door.
  box(25.35,-.025,0,11.6,.18,12,0x657486);
  box(26,.11,0,8,.12,8.4,tile);box(29.92,1.77,0,.18,3.5,8.4,wood);
  for(const side of [-1,1]) {
    box(26,1.77,side*4.13,8,3.5,.18,0x84634f);
    box(22.02,.43,side*2.77,.15,.82,2.72,steel);
    box(22.02,1.73,side*3.98,.17,3.45,.17,steel);
    box(22.02,1.73,side*1.43,.17,3.45,.14,steel);
    box(22.02,2.92,side*2.74,.19,.12,2.7,steel);
    // Banquettes at the edges; the entrance-to-counter sightline stays open.
    box(25.05,.48,side*3.64,2.9,.42,.64,0x79706a);
    box(25.05,.9,side*3.93,2.9,.55,.13,0xa87854);
    box(25.05,.72,side*3.02,1.6,.09,.54,0xd6ad81);
    box(25.05,.37,side*3.02,.18,.7,.2,steel);
  }
  // Continuous soffit, lit pelmet, snow cap and open underside.
  box(25.4,3.64,0,10,.3,9.4,steel);
  box(25.4,3.83,0,10.08,.11,9.5,snow);
  box(20.54,3.43,0,.11,.08,8.97,gold);
  box(22.02,3.12,0,.16,.78,2.85,wood);
  // Counter, espresso group, brass steam wand, stacked cups and menu panels.
  box(27.75,.55,0,1,1.05,4,wood);box(27.75,1.11,0,1.14,.1,4.12,tile);
  box(27.8,1.42,.65,.55,.55,.95,steel);box(27.47,1.45,.65,.09,.14,.81,0xa7afab);
  box(27.48,1.34,.37,.04,.21,.04,gold);
  for(let i=0;i<4;i++)box(27.45,1.22,-.55-i*.24,.13,.16,.13,0xffebd2);
  for(let i=-1;i<=1;i++){box(29.78,2.18,i*1.22,.11,.91,.94,steel);
    for(let j=0;j<4;j++)box(29.71,2.42-j*.12,i*1.22,.025,.025,.53-j*.06,tile);}
  for(let z=-2;z<=2;z+=2){
    box(26.65,3.28,z,.035,.55,.035,steel);
    box(26.65,2.97,z,.58,.12,.55,gold);
  }
  // Four open parking bays, separate pedestrian crossing, wayfinding before
  // the taper and a double-sided illuminated pylon for the return trip.
  for(const z of [-15,-9,-3,3,9,15])box(16,.026,z,5.4,.022,.095,0xd9d1bc);
  for(let i=0;i<6;i++)box(17.8+i*.68,.032,0,.32,.024,1.68,tile);
  for(const z of [-12,12]) {
    box(20.15,.43,z,.22,.86,.22,steel);box(20.15,.85,z,.26,.1,.26,gold);
  }
  box(19.3,2.9,21,.33,5.8,.34,wood);
  box(19.3,4.75,21,4.5,1.38,.25,steel);
  for(const dir of [-1,1]) {
    const m=lettering("P   /   КОФЕ","#21343b","#ffe8c4",4.48,1.34,"СЪЕЗД  •  24 ЧАСА");
    m.position.set(19.3,4.75,21+dir*.132);m.rotation.y=dir===-1?Math.PI:0;g.add(m);
  }
  const fascia=lettering("КОФЕМАНИЯ","#433129","#ffe2a9",7.2,.99,"ЭСПРЕССО-БАР   /   24 ЧАСА");
  fascia.position.set(20.38,3.45,0);fascia.rotation.y=-Math.PI/2;g.add(fascia);
  const approach=lettering("P   КОФЕМАНИЯ  ↗","#153a49","#e3f3ef",5.8,1.75,"150 м   •   ПАРКОВКА");
  approach.position.set(13.1,3.3,150);g.add(approach);
  box(13.1,1.3,150,.18,2.6,.18,steel);
  for(const [color,parts] of groups){ const merged=mergeGeometries(parts);
    g.add(new T.Mesh(merged,new T.MeshBasicMaterial({color})));
    for(const p of parts)p.dispose(); }
  const glass=new T.MeshBasicMaterial({color:0xafd5ed,transparent:true,opacity:.14,depthWrite:false,side:T.DoubleSide});
  for(const dir of [-1,1]){const window=new T.Mesh(new T.PlaneGeometry(2.46,1.97),glass);
    window.position.set(22.02,1.86,dir*2.72);window.rotation.y=-Math.PI/2;g.add(window);}
  ground(g,21.8,0,6.5,10,0xffa754,.28);
  return (distance:number)=>{
    const relative=cafeOffset(distance);g.position.z=relative;g.visible=Math.abs(relative)<510;
  };
}

function paving(road: boolean) {
  const n=256, c=canvas(n,n), img=c.createImageData(n,n);
  let seed=road?51384:74421;
  // One short seeded lane tile, including de-iced wheel tracks. Markings are
  // painted in world metres by the road shader and never stretch in a merge.
  for(let y=0;y<n;y++)for(let x=0;x<n;x++) {
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    const drift=Math.sin(y*Math.PI/32)*1.4+Math.sin(y*Math.PI/64)*1.6;
    const rut=Math.min(Math.abs(x-79-drift),Math.abs(x-177-drift));
    const dry=road ? Math.min(1,rut/26) : .76;
    const ridge=road ? .08*Math.cos(x*Math.PI/32)+.18*Math.cos(x*Math.PI/128) : .11*Math.sin(x*Math.PI/64);
    const dust=dry*(13+ridge*18)+((seed>>>24)-127)*.098;
    const i=(y*n+x)*4;img.data[i]=30+dust;img.data[i+1]=33+dust;img.data[i+2]=47+dust;img.data[i+3]=255;
  }
  c.putImageData(img,0,0);
  if(!road){ c.fillStyle="#b7bdc19e";c.fillRect(12,0,2,n*.56);c.fillRect(12,0,25,2); }
  const map=texture(c);map.wrapS=map.wrapT=T.RepeatWrapping;map.anisotropy=4;return map;
}
function* buildWorld(scene: T.Scene, kit:T.Group, software:boolean) {
  scene.environmentIntensity = 1.15;
  scene.add(nightSky());
  const garage = new T.Group(),
    road = new T.Group();
  scene.add(garage, road);
  const light = new T.DirectionalLight(0xffe6da, 1.85);
  light.position.set(4, 6, 3);
  const rim = new T.DirectionalLight(0x9cadff, 2.8);
  rim.position.set(-5, 3, -3);
  scene.add(light, rim, new T.HemisphereLight(0xfffaff, 0x927c91, 1.1));
  const lot = pavement(paving(false), true, software),
    wet = pavement(paving(true), false, software);
  garage.add(lot.plane);
  road.add(wet.plane);
  yield;
  const lamp = new T.PointLight(0xffc48a, 105, 19, 2);
  const blue = new T.PointLight(0x78baff, 90, 17, 2);
  lamp.position.set(-4, 5, 1);
  blue.position.set(6, 4, -3);
  garage.add(lamp, blue);
  const parts = new Map<number, T.BufferGeometry[]>();
  function box(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    col: number,
  ) {
    if (!parts.has(col)) parts.set(col, []);
    parts.get(col)!.push(new T.BoxGeometry(w, h, d).translate(x, y, z));
  }
  function finish(parent: T.Group) {
    for (const [color, list] of parts)
      parent.add(
        new T.Mesh(mergeGeometries(list), new T.MeshBasicMaterial({ color })),
      );
    parts.clear();
  }
  const exit = canvas(1024, 176);
  exit.fillStyle = "#063959";
  exit.fillRect(0, 0, 1024, 176);
  exit.strokeStyle = "white";
  exit.lineWidth = 7;
  exit.strokeRect(6, 6, 1012, 164);
  exit.fillStyle = "white";
  exit.font = "bold 92px sans-serif";
  exit.textAlign = "center";
  exit.fillText("↑   ВЫЕЗД   МКАД   ↑", 512, 121);
  const sign = new T.Mesh(
    new T.PlaneGeometry(14, 2.4),
    new T.MeshBasicMaterial({ map: texture(exit) }),
  );
  sign.position.set(0, 5.6, -44);
  garage.add(sign);
  for (const s of [-1, 1]) {
    box(s * 19.7, 0.58, -46, 24.6, 1.16, 0.5, 0x354261);
    box(s * 19.7, 1.19, -46, 24.6, 0.09, 0.55, 0xbbd8e6);
    box(s * 7.1, 3, -44, 0.26, 6, 0.22, 0x344764);
    box(s * 32, 0.56, -11, 0.5, 1.12, 70, 0x384867);
    for (let i = 0; i < 5; i++) {
      const z = 21 - i * 16;
      box(s * 32, 4, z, 0.18, 8, 0.18, 0x161b2c);
      box(s * 31.4, 8, z, 1.4, 0.15, 0.24, 0xffeee0);
      glow(garage, s * 31.4, 8, z + 0.1, 7, 5, 0xffc47a, 0.96);
      ground(garage, s * 29, z, 13, 16, 0xffbf76, 0.31);
    }
  }
  box(0, 0.58, 24, 64, 1.16, 0.45, 0x314265);
  finish(garage);
  yield;
  const field=new T.Mesh(new T.PlaneGeometry(225,740),new T.MeshBasicMaterial({color:0x64748a}));
  field.rotation.x=-Math.PI/2;field.position.y=-.075;road.add(field);
  const furniture=highwayFurniture(road), cafe=coffeeStop(road);yield;
  const signs = new T.Group();
  road.add(signs);
  const c = canvas(2048, 320);
  c.fillStyle = "#063356";
  c.fillRect(0, 0, 2048, 320);
  c.strokeStyle = "#c6e8fa";
  c.lineWidth = 7;
  c.strokeRect(9, 9, 2030, 302);
  c.fillStyle = "#f1fbff";
  c.textAlign = "center";
  c.font = "bold 80px sans-serif";
  c.fillText("МКАД", 490, 109);
  c.fillText("МОСКВА-СИТИ", 1536, 109);
  c.fillRect(1021, 8, 6, 304);
  c.font = "bold 36px sans-serif";
  c.fillText("RING ROAD", 490, 162);
  c.fillText("MOSCOW CITY", 1536, 162);
  c.font = "bold 109px sans-serif";
  for (const x of [490,1536]) c.fillText("↓", x, 275);
  const panels = new T.MeshBasicMaterial({ map: texture(c) });
  for (const z of [-440,-40,360]) {
    const panel = new T.Mesh(new T.PlaneGeometry(14, 2.18), panels);
    panel.position.set(0, 6.8, z);
    signs.add(panel);
    for (const side of [-1, 1])
      box(side < 0 ? -9.1 : 21.5, 4, z - 0.28, 0.26, 8, 0.35, 0x263346);
    for (const h of [6.15, 7.53]) box(6.2, h, z - 0.22, 30.9, 0.21, 0.23, 0x435369);
    box(0, 7.91, z, 14.2, 0.09, 0.38, 0xc0d0e7);
    for (const sx of [-5.4, -1.8, 1.8, 5.4]) {
      box(sx, 7.85, z + 0.24, 0.86, 0.06, 0.25, 0xf5faff);
      glow(signs, sx, 7.85, z + 0.4, 2.4, 0.84, 0x87caff, 0.9);
    }
  }
  finish(signs);
  const mergeSign=new T.Group(), face=lettering("ПРАВЫЙ РЯД  ↖","#183948","#f5e7bf",5.2,1.4,"СУЖЕНИЕ   /   100 м");
  face.position.y=3.1;mergeSign.add(face);
  for(const side of [-1,1]) box(side*1.8,1.42,-.07,.12,2.84,.12,0x68798a);
  finish(mergeSign);road.add(mergeSign);
  const fog = new T.FogExp2(0x283958, 0.0105);
  const haze = new T.FogExp2(0x34436a, 0.0058);
  const snowfall = yield* winterStages(scene, garage, road, kit, software);
  // Default snapshot is parking. Staging buffers get valid positions even
  // before the first real highway tick.
  furniture(0); cafe(0);wet.update(0,0,0,0,false);road.visible=false;
  const warmFrame=()=>new Promise<void>(resolve=>requestAnimationFrame(()=>resolve()));
  return {
    async prewarm(renderer:T.WebGLRenderer, _camera:T.Camera) {
      // First actual draws upload the reflector targets/instance buffers and
      // prime the exact lamp-count shader variants before Start is available.
      const cam=new T.PerspectiveCamera(64,1,.12,380);
      cam.position.set(1.4,2.1,7);cam.lookAt(0,2,-45);
      const target=new T.WebGLRenderTarget(48,32,{depthBuffer:true,stencilBuffer:false});
      const wasGarage=garage.visible, wasRoad=road.visible, wasScene=scene.visible, wasFog=scene.fog;
      const env=scene.environment, stage=scene.parent instanceof T.Scene?scene.parent:null;
      const select=(onRoad:boolean)=>{
        scene.environment=stage?.environment??env;scene.visible=true;
        garage.visible=!onRoad;road.visible=onRoad;scene.fog=onRoad?fog:haze;
      };
      const restore=()=>{
        garage.visible=wasGarage;road.visible=wasRoad;scene.visible=wasScene;
        scene.fog=wasFog;scene.environment=env;
      };
      try {
        for(const onRoad of [false,true]) {
          await warmFrame();
          // Off-screen targets use linear colour shaders, whereas the canvas
          // uses sRGB. Prime the canvas programs as well, without displaying
          // a world frame in the showroom or waiting with altered visibility.
          let compiled:Promise<unknown>;
          try { select(onRoad);compiled=renderer.compileAsync(scene,cam); }
          finally {restore();}
          await compiled;
          const previous=renderer.getRenderTarget(), face=renderer.getActiveCubeFace(), lod=renderer.getActiveMipmapLevel();
          try {
            select(onRoad); renderer.setRenderTarget(target);renderer.render(scene,cam);
          } finally {renderer.setRenderTarget(previous,face,lod);restore();}
        }
      } finally {target.dispose();}
    },
    update(
      driving: boolean,
      distance: number,
      dt: number,
      speed: number,
      x: number,
      yaw: number,
      running: boolean,
    ) {
      wet.update(x, 0, yaw, distance, running);
      lot.update(x, -distance, yaw, 0, running);
      const pool = 0.5 + 0.5 * Math.cos((distance * Math.PI) / 12);
      light.intensity = driving ? 0.42 + pool * 1.6 : 1.75;
      light.position.set(
        driving ? 6 - x : 4,
        7,
        driving ? 8 * Math.sin((distance * Math.PI) / 12) : 3,
      );
      rim.intensity = driving ? 1.42 : 2.55;
      scene.environmentIntensity = driving ? 0.58 + 0.23 * pool : 1.05;
      signs.position.z = ((distance%400)+400)%400;
      snowfall(dt, driving ? distance : 0, speed);
      garage.visible = !driving;
      road.visible = driving;
      scene.fog = driving ? fog : haze;
      if(driving){
        furniture(distance); cafe(distance);
        const k=Math.floor(distance/2640), a=905+k*2640,b=1650+k*2640;
        const station=Math.abs(distance-a)<Math.abs(distance-b)?a:b;
        mergeSign.position.set(driveRightAt(station)+3.3,0,distance-station);mergeSign.visible=Math.abs(distance-station)<310;
      }
    },
  };
}

/** Legacy synchronous factory for embedders; use prepareWorld during the menu. */
export function world(scene:T.Scene, kit:T.Group, software:boolean) {
  const g=buildWorld(scene,kit,software);
  for(;;) { const next=g.next(); if(next.done) return next.value; }
}
export async function prepareWorld(scene:T.Scene,kit:T.Group,software:boolean):Promise<ReturnType<typeof world>> {
  const g=buildWorld(scene,kit,software);
  for(;;) {
    await new Promise<void>(resolve=>{
      if("requestIdleCallback" in window) window.requestIdleCallback(()=>resolve(),{timeout:80});
      else setTimeout(resolve,0);
    });
    const next=g.next();if(next.done) return next.value;
  }
}
