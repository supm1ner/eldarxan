import "./speedfx.css";
import { newSpeedFXState, stepSpeedFX, sampleRay, blankRay, RAY_COUNT, speedFXSize, type SpeedFXInput } from "./speedfx-model";

const SAVE_KEY = "eldarhanka-speed-fx-v1";
type SpeedFXController = {
  isEnabled: boolean;
  setEnabled(enabled:boolean):void;
  update(input:SpeedFXInput):void;
  destroy():void;
};
const active = new WeakMap<Document,SpeedFXController>();

/** Mount after interactions() so the speed-effect checkbox can live in Road Tools. */
export function mountSpeedFX():SpeedFXController {
  const existing=active.get(document); if(existing)return existing;
  let enabled=true;
  try{ enabled=localStorage.getItem(SAVE_KEY)!=="off"; }catch{/* file storage may be blocked */}
  const media=window.matchMedia("(prefers-reduced-motion: reduce)");
  const canvas=document.createElement("canvas");
  canvas.id="speed-fx";canvas.hidden=true;canvas.setAttribute("aria-hidden","true");
  const view=document.getElementById("view");
  if(view?.parentElement)view.after(canvas);else document.body.prepend(canvas);
  const ctx=canvas.getContext("2d",{alpha:true,desynchronized:true});
  const state=newSpeedFXState(), ray=blankRay();
  let w=1,h=1, drawElapsed=0, vignette:CanvasGradient|undefined;
  let visible=false;

  // The road panel already hosts camera preferences. No additional popup or keybind.
  const setting=document.createElement("label");setting.className="sf-setting";
  const check=document.createElement("input");check.type="checkbox";check.id="speed-fx-toggle";
  const description=document.createElement("span"),label=document.createElement("strong"),hint=document.createElement("small");
  label.textContent="Эффект скорости";
  description.append(label,hint); setting.append(check,description);
  document.getElementById("road-panel")?.append(setting);
  function syncSetting(){
    check.checked=enabled&&!media.matches;check.disabled=media.matches||!ctx;
    hint.textContent=media.matches?"Отключено системной настройкой анимации":"Мягкие линии по краям экрана";
  }
  function conceal(){
    if(visible){canvas.hidden=true;visible=false;ctx?.clearRect(0,0,w,h)}
    drawElapsed=0;
  }
  function resize(){
    const size=speedFXSize(innerWidth,innerHeight);
    if(w===size.width&&h===size.height&&vignette)return;
    w=canvas.width=size.width;h=canvas.height=size.height;
    if(!ctx)return;
    // Elliptical vignette, computed on resize only. Road center is transparent.
    vignette=ctx.createRadialGradient(.5,.46,.28,.5,.46,.76);
    vignette.addColorStop(0,"rgba(1,7,16,0)");
    vignette.addColorStop(.36,"rgba(1,7,16,0)");
    vignette.addColorStop(.72,"rgba(1,7,16,.28)");
    vignette.addColorStop(1,"rgba(1,7,16,.65)");
  }
  function setEnabled(value:boolean){
    enabled=!!value;
    try{localStorage.setItem(SAVE_KEY, enabled?"on":"off")}catch{/* reversible preference works this session */}
    syncSetting(); if(!enabled){Object.assign(state,newSpeedFXState());conceal()}
  }
  const mediaChanged=()=>{syncSetting();if(media.matches){Object.assign(state,newSpeedFXState());conceal()}};
  const visibilityChanged=()=>{if(document.hidden){Object.assign(state,newSpeedFXState());conceal()}};
  check.onchange=()=>setEnabled(check.checked);
  media.addEventListener("change",mediaChanged);
  document.addEventListener("visibilitychange",visibilityChanged);
  window.addEventListener("resize",resize);resize();syncSetting();
  function render(){
    if(!ctx)return;
    ctx.clearRect(0,0,w,h);
    if(vignette){
      // Canvas gradients use the current transform when rasterized. Draw this
      // one in normalized coordinates so its clear center is the actual road.
      ctx.save();ctx.scale(w,h);ctx.globalAlpha=.33*state.intensity;
      ctx.fillStyle=vignette;ctx.fillRect(0,0,1,1);ctx.restore();
    }
    // Neutral icy white at speed. Slightly warm when sliding, cool when a real
    // boost is active. Luminance has a bounded envelope, no screen flashes.
    const warm=state.drift*.6, cool=state.boost*.65;
    const r=Math.round(195+52*warm-35*cool),g=Math.round(223-14*warm+22*cool),b=Math.round(244-55*warm+9*cool);
    ctx.strokeStyle="rgb("+r+","+g+","+b+")";ctx.lineCap="round";
    for(let i=0;i<RAY_COUNT;i++){
      sampleRay(i,state,ray);if(ray.alpha<.006)continue;
      const x0=ray.x0*w,y0=ray.y0*h,dx=ray.x1*w-x0,dy=ray.y1*h-y0;
      ctx.lineWidth=ray.width;
      // Faded three-part tail without constructing a gradient for every ray.
      ctx.globalAlpha=ray.alpha*.20;ctx.beginPath();ctx.moveTo(x0,y0);ctx.lineTo(x0+dx*.3,y0+dy*.3);ctx.stroke();
      ctx.globalAlpha=ray.alpha*.48;ctx.beginPath();ctx.moveTo(x0+dx*.3,y0+dy*.3);ctx.lineTo(x0+dx*.68,y0+dy*.68);ctx.stroke();
      ctx.globalAlpha=ray.alpha;ctx.beginPath();ctx.moveTo(x0+dx*.68,y0+dy*.68);ctx.lineTo(x0+dx,y0+dy);ctx.stroke();
    }
    ctx.globalAlpha=1;
  }
  const controller:SpeedFXController={
    get isEnabled(){return enabled&&!media.matches&&!!ctx},
    setEnabled,
    update(input){
      if(!ctx)return;
      stepSpeedFX(state,input,enabled&&!document.hidden,media.matches);
      if(state.intensity<.008){conceal();return}
      if(!visible){visible=true;canvas.hidden=false;drawElapsed=1}
      drawElapsed+=Number.isFinite(input.dt)?Math.max(0,Math.min(input.dt,.1)):0;
      if(drawElapsed<1/35)return; // bound work independently of the 3D renderer
      drawElapsed=0;render();
    },
    destroy(){
      media.removeEventListener("change",mediaChanged);
      document.removeEventListener("visibilitychange",visibilityChanged);
      window.removeEventListener("resize",resize);
      canvas.remove();setting.remove();active.delete(document);
    },
  };
  active.set(document,controller);return controller;
}
