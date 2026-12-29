import * as T from "three";
import {lightSnow} from "./light-snow.ts";
import {winterTree,ploughBank,ploughGrain,snowSpruce,snowCrust} from "./winter-tree.ts";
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
  const birches=[winterTree(0),winterTree(1),winterTree(2)],spruces=[snowSpruce(0),snowSpruce(1)],berms=[ploughBank(),ploughBank(1),ploughBank(2)],birchMaterial=new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide});
  const bermMaterial=new T.MeshBasicMaterial({vertexColors:true,map:ploughGrain(),side:T.DoubleSide});
  const crust=snowCrust(),crustMat=new T.MeshBasicMaterial({vertexColors:true,map:ploughGrain(),side:T.DoubleSide,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1});
  const cityCube=new T.BoxGeometry(1,1,1);
  const cityMats:Record<string,T.Material>={
    UrbanBrick:faces[3],UrbanPanel:faces[4],UrbanIndustrial:faces[5],
    UrbanRoof:new T.MeshBasicMaterial({color:0x454852}),
    UrbanRoofSnow:new T.MeshBasicMaterial({color:0x838b95}),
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
            add("UrbanRoofSnow",xx,h+.274,z+long*.44,w*.91,.035,long*.060);
            add("UrbanRoofSnow",xx-side*w*.45,h+.278,z,w*.075,.040,long*.77);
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
          add((i+blockId)%3?"Birch"+((i+blockId)%3):"Spruce"+(blockId%2),side*((side<0?15:34)+random()*2),-.20,z,k,k,k,random()*6);
        }
      }
      // Broken banks behind the outer kerb, never along the café entrance.
      for(let j=0;j<3;j++){
        add("Bank"+((j+blockId)%3),-15.8,0,8-j*31,1.05,.74+.16*random(),.70+random()*.24,.025);
        add("Bank"+((j+1+blockId)%3),-17.5,0,5-j*31,1.4,.15,.46,.12);
        for(let l=0;l<3;l++)add("Crust",-15.8-random()*1.7,.008,13-j*31-l*8,
          .70+random()*.8,.30,2.4+random()*1.8,random()*.28-.14);
      }
      if(assets){
        const box=urbanProp(assets.utility,-13.8,-17,.24,1.1,.08,.85);
        parent.add(box);
      }
    } else {
      add("Bank0", 0, 0, 24, 1, 1.3, 1, Math.PI / 2);
      for (const s of [-1, 1]) {
        for (let i = 0; i < 6; i++) {
          const scale = 0.54 + random() * 0.66;
          add(
            i%3?"Birch"+(i%3):"Spruce"+((i+1)%2),
            s * (34 + random() * 2),
            -0.46,
            20 - i * 12,
            scale,
            scale,
            scale,
            random() * 6,
          );
        }
        add("Bank1", s * 32, 0, -3, 0.97, 1.33, 1);
        for(let n=0;n<6;n++)add("Crust",s*(10.3+n*3.35),.005,-42.7+Math.sin(n*2.7)*.65,
          1.35+random()*.55,.26,1.55+random()*.95,.08*n);
        for(let n=0;n<7;n++)add("Crust",s*(30.0-Math.sin(n*2.3)*.51),.008,13-n*8,
          .61+random()*.6,.22,2.7+random()*1.6,.02*n);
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
      const isCrust=name==="Crust",isCity=name.startsWith("Urban"),isBirch=name.startsWith("Birch"),isSpruce=name.startsWith("Spruce"),isBank=name.startsWith("Bank");
      const source=kit.getObjectByName(name) as T.Mesh;
      const mat=isCrust?crustMat:isBank?bermMaterial:isBirch||isSpruce?birchMaterial:isCity?cityMats[name]:name.startsWith("Facade")
        ? faces[Number(name.at(-1))]
        : name.startsWith("Roof")
          ? trim
          : snow;
      const mesh = new T.InstancedMesh(isCrust?crust:isBank?berms[Number(name.at(-1))]:isBirch?birches[Number(name.at(-1))]:isSpruce?spruces[Number(name.at(-1))]:isCity?cityCube:source.geometry,mat,transforms.length);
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
  const atmosphere=lightSnow(scene,software,70117,true);
  return (dt: number, distance: number, speed: number) => {
    blocks.forEach((group,i)=>{
      group.position.z=(((distance + i*96) % 576 + 576) % 576)-240;
      // Buildings are already deep in the fog before this cutoff. Avoid
      // drawing extra rows of towers just to support the rear view on CPUs.
      group.visible=Math.abs(group.position.z-40)<(software?220:300);
    });
    atmosphere.shelter.y=cafeOffset(distance);
    atmosphere.update(dt,distance,speed);
  };
}
