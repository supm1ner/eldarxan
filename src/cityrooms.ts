// Bake small, occupied room interiors into the existing shared atlas. These
// are invented rooms, not photographs or an asset that requires a network.
export function roomPlate(ctx:CanvasRenderingContext2D,index:number){
 const s=256,on=index>=8,v=index%4;
 const paint=(color:string,x:number,y:number,w:number,h:number)=>{ctx.fillStyle=color;ctx.fillRect(x,y,w,h)};
 const poly=(color:string,points:number[][])=>{ctx.fillStyle=color;ctx.beginPath();points.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));ctx.closePath();ctx.fill()};
 const wall=on?["#c8ad8b","#bfbdab","#728a95","#c0a08a"][v]:["#394651","#3d4851","#233e53","#3a4147"][v];
 paint(wall,0,0,s,s);
 const glow=ctx.createRadialGradient(68+v*37,42+v*18,3,68+v*37,42+v*18,190);
 glow.addColorStop(0,on?["#f4d5ad","#eee6c9","#b6cbd3","#f3dfb9"][v]:v===2?"#698194":"#4f5c64");
 glow.addColorStop(1,on?"#40393175":"#11192683");ctx.fillStyle=glow;ctx.fillRect(0,0,s,s);
 const shade=on?"#746457":"#202b38",dark=on?"#4d4944":"#1c2633",matte=on?"#827c64":"#2c3640";
 // Tiny skirting and floor perspective grounded in one room, at one scale.
 poly(shade,[[0,202],[256,197],[256,256],[0,256]]);paint(dark,0,200,s,3);
 if(!on){
   // Glass shows a little reflected winter street and sky, broken by the
   // same furnishings; it is not an unnaturally even black plastic square.
   const reflect=ctx.createLinearGradient(0,0,0,176);
   reflect.addColorStop(0,v===2?"#7e94a446":"#71808a40");reflect.addColorStop(.54,"#68778919");reflect.addColorStop(1,"#1c263200");
   ctx.fillStyle=reflect;ctx.fillRect(0,0,s,176);
 }
 if(v===0){// Sideboard, framed print, floor lamp and sheer hanging at left.
   paint(dark,75,65,58,42);paint(on?"#d3c5a6":"#41535c",78,68,52,36);
   poly(on?"#83948c":"#32454c",[[79,101],[94,86],[105,93],[119,79],[129,101]]);
   paint(matte,32,158,113,36);paint(dark,29,155,119,5);paint(dark,38,191,4,14);paint(dark,135,191,4,14);
   paint(dark,192,104,4,92);paint(dark,179,196,29,4);
   poly(on?"#f1d8a8":"#465662",[[182,80],[205,80],[218,109],[170,109]]);
 }else if(v===1){// Kitchen shelves, undercabinet light and darker working top.
   for(let j=0;j<4;j++){paint(matte,32+j*44,34,41,46);paint(dark,67+j*44,67,2,7)}
   paint(on?"#ede8c5":"#58646e",29,79,177,4);paint(dark,21,145,205,5);
   for(let j=0;j<5;j++)paint(j%2?matte:shade,24+j*39,151,36,47);
   paint(dark,147,123,3,22);paint(dark,147,121,15,3);paint(dark,160,121,3,6);
 }else if(v===2){// Office with pendant, desk, screen, shelving.
   paint(dark,54,0,2,31);paint(dark,143,0,2,31);paint(matte,37,29,127,7);paint(on?"#f3ecd1":"#5d6772",39,35,123,2);
   paint(dark,29,146,153,6);paint(dark,36,152,5,50);paint(dark,169,152,5,50);
   paint(dark,96,109,42,28);paint(on?"#7f9899":"#35454d",99,111,36,22);paint(dark,113,134,5,10);paint(dark,106,144,20,2);
   for(let j=0;j<3;j++){paint(dark,194,71+j*39,52,3);for(let n=0;n<6;n++)paint(n%3?matte:shade,197+n*7,53+j*39+n%4,5,18-n%4)}
 }else{// Table beneath hanging lamp, a plant and a single half-drawn curtain.
   paint(dark,98,0,2,59);poly(on?"#eed6a6":"#45545b",[[87,58],[112,58],[129,77],[73,77]]);
   paint(dark,50,154,103,7);paint(dark,57,161,5,37);paint(dark,140,161,5,37);
   poly(matte,[[189,178],[220,178],[215,200],[194,200]]);paint(dark,202,133,2,46);
   for(let j=0;j<7;j++){const h=134+j*5,k=j%2===0?-1:1;poly(on?"#5c6857":"#24363a",[[204,h+9],[204+k*(12+j),h-7],[204+k*14,h+4]])}
 }
 // No luminous white outlines. Frames sit in the foreground on the mesh;
 // these sheers and blinds sit behind them and move with the rear wall.
 if(v===0||v===3){for(let j=0;j<(v===0?8:13);j++)paint(j%2?"#dbd3bc51":"#a8a5984a",j*6,0,6,190+(j%3)*3);}
 if(v===1){for(let j=0;j<6;j++)paint(on?"#a59f8559":"#53626c46",0,3+j*9,s,3);}
 const vignette=ctx.createRadialGradient(121,118,58,121,118,191);
 vignette.addColorStop(0,"#0000");vignette.addColorStop(1,on?"#2d242b57":"#07121b72");ctx.fillStyle=vignette;ctx.fillRect(0,0,s,s);
}
