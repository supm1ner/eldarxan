// Fixed presets are deliberate choices. Only Auto moves resolution, with a
// fast downshift and a slower recovery so the picture doesn't breathe at 30 Hz.
export type Quality = 'auto'|'eco'|'clear';
export const qualityKey='eldarhanka:display:1';
export function readQuality(value:unknown):Quality {
  return value==='eco'||value==='clear'?value:'auto';
}
export class RenderBudget {
  mode:Quality; software:boolean; scale:number;
  private bad=0; private good=0;
  constructor(mode:Quality, software:boolean) {
    this.mode=mode;this.software=software;this.scale=this.start();
  }
  private start(){return this.software?.84:1;}
  select(mode:Quality){this.mode=mode;this.scale=this.start();this.bad=this.good=0;}
  // Exclude tab stalls/loads and non-interactive frames at the call site.
  sample(dt:number){
    if(this.mode!=='auto'||!(dt>0)||dt>1)return false;
    const t=Math.min(dt,.10);
    this.bad=dt>1/32?this.bad+t:Math.max(0,this.bad-t*1.35);
    this.good=dt<1/53?this.good+t:Math.max(0,this.good-t*3);
    const old=this.scale;
    if(this.bad>1.25){this.scale=Math.max(.60,this.scale-.12);this.bad=this.good=0;}
    if(this.good>4.5){this.scale=Math.min(1,this.scale+.07);this.bad=this.good=0;}
    return old!==this.scale;
  }
  pixelRatio(w:number,h:number,dpr:number,photo=false){
    const sw=this.software, mode=photo?'clear':this.mode;
    const ceiling=photo?(sw?1.50:2.00):mode==='clear'?(sw?1.2:1.75):mode==='eco'?1:1.5;
    const pixels=photo?(sw?1700000:3600000):mode==='eco'?(sw?520000:800000):mode==='clear'?(sw?1350000:2500000):(sw?810000:1750000);
    // Saver scales low-DPI screens as well. Limit area, not just width, so
    // rotating a high-DPI phone does not secretly quadruple the GPU budget.
    return Math.max(.05,Math.min(ceiling,Math.max(photo?ceiling:1,dpr),Math.sqrt(pixels/Math.max(1,w*h)))*
      (mode==='auto'?this.scale:mode==='eco'?.78:1));
  }
}
