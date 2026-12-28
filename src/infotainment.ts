import * as T from "three";
import "./infotainment.css";

// The service currently sends X-Frame-Options: DENY. Keep the integration as a
// local dashboard launcher, not a proxy, fake player, or unsolicited request.
export const MINIFUSE_URL = "https://minifuse.xn--80aej5bgaj.xyz/";

export type DashboardAnchor = { x: number; y: number };
const planePoint=new T.Vector3(), viewPoint=new T.Vector3(), ndc=new T.Vector3();
/** Projects a small screen control into the cockpit, rather than a HUD on the road. */
export function dashboardAnchor(camera:T.PerspectiveCamera, car:T.Object3D, screen:T.Vector3, width:number,height:number):DashboardAnchor|null {
  camera.updateMatrixWorld();
  car.updateWorldMatrix(true,false);
  planePoint.copy(screen).applyMatrix4(car.matrixWorld);
  viewPoint.copy(planePoint).applyMatrix4(camera.matrixWorldInverse);
  if(viewPoint.z >= -.13) return null; // behind the head/close near-plane
  ndc.copy(planePoint).project(camera);
  if(Math.abs(ndc.x)>1.04 || Math.abs(ndc.y)>.98 || ndc.z>1 || ndc.z< -1) return null;
  // A safe zone above the race controls in narrow portrait/landscape windows.
  const compact=width<=760, half=compact?48:61;
  return {
    x:T.MathUtils.clamp((ndc.x*.5+.5)*width,half+7,width-half-7),
    y:T.MathUtils.clamp((.5-ndc.y*.5)*height,Math.min(72,height*.16),height*(compact?.70:.755))
  };
}
export type InfotainmentActions = {
  pauseRide():boolean;
  resumeRide():void;
  dirty():void;
};
const icon='<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M6 20v-8m5 12V8m5 20V4m5 20V8m5 12v-8"/></svg>';
const arrow='<svg class="mf-arrow" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 18 18 6M9 6h9v9"/></svg>';

export function mountInfotainment(actions:InfotainmentActions) {
  const button=document.createElement("button");
  button.id="minifuse-dashboard";
  button.type="button";
  button.hidden=true;
  button.setAttribute("aria-label","Открыть Minifuse на приборной панели");
  button.setAttribute("aria-haspopup","dialog");
  button.setAttribute("aria-controls","minifuse-panel");
  button.title="Minifuse (U)";
  button.innerHTML=icon+'<b>minifuse</b>'+arrow;
  document.body.append(button);

  const dialog=document.createElement("dialog");
  dialog.id="minifuse-panel";
  dialog.setAttribute("aria-labelledby","minifuse-title");
  dialog.setAttribute("aria-describedby","minifuse-note");
  dialog.innerHTML=`
    <div class="mf-top">
      <div class="mf-name"><i>${icon}</i><div><span>МУЗЫКА В МАШИНЕ</span><strong id="minifuse-title">minifuse</strong></div></div>
      <button type="button" class="mf-close" aria-label="Закрыть Minifuse" title="Закрыть (Esc)">×</button>
    </div>
    <p id="minifuse-note">Minifuse открывается в отдельной вкладке: сервис не разрешает показывать себя внутри игры.</p>
    <a href="${MINIFUSE_URL}" target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer" class="mf-open">Открыть Minifuse ${arrow}</a>
    <small class="mf-foot"><span aria-hidden="true"></span> Игра на паузе · Esc — вернуться</small>`;
  document.body.append(dialog);
  const closeButton=dialog.querySelector<HTMLButtonElement>(".mf-close")!;
  const point=new T.Vector3();
  let active=false, canOpen=false, last:DashboardAnchor|null=null;
  let wasAnchor:DashboardAnchor|null=null;
  let lastWidth=0,lastHeight=0;
  function placeDialog(){
    const w=window.innerWidth,h=window.innerHeight;
    const panelWidth=Math.min(336,w-26);
    const approxHeight=Math.min(238,h-24);
    const x=last?.x??w*.78,y=last?.y??h*.62;
    // Align the paused sheet to the selected infotainment location; clamp on
    // short/narrow screens to keep the close button and link reachable.
    dialog.style.setProperty("--mf-left",Math.round(T.MathUtils.clamp(x-panelWidth*.38,13,w-panelWidth-13))+"px");
    dialog.style.setProperty("--mf-top",Math.round(T.MathUtils.clamp(y-approxHeight*.55,12,h-approxHeight-12))+"px");
  }
  function open(){
    if(active||!canOpen||!actions.pauseRide())return;
    active=true;
    document.body.dataset.infotainment="open";
    placeDialog();
    button.hidden=true;
    try {dialog.showModal();}
    catch {active=false;delete document.body.dataset.infotainment;actions.resumeRide();return;}
    closeButton.focus({preventScroll:true});actions.dirty();
  }
  function close(){
    if(!active)return;
    active=false;
    delete document.body.dataset.infotainment;
    if(dialog.open)dialog.close();
    actions.resumeRide();
    // Resume changes the mode synchronously. A quick second U should work
    // even before the next animation frame on a slow renderer; pauseRide
    // revalidates the live mode, so a stale anchor cannot pause another scene.
    canOpen=true;
    actions.dirty();
  }
  button.onclick=open;
  closeButton.onclick=close;
  dialog.addEventListener("cancel",e=>{e.preventDefault();close();});
  dialog.addEventListener("close",()=>{if(active&&!dialog.open)close();});
  window.addEventListener("resize",()=>{if(active)placeDialog();});
  return {
    get isOpen(){return active;},
    open, close,
    // Return true to prevent the game key handler, not normal modal link/Tab
    // interactions. Escape is the only intercepted key in the open dialog.
    handleKey(e:KeyboardEvent){
      if(active){if(e.code==="Escape"){e.preventDefault();close();}return true;}
      const activate = e.code==="KeyU" || (e.target===button && (e.code==="Enter"||e.code==="Space"));
      if(activate&&!e.repeat&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&canOpen){
        e.preventDefault();open();return true;
      }
      return false;
    },
    frame(camera:T.PerspectiveCamera, car:T.Object3D, selected:string, seated:boolean){
      canOpen=seated&&!active;
      if(active){button.hidden=true;return;}
      if(!seated){button.hidden=true;last=null;return;}
      // The BMW's native center display is retained. Other cars use the
      // corresponding original/fallback center-console position.
      const extraHeight=selected==="van"?.23:selected==="wagon"?.045:0;
      point.set(selected==="bmw"?.025:0, (selected==="bmw"?.96:.91)+extraHeight, selected==="bmw"?.77:.65);
      const w=window.innerWidth,h=window.innerHeight;
      last=dashboardAnchor(camera,car,point,w,h);
      button.hidden=!last;
      if(!last)return;
      if(!wasAnchor||Math.abs(last.x-wasAnchor.x)>.6||Math.abs(last.y-wasAnchor.y)>.6||w!==lastWidth||h!==lastHeight){
        button.style.left=Math.round(last.x)+"px";
        button.style.top=Math.round(last.y)+"px";
        wasAnchor={...last};lastWidth=w;lastHeight=h;
      }
    },
  };
}
