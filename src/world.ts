import { pavement } from "./asphalt";
import { highwayStations } from "./night-atmosphere";
import { winterStages } from "./winter";
import { cafeOffset, driveRightAt } from "./route.ts";
import { loadUrbanAssets, repeatTexture, urbanProp, type UrbanAssets } from "./urbanassets";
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
let clouds:T.CanvasTexture|undefined;
function cloudMap(){
  if(clouds)return clouds;
  // Small tileable atmospheric density field, baked once, not high-frequency
  // per-pixel raymarching. Horizontal cells are stretched into winter strata.
  const w=256,h=96,c=canvas(w,h),data=c.createImageData(w,h);
  const l=(x:number,y:number,n:number,m:number)=>{const a=((x%n)+n)%n,b=Math.min(m,Math.max(0,y)),k=Math.imul(a*931+b*1717+919,1597334677);return((k^(k>>>14))>>>0)/4294967295;};
  const f=(x:number,y:number,n:number,m:number)=>{
    const u=x*n,v=y*m,i=Math.floor(u),j=Math.floor(v),t=u-i,k=v-j,sm=t*t*(3-2*t),sn=k*k*(3-2*k);
    return (l(i,j,n,m)*(1-sm)+l(i+1,j,n,m)*sm)*(1-sn)+(l(i,j+1,n,m)*(1-sm)+l(i+1,j+1,n,m)*sm)*sn;
  };
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const u=x/w,v=y/h;
    const density=.47*f(u,v,10,8)+.31*f(u,v,21,17)+.16*f(u,v,45,33)+.06*f(u,v,80,54);
    const i=4*(y*w+x);data.data[i]=density*255;data.data[i+1]=f(u+.1,v,14,22)*255;data.data[i+2]=0;data.data[i+3]=255;
  }
  c.putImageData(data,0,0);clouds=new T.CanvasTexture(c.canvas);clouds.wrapS=T.RepeatWrapping;
  // The field is low-frequency. A mipmap's implicit azimuth derivatives at
  // atan's branch cut would select one coarser tile and draw a vertical seam.
  clouds.generateMipmaps=false;clouds.minFilter=T.LinearFilter;return clouds;
}
export function nightSky(horizon?:{texture:T.Texture;towards:T.Vector2}) {
  const dome=new T.Mesh(new T.SphereGeometry(290,40,24),new T.ShaderMaterial({
    side:T.BackSide,depthWrite:false,defines:horizon?{CITY_HORIZON:1}:{},
    uniforms:{strata:{value:cloudMap()},...(horizon?{skylineMap:{value:horizon.texture},skylineFacing:{value:horizon.towards}}:{})},
    vertexShader:`varying vec3 dir;varying vec2 coord;
    void main(){coord=uv;dir=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`uniform sampler2D strata;varying vec3 dir;varying vec2 coord;
    #ifdef CITY_HORIZON
      uniform sampler2D skylineMap; uniform vec2 skylineFacing;
    #endif
    void main(){
      vec3 ray=normalize(dir-cameraPosition);float y=max(ray.y,0.);
      float az=atan(ray.x,ray.z)/6.28318530718+.5;
      vec2 clouds=texture2D(strata,vec2(az,clamp(y*.91+.23,0.,1.))).rg;
      // Looking along a shallow layer compresses distant features into
      // streaks. Sample the second altitude out of phase with the first.
      vec2 veil=texture2D(strata,vec2(az+.21,clamp(.17+sqrt(y)*.76,0.,1.))).rg;
      float bank=smoothstep(.38,.65,clouds.x+.038*(veil.g-.5))*(.67+.33*clouds.y);
      float layer=smoothstep(.48,.73,veil.x)*(.44+.56*veil.g);
      float nearH=exp(-y*9.);
      vec3 sky=mix(vec3(.0019,.0038,.0102),vec3(.012,.019,.032),nearH);
      vec2 urbanDirection=normalize(vec2(.72,-.37));
      #ifdef CITY_HORIZON
        urbanDirection=skylineFacing;
      #endif
      float urban=pow(max(0.,dot(ray.xz,urbanDirection)),3.);
      sky+=vec3(.028,.014,.007)*(urban*.83+.17)*exp(-abs(y-.025)*13.);
      // High ice catches cool moonlight; low cloud undersides return a
      // warmer city glow only toward the built-up centre, not all around.
      sky=mix(sky,vec3(.012,.019,.036),layer*.38);
      sky*=1.-bank*.37;
      sky+=bank*(vec3(.004,.006,.010)+vec3(.044,.030,.017)*urban*sqrt(nearH));
      vec3 moonDir=normalize(vec3(.27,.29,-1.));float r=distance(ray,moonDir);
      float shell=(.58*exp(-r*22.)+.13*exp(-r*7.))*.052;
      float lunar=(1.-smoothstep(.0073,.0089,r))*(.58+.42*clouds.g);
      sky+=vec3(.54,.65,.82)*(shell*(1.+layer*.6)+lunar*.78)*(1.-bank*.83)*(1.-.33*layer);
      #ifdef CITY_HORIZON
        float elevation=asin(clamp(ray.y,-1.,1.));
        float band=(elevation+.015)/(.19+.015);
        if(band>=0.&&band<=1.){
          vec4 skyline=texture2D(skylineMap,vec2(az,band));
          sky=mix(sky,skyline.rgb,skyline.a*.93);
        }
      #endif
      gl_FragColor=vec4(sky,1.);
      #include <colorspace_fragment>
    }`
  }));dome.renderOrder=-5;return dome;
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
function highwayFurniture(parent: T.Group, assets?:UrbanAssets) {
  const slots=50, span=12, dummy=new T.Object3D(), cube=new T.BoxGeometry(1,1,1);
  function batch(n:number, geom:T.BufferGeometry, mat:T.Material) {
    const b=new T.InstancedMesh(geom,mat,n); b.frustumCulled=false;
    b.instanceMatrix.setUsage(T.DynamicDrawUsage); parent.add(b); return b;
  }
  const solid=(color:number)=>new T.MeshBasicMaterial({color:new T.Color(color).multiplyScalar(.34)});
  const guard=batch(slots*2,cube,solid(0x77899a)), cap=batch(slots*2,cube,solid(0xaebdc7));
  const post=batch(slots*2,cube,solid(0x434e5e)), reflect=batch(slots*2,cube,solid(0xfbae52));
  const pole=batch(slots*2,cube,solid(0x424c61)), arm=batch(slots*2,cube,solid(0x68788a));
  const bulb=batch(slots*2,cube,new T.MeshBasicMaterial({color:0xffe6c6}));
  const glowMat=(op:number)=>new T.MeshBasicMaterial({map:halo,color:0xffc48b,side:T.DoubleSide,transparent:true,depthWrite:false,opacity:op,blending:T.AdditiveBlending});
  const pool=batch(slots*2,plane,glowMat(.085)), bloom=batch(slots*2,plane,glowMat(.32));
  // Ploughed snow has a rounded uneven crown, darker packed edges, not
  // repeating razor wedges. The shared mesh continues seamlessly at joins.
  const ridgeGeom=new T.BufferGeometry(),verts:number[]=[],colors:number[]=[],indices:number[]=[];
  const across=[-.5,-.40,-.27,-.11,.08,.23,.38,.5],heights=[0,.13,.52,.91,1,.7,.30,0];
  const baseColour=new T.Color(0x474d5b),powderColour=new T.Color(0x77879c);
  for(let i=0;i<=12;i++)for(let j=0;j<across.length;j++){
    const z=i/12-.5, w=heights[j]*(.82+.16*Math.cos(i*Math.PI/3+.72*j));
    verts.push(across[j],w,z);
    const c=baseColour.clone().lerp(powderColour,Math.min(1,w*.89+.09*Math.sin(j*8.2+i*.51)));
    colors.push(c.r,c.g,c.b);
    if(i>0&&j>0){const k=i*across.length+j;indices.push(k,k-1,k-across.length,k-1,k-across.length-1,k-across.length);}
  }
  ridgeGeom.setAttribute("position",new T.Float32BufferAttribute(verts,3));
  ridgeGeom.setAttribute("color",new T.Float32BufferAttribute(colors,3));ridgeGeom.setIndex(indices);
  const ridge=batch(slots*2,ridgeGeom,new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide}));
  // Raised half-cleared sidewalks behind the safety rail. Real 1.8 m
  // Poly Haven paving repeat and a narrow curb provide recognisable scale.
  const walkGeo=new T.PlaneGeometry(1,1), walkUV=walkGeo.attributes.uv;
  for(let i=0;i<walkUV.count;i++)walkUV.setXY(i,walkUV.getX(i)*1.35,walkUV.getY(i)*6.667);
  const walkMap=assets?repeatTexture(assets.pavement,1,1):null;
  const sidewalk=batch(slots*2,walkGeo,new T.MeshBasicMaterial({map:walkMap,color:0x656d7b,side:T.DoubleSide}));
  const curb=batch(slots*2,cube,solid(0x858581));
  const panelsCanvas=canvas(256,96);
  const skyTint=panelsCanvas.createLinearGradient(0,0,0,96);skyTint.addColorStop(0,"#54606f");skyTint.addColorStop(.4,"#3d4d5a");skyTint.addColorStop(1,"#303d4a");
  panelsCanvas.fillStyle=skyTint;panelsCanvas.fillRect(0,0,256,96);
  for(let i=0;i<96;i+=5){panelsCanvas.fillStyle="#b9cddd25";panelsCanvas.fillRect(0,i,256,1);panelsCanvas.fillStyle="#1d273690";panelsCanvas.fillRect(0,i+2,256,2);}
  for(const x of [3,65,129,193,251]){panelsCanvas.fillStyle="#252c38";panelsCanvas.fillRect(x,0,2,96);for(const y of [5,89]){panelsCanvas.fillStyle="#87939e";panelsCanvas.fillRect(x,y,2,2);}}
  const acoustic=batch(slots*2,cube,new T.MeshBasicMaterial({map:texture(panelsCanvas),color:0xbac7cd}));
  const noiseBase=batch(slots*2,cube,solid(0x687078)),noisePost=batch(slots*2,cube,solid(0x75808a));
  const all=[guard,cap,post,reflect,pole,arm,bulb,pool,bloom,ridge,sidewalk,curb,acoustic,noiseBase,noisePost];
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
          put(ridge,mid+side*.72,-.045,z-span*.5,1.64,.38+.09*Math.cos(s*.11),Math.hypot(spanX,span)+.02,-Math.atan2(spanX,span));
          const yaw=-Math.atan2(spanX,span), len=Math.hypot(spanX,span)+.04;
          put(guard,mid,.63,z-span*.5,.14,.32,len,yaw);
          put(cap,mid,.81,z-span*.5,.18,.05,len,yaw);
          put(post,a,.38,z,.13,.76,.18);
          put(reflect,a-side*.1,.69,z,.08,.12,.25);
          put(sidewalk,mid+side*2.12,.045,z-span*.5,2.35,len,1,yaw,-Math.PI/2);
          put(curb,mid+side*3.32,.016,z-span*.5,.16,.15,len,yaw);
          const seq=(((base+i+(side<0?19:0))%49)+49)%49;
          if(seq>=11&&seq<=18&&apron>105){
            const h=2.5+.17*Math.min(3,seq-11,18-seq),x=mid+side*3.68;
            put(noiseBase,x,.32,z-span*.5,.34,.65,len,yaw);
            put(acoustic,x,.63+h/2,z-span*.5,.17,h,len,yaw);
            put(noisePost,a+side*3.68,(h+.64)*.5,z,.27,h+.64,.19,yaw);
          }
        }
        if((base+i)%2===0 && (side<0||apron>27)) {
          const x=a+side*.45, tip=x-side*2.45;
          put(pole,x,4.35,z,.16,8.7,.17);
          put(arm,x-side*1.22,8.65,z,2.6,.12,.18);
          put(bulb,tip,8.52,z,1.05,.12,.34);
          put(pool,tip,.014,z,11,18,1,0,-Math.PI/2);
          put(bloom,tip,8.51,z+.2,2.7,1.78,1);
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
function coffeeStop(parent:T.Group,assets?:UrbanAssets) {
  const g=new T.Group();parent.add(g);
  const groups=new Map<number,T.BufferGeometry[]>();
  function add(colour:number,geom:T.BufferGeometry) {
    if(!groups.has(colour))groups.set(colour,[]);
    groups.get(colour)!.push(geom);
  }
  function box(x:number,y:number,z:number,w:number,h:number,d:number,colour:number) {
    add(colour,new T.BoxGeometry(w,h,d).translate(x,y,z));
  }
  function cylinder(x:number,y:number,z:number,top:number,bottom:number,h:number,colour:number,rx=0,rz=0) {
    add(colour,new T.CylinderGeometry(top,bottom,h,18,1).rotateX(rx).rotateZ(rz).translate(x,y,z));
  }
  function panel(x:number,y:number,z:number,w:number,h:number,rotation:number,map:T.Texture) {
    const m=new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({map}));
    m.position.set(x,y,z);m.rotation.y=rotation;g.add(m);
  }
  // Bake the warmth of low pendants into small seamless textures; no additional
  // dynamic lights or per-window shaders on the already busy highway.
  const varnish=canvas(512,256),grain=varnish.createImageData(512,256);
  let rng=33817;
  for(let y=0;y<256;y++)for(let x=0;x<512;x++){
    rng=(Math.imul(rng,1664525)+1013904223)>>>0;
    const grainX=x+3*Math.sin(y*.036)+7*Math.sin(y*.011+x*.023);
    const v=13*Math.sin(grainX*.41)+7*Math.sin(grainX*.94)+((rng>>>24)-127)*.055;
    const light=21*Math.exp(-Math.pow((y-22)/140,2));
    const q=(y*512+x)*4;
    grain.data[q]=111+v+light;grain.data[q+1]=73+v*.72+light*.72;grain.data[q+2]=48+v*.39+light*.4;grain.data[q+3]=255;
  }
  varnish.putImageData(grain,0,0);
  varnish.fillStyle="#231b17";for(let j=0;j<512;j+=64)varnish.fillRect(j,0,1,256);
  const grainMap=texture(varnish);
  const ceramic=canvas(384,256);
  ceramic.fillStyle="#b6ab95";ceramic.fillRect(0,0,384,256);
  for(let y=0;y<256;y+=32)for(let x=0;x<384;x+=64){
    ceramic.fillStyle=["#bcb6a2","#cac0a9","#c7bea9","#b8b29d"][((y/32+x/64*7)%4+4)%4];
    ceramic.fillRect(x+(y%64?32:0)-32,y+1,62,30);
  }
  const backTile=texture(ceramic);
  const wood=0xae7653, steel=0x333b42, gold=0xffcf91, tile=0xb7a38b, snow=0xb3c4cc;
  // Raised footpath is free of parked cars. The front has an actual open
  // 2.8 m entrance rather than a texture of a door.
  box(25.35,-.025,0,11.6,.18,12,0x657486);
  box(26,.11,0,8,.12,8.4,tile);box(29.92,1.77,0,.18,3.5,8.4,wood);
  panel(29.818,1.8,0,8.2,3.36,-Math.PI/2,grainMap);
  panel(29.804,1.19,0,7.9,1.6,-Math.PI/2,backTile);
  // Long tile joints, aligned with the side bench bays.
  for(let x=22.15;x<29.9;x+=.83)box(x,.173,0,.015,.004,8.2,0x928c7d);
  for(let z=-3.82;z<4;z+=.88)box(26,.175,z,7.8,.004,.015,0x928c7d);
  for(const side of [-1,1]) {
    box(26,1.77,side*4.13,8,3.5,.18,0x84634f);
    panel(26,1.62,side*4.032,7.88,2.91,side>0?Math.PI:0,grainMap);
    box(25.97,1.37,side*4.005,7.83,.045,.035,gold);
    for(let i=0;i<7;i++)box(23.85+i*.39,.71,side*3.63,.015,.04,.57,0x968575);
    const art=lettering("АРАБИКА","#39352d","#e3cc96",1.1,.55,"КОФЕ  •  СВЕЖАЯ ОБЖАРКА");
    art.position.set(24.9,1.95,side*4.018);art.rotation.y=side>0?Math.PI:0;g.add(art);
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
  // Counter: vertical walnut front, chamfered-looking layered stone edge,
  // two chromed espresso groupheads and cylindrical paper cups on saucers.
  box(27.75,.55,0,1,1.05,4,wood);
  panel(27.238,.59,0,3.94,.94,-Math.PI/2,grainMap);
  box(27.75,.23,0,1.035,.12,4.05,steel);
  box(27.75,1.11,0,1.14,.10,4.12,tile);box(27.17,1.104,0,.04,.052,4.14,gold);
  box(27.84,1.43,.66,.61,.55,1.08,steel);
  box(27.51,1.58,.66,.085,.16,1.06,0xc3c8c5);
  box(27.52,1.22,.66,.09,.10,.98,0x9a9d96);
  for(const z of [.43,.89]){
    cylinder(27.41,1.49,z,.087,.087,.09,0xced1ca,0,Math.PI/2);
    cylinder(27.40,1.37,z,.052,.05,.15,0xa9ada6);
    box(27.30,1.46,z,.15,.045,.04,steel);
    cylinder(27.38,1.223,z,.081,.057,.125,0xffebd2);
  }
  box(27.46,1.34,1.13,.043,.22,.04,gold);
  for(let i=0;i<4;i++){
    const z=-.56-i*.275;
    cylinder(27.45,1.175,z,.102,.085,.024,tile);
    cylinder(27.45,1.26,z,.077,.053,.15,0xffebd2);
    cylinder(27.45,1.337,z,.069,.069,.009,0x573a2d);
  }
  // Back bar display shelves and a chalk menu drawn as small native textures.
  box(29.38,.99,0,.82,.11,7.2,steel);
  for(const side of [-1,1]){
    box(29.51,1.71,side*2.93,.62,.06,1.42,wood);
    for(let j=0;j<3;j++) {
      cylinder(29.38,1.90,side*(2.52+j*.32),.108,.103,.33,0x6f4d32);
      cylinder(29.38,2.079,side*(2.52+j*.32),.116,.116,.024,0xb0aca0);
    }
  }
  const menuItems=["ЭСПРЕССО","КАПУЧИНО","ЛАТТЕ"];
  for(let i=-1;i<=1;i++){
    box(29.78,2.18,i*1.29,.09,.94,1.19,steel);
    const menu=lettering(menuItems[i+1],"#28312d","#ffdfb1",1.13,.87,"100% АРАБИКА");
    menu.position.set(29.725,2.18,i*1.29);menu.rotation.y=-Math.PI/2;g.add(menu);
  }
  for(let z=-2;z<=2;z+=2){
    cylinder(26.65,3.28,z,.022,.022,.55,steel);
    cylinder(26.65,3.02,z,.19,.34,.23,steel);
    cylinder(26.65,2.895,z,.30,.30,.035,gold);
    const pool=ground(g,26.4,z,2.65,2.65,0xffb06a,.16);
    pool.position.y=.184;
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
  ground(g,21.8,0,6.5,10,0xffa754,.21);
  if(assets){
    // Real CC0 street furnishings, outside the café entry/parking footprint.
    g.add(urbanProp(assets.bench,24.1,5.38,Math.PI/2,1.27,.078,.94));
    g.add(urbanProp(assets.utility,29.6,-5.66,.12,1.1,.06,.8));
    const wallMap=repeatTexture(assets.brick,8/1.9,3.45/1.9);
    const wallMat=new T.MeshBasicMaterial({map:wallMap,color:0x8c8581});
    for(const side of [-1,1]){
      const sidePanel=new T.Mesh(new T.PlaneGeometry(7.99,3.45),wallMat);
      sidePanel.position.set(26,1.79,side*4.224);sidePanel.rotation.y=side>0?0:Math.PI;
      g.add(sidePanel);
    }
    const back=new T.Mesh(new T.PlaneGeometry(8.39,3.45),wallMat);
    back.position.set(30.014,1.79,0);back.rotation.y=Math.PI/2;g.add(back);
    const footMap=repeatTexture(assets.pavement,4.5,5.4);
    const floor=new T.Mesh(new T.PlaneGeometry(8.6,11.7),new T.MeshBasicMaterial({map:footMap,color:0x99928a}));
    floor.rotation.x=-Math.PI/2;floor.position.set(25.31,.072,0);g.add(floor);
  }
  return (distance:number)=>{
    const relative=cafeOffset(distance);g.position.z=relative;g.visible=Math.abs(relative)<510;
  };
}

function paving(road: boolean,photo?:HTMLImageElement) {
  if(photo){
    const t=new T.Texture(photo);t.colorSpace=T.SRGBColorSpace;t.wrapS=t.wrapT=T.RepeatWrapping;
    t.anisotropy=4;t.needsUpdate=true;return t;
  }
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
    const chips=((seed>>>24)-127)*.11;
    const wetBreak=6*Math.sin(x*.11+Math.sin(y*.049)*2)*Math.cos(y*.075);
    const dust=dry*(27+ridge*32+wetBreak)+chips;
    const i=(y*n+x)*4;img.data[i]=30+dust;img.data[i+1]=33+dust;img.data[i+2]=47+dust;img.data[i+3]=255;
  }
  c.putImageData(img,0,0);
  if(!road){ c.fillStyle="#b7bdc19e";c.fillRect(12,0,2,n*.56);c.fillRect(12,0,25,2); }
  const map=texture(c);map.wrapS=map.wrapT=T.RepeatWrapping;map.anisotropy=4;return map;
}
function* buildWorld(scene: T.Scene, kit:T.Group, software:boolean,assets?:UrbanAssets) {
  scene.environmentIntensity = 1.15;
  scene.add(nightSky());
  const garage = new T.Group(),
    road = new T.Group();
  scene.add(garage, road);
  const light = new T.DirectionalLight(0xffe6da, 1.85);
  light.position.set(4, 6, 3);
  const rim = new T.DirectionalLight(0x9cadff, 2.8);
  rim.position.set(-5, 3, -3);
  const ambient=new T.HemisphereLight(0xdce8ff,0x74665e,.3);scene.add(light,rim,ambient);
  const maps=assets?{normal:repeatTexture(assets.normal,1,1,true),rough:repeatTexture(assets.rough,1,1,true),condition:repeatTexture(assets.condition,1,1,true)}:undefined;
  const lot = pavement(paving(false,assets?.asphalt), true, software,maps),
    wet = pavement(paving(true,assets?.asphalt), false, software,maps);
  garage.add(lot.plane);
  road.add(wet.plane);
  yield;
  const lamp = new T.PointLight(0xffc48a, 105, 19, 2);
  const blue = new T.PointLight(0x78baff, 90, 17, 2);
  lamp.position.set(-4, 5, 1);
  blue.position.set(6, 4, -3);
  garage.add(lamp, blue);
  const roadLamps=[new T.PointLight(0xffc48d,240,30,2),new T.PointLight(0xdce9f9,270,30,2)];
  road.add(...roadLamps);
  function localRoadLights(distance:number){
    const stations=highwayStations(distance);
    for(let i=0;i<2;i++){
      const s=i===0?-1:1,fixture=roadLamps[i],{station,fade}=stations[i];
      const edge=s<0?-8.35:driveRightAt(station)+.35;
      fixture.position.set(edge-s*2.,8.42,distance-station);
      // The exact fixture may be absent over a service-station access.
      // Keep compiled light counts fixed; vary intensity instead.
      fixture.intensity=(s<0||Math.abs(cafeOffset(station))>27)?(i===0?295:320)*fade:0;
    }
  }
  localRoadLights(0);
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
  // Service wing sits beyond the existing parking barrier, not across the exit.
  // Shutters have real corrugation, a dark soffit, weather cap and bay labels.
  box(-20,2.4,-47.35,22.2,4.80,3.8,0x434c56);
  box(-20,4.76,-46.76,22.7,.32,5.35,0x515e6b);
  box(-20,4.62,-44.14,22.7,.19,.19,0x363e48);
  for(let i=0;i<3;i++){
    const x=-27+i*7;
    box(x,2.35,-45.37,5.64,3.51,.17,0x303940);
    for(let n=0;n<16;n++)box(x,.83+n*.20,-45.24,5.38,.054,.06,0x59616a);
    box(x,4.24,-45.19,3.6,.068,.12,0xffdb9c);
    const label=lettering("ПОСТ   0"+(i+1),"#283744","#dadbc8",2.45,.41);
    label.position.set(x,3.89,-45.15);garage.add(label);
  }
  const depot=lettering("КОЛЬЦЕВАЯ   /   АВТОПАРК","#263440","#dbd3bc",8.6,.90);
  depot.position.set(-20,5.23,-46.52);garage.add(depot);
  box(0, 0.58, 24, 64, 1.16, 0.45, 0x314265);
  finish(garage);
  yield;
  const powder=canvas(256,256),patch=powder.createImageData(256,256);
  let prng=71639;
  const lattice=Array.from({length:13*13},(_,i)=>{
    const n=Math.imul(i+177,1597334677);return (n^(n>>>15))>>>0;
  });
  function groundMottle(x:number,y:number,scale:number) {
    const a=x/256*scale,b=y/256*scale;
    const ax=Math.floor(a),by=Math.floor(b),u=a-ax,v=b-by;
    const t=u*u*(3-2*u),r=v*v*(3-2*v);
    const h=(i:number,j:number)=>lattice[(j%scale)*13+i%scale]/4294967295;
    return (h(ax,by)*(1-t)+h(ax+1,by)*t)*(1-r)+(h(ax,by+1)*(1-t)+h(ax+1,by+1)*t)*r;
  }
  for(let y=0;y<256;y++)for(let x=0;x<256;x++) {
    prng=(Math.imul(prng,1664525)+1013904223)>>>0;
    const shade=20*(groundMottle(x,y,5)-.5)+12*(groundMottle(x,y,11)-.5)+((prng>>>24)-127)*.035;
    const q=(y*256+x)*4;patch.data[q]=46+shade*.65;patch.data[q+1]=54+shade*.65;patch.data[q+2]=69+shade*.65;patch.data[q+3]=255;
  }
  powder.putImageData(patch,0,0);
  const powderMap=texture(powder);powderMap.wrapS=powderMap.wrapT=T.RepeatWrapping;
  powderMap.repeat.set(225/8,740/8);powderMap.anisotropy=4;
  const field=new T.Mesh(new T.PlaneGeometry(225,740),new T.MeshBasicMaterial({map:powderMap}));

  field.rotation.x=-Math.PI/2;field.position.y=-.075;road.add(field);
  const furniture=highwayFurniture(road,assets), cafe=coffeeStop(road,assets);yield;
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
  const fog = new T.FogExp2(0x1a2230, 0.00595);
  const haze = new T.FogExp2(0x202636, 0.0064);
  const snowfall = yield* winterStages(scene, garage, road, kit, software,assets);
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
      // Fixed soft winter skylight, not a sun pulsing as you pass lamps.
      // Practical sources follow the nearby fixture coordinates.
      light.intensity=driving?.26:1.15;
      light.color.set(driving?0xcbdcf4:0xffe6da);
      if(driving)light.position.set(27,29,-100);else light.position.set(4,7,3);
      rim.intensity=driving?.31:1.55;
      ambient.intensity=driving?.34:.60;
      scene.environmentIntensity=driving?.24:.75;
      if(driving)localRoadLights(distance);
      signs.position.z = ((distance%400)+400)%400;
      snowfall(dt, driving ? distance : 0, speed);
      garage.visible = !driving;
      road.visible = driving;
      scene.fog = driving ? fog : haze;
      if(driving){
        powderMap.offset.y=((distance%8)+8)%8/8;
        furniture(distance); cafe(distance);
        const k=Math.floor(distance/2640), a=905+k*2640,b=1650+k*2640;
        const station=Math.abs(distance-a)<Math.abs(distance-b)?a:b;
        mergeSign.position.set(driveRightAt(station)+3.3,0,distance-station);mergeSign.visible=Math.abs(distance-station)<310;
      }
    },
  };
}

/** Legacy synchronous factory for embedders; use prepareWorld during the menu. */
export function world(scene:T.Scene, kit:T.Group, software:boolean,assets?:UrbanAssets) {
  const g=buildWorld(scene,kit,software,assets);
  for(;;) { const next=g.next(); if(next.done) return next.value; }
}
export async function prepareWorld(scene:T.Scene,kit:T.Group,software:boolean):Promise<ReturnType<typeof world>> {
  const assets=await loadUrbanAssets();
  const g=buildWorld(scene,kit,software,assets);
  for(;;) {
    await new Promise<void>(resolve=>{
      if("requestIdleCallback" in window) window.requestIdleCallback(()=>resolve(),{timeout:80});
      else setTimeout(resolve,0);
    });
    const next=g.next();if(next.done) return next.value;
  }
}
