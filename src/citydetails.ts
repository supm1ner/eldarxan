// Original, locally generated night-time street art. A single cutout atlas and
// one mesh per streamed block, not one material/mesh per shop, pane or tree.
import * as T from "three";
const tile=512,rows=4,cols=4;
const stores=[
 ["ХЛЕБНАЯ","ПЕКАРНЯ","ПЕЧЬ • 06:30","#c18d65","#392d28"],
 ["АТЕЛЬЕ","РЕМОНТ ОДЕЖДЫ","ШВЕЙНАЯ МАСТЕРСКАЯ","#9caeaa","#263738"],
 ["АПТЕКА","ФАРМАЦИЯ","24 ЧАСА","#94ac9c","#223a32"],
 ["ПРОДУКТЫ","ГАСТРОНОМ","ОВОЩИ И ФРУКТЫ","#be9778","#4a302e"],
 ["КНИГИ","БУКИНИСТ","ОТКРЫТО ДО 21:00","#c6ae88","#343943"],
 ["ЦВЕТЫ","МАСТЕРСКАЯ","ЦВЕТОЧНАЯ ЛАВКА","#bd9799","#3a3339"],
 ["СЕРВИС","АВТОДЕЛО","ПРИЁМ ЗАКАЗОВ","#9badbb","#354351"],
 ["ПОЧТА","ОТДЕЛЕНИЕ","ВХОД","#9db0bf","#263e50"],
];
const routeNames=["МКАД","Третье кольцо","Садовое кольцо","Бульварное кольцо"];
export function streetAtlas(){
 const c=document.createElement("canvas");c.width=tile*cols;c.height=256*rows;const k=c.getContext("2d")!;
 const put=(color:string,x:number,y:number,w:number,h:number)=>{k.fillStyle=color;k.fillRect(x,y,w,h)};
 const type=(t:string,s:number,color:string,x:number,y:number,max?:number)=>{k.fillStyle=color;k.font="600 "+s+"px sans-serif";k.fillText(t,x,y,max)};
 for(let i=0;i<cols*rows;i++){
  k.save();k.translate((i%cols)*tile,Math.floor(i/cols)*256);
  if(i<8){
   const [label,sub,hours,accent,dark]=stores[i];
   put("#302e30",0,0,512,256);put(dark,0,5,512,65);put("#181d23",0,70,512,9);
   put(accent,12,16,5,40);type(label,37,"#ebe1ce",29,50,304);type(sub,14,accent,327,43,173);
   for(let j=0;j<5;j++){
    const x=7+j*101,door=j===2;
    const g=k.createLinearGradient(x,80,x+82,245);g.addColorStop(0,door?"#414848":accent);g.addColorStop(.21,door?"#2f393b":"#c3a583");g.addColorStop(.36,door?"#363f43":"#826951");g.addColorStop(1,"#303738");
    k.fillStyle=g;k.fillRect(x,80,95,160);
    put("#232b2e",x+5,84,86,5);if(!door){
     put("#eccea0",x+13,89,61,3);
     for(let r=0;r<3;r++) {
      const yy=144+r*26;
      for(let f=0;f<7;f++){
       const n=(f*13+j*31+i*19+r*17)%19;
       put(["#b1aa8d","#805545","#697d69","#ad8656","#665965"][(n+r)%5],x+6+f*12,yy-5-n*.51,7+n%4,7+n*.51);
      }
      put("#40362d",x,yy+1,95,4);
     }
     put("#1f2931",x+46,80,4,162);
    }else{
     put("#18242c",x+8,83,4,154);put("#18242c",x+84,83,4,154);
     put("#ddd6bd",x+14,171,3,14);put("#c7c7b7",x+26,108,46,16);
     type(hours,6,"#303c43",x+28,118,42);
    }
    put("#c3cfd128",x,99,95,3);put("#9ca99e",x-2,240,100,3);
   }
   put("#4e5151",0,246,512,10);put("#9e9a9066",0,249,512,2);
  }else if(i<12){
   const route=i-8;put("#283139",0,0,512,256);put(route===0?"#235448":"#29455d",4,4,504,248);
   k.strokeStyle="#c6cec3";k.lineWidth=4;k.strokeRect(12,13,488,230);
   type("МОСКВА    /    КОЛЬЦЕВАЯ",20,"#c0d0cc",31,54);
   type(routeNames[route].toUpperCase(),52,"#e3e7d8",29,132,450);
   put("#b9c9bf",29,153,455,2);
   for(const x of [115,257,398]){k.strokeStyle="#e1e4d8";k.lineWidth=8;k.lineJoin="round";k.beginPath();k.moveTo(x,171);k.lineTo(x,218);k.moveTo(x-15,203);k.lineTo(x,218);k.lineTo(x+15,203);k.stroke()}
  }else if(i<15){
   // Dormant broadleaf silhouettes, not green summer crowns or alpha-sorted billboards.
   let seed=381+i*298;const rng=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296};
   function branch(x:number,y:number,len:number,angle:number,width:number,level:number){
    const nx=x+Math.sin(angle)*len,ny=y-Math.cos(angle)*len;
    k.lineCap="round";k.strokeStyle=level>3?"#423f42":"#514b4c";k.lineWidth=width;
    k.beginPath();k.moveTo(x,y);k.lineTo(nx,ny);k.stroke();
    if(level>1){k.strokeStyle=level>3?"#6a6d70":"#54555a";k.lineWidth=Math.max(.85,width*.23);k.beginPath();k.moveTo(x-width*.28,y);k.lineTo(nx-width*.21,ny);k.stroke()}
    if(!level||ny<7)return;
    branch(nx,ny,len*(.67+rng()*.16),angle*.79+(rng()-.5)*.24,width*.67,level-1);
    branch(nx,ny,len*(.57+rng()*.22),angle-(.28+rng()*.56),width*.64,level-1);
    if(level>1)branch(nx,ny,len*(.6+rng()*.19),angle+(.28+rng()*.64),width*.63,level-1);
   }
   branch(250,254,72+(i-13)*7,0,12,7);
  }else{
   put("#455b6a",110,4,292,244);put("#adc2cc",119,12,274,232);put("#2f4d65",132,24,248,203);
   put("#c4cbd0",179,68,155,94);put("#26333b",190,82,133,44);put("#b9c3c5",185,158,13,20);put("#b9c3c5",315,158,13,20);
   type("ОСТАНОВКА",17,"#d4d7d0",200,207,118);
  }
  k.restore();
 }
 const t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;t.anisotropy=4;
 return new T.MeshBasicMaterial({map:t,alphaTest:.38,side:T.DoubleSide});
}
export class StreetDetails{
 private xyz:number[]=[];private uv:number[]=[];
 panel(x:number,y:number,z:number,w:number,h:number,a:number,slot:number){
  const c=Math.cos(a)*w*.5,s=-Math.sin(a)*w*.5, left=[x-c,y-h/2,z-s],right=[x+c,y-h/2,z+s];
  const lt=[left[0],y+h/2,left[2]],rt=[right[0],y+h/2,right[2]];
  this.xyz.push(...left,...right,...rt,...left,...rt,...lt);
  const u=(slot%4)/4,v=1-(Math.floor(slot/4)+1)/4,l=u+.0008,r=u+.25-.0008,b=v+.0015,t=v+.25-.0015;
  this.uv.push(l,b,r,b,r,t,l,b,r,t,l,t);
 }
 tree(x:number,z:number,height:number,angle:number,slot:number){
  // Sparse winter branches are not broad billboards: only ~44% of the art is inked.
  for(const a of [angle,angle+Math.PI*.5])this.panel(x,height/2,z,height*1.58,height,a,12+slot%3);
 }
 bake(mat:T.Material){
  if(!this.xyz.length)return;
  const g=new T.BufferGeometry();g.setAttribute("position",new T.Float32BufferAttribute(this.xyz,3));g.setAttribute("uv",new T.Float32BufferAttribute(this.uv,2));g.computeBoundingSphere();return new T.Mesh(g,mat);
 }
}
