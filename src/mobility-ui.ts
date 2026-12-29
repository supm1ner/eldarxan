import "./mobility-ui.css";
import {MOBILITY_IDS,MOBILITY_SPECS,MANUAL_TUNE,type MobilityId,type MobilityPose,type MobilityEvent} from "./mobility";
type Options={
  getMode(): "highway"|"city";
  canSelect():boolean;
  onSelect(id:MobilityId):boolean;
  onDismount():boolean;
  onOpenChange?(open:boolean):void;
  onInput?(code:string,down:boolean):void;
};
const mounted=new WeakMap<Document,ReturnType<typeof createUI>>();
const h=<K extends keyof HTMLElementTagNameMap>(tag:K,cls="",txt=""):HTMLElementTagNameMap[K]=>{
  const e=document.createElement(tag);e.className=cls;e.textContent=txt;return e;
};
function rideIcon(id:MobilityId){
  const svg=document.createElementNS("http://www.w3.org/2000/svg","svg");svg.setAttribute("viewBox","0 0 64 44");svg.setAttribute("aria-hidden","true");svg.setAttribute("class","mb-icon");
  const path=document.createElementNS(svg.namespaceURI,"path");
  path.setAttribute("d",id==="gyro"?"M12 21H52V28H12ZM22 21V17H42V21M7 19H15V32H7ZM49 19H57V32H49Z":id==="scooter"?"M7 32H40L49 7H58M9 28H41L49 9M12 32a5 5 0 1 0 0 .01M49 32a5 5 0 1 0 0 .01":"M21 11V23H37L43 31H53M21 15H34M21 23L17 28M25 31a10 10 0 1 0 0 .01M49 35a4 4 0 1 0 0 .01M12 15L4 24H13");
  svg.append(path);return svg;
}
function createUI(options:Options){
  let active:MobilityId|null=null,focusBefore:HTMLElement|null=null;
  let toastTimer=0;
  const trigger=h("button","mb-open","Транспорт　G");trigger.type="button";trigger.id="mobility-open";trigger.hidden=true;
  trigger.setAttribute("aria-label","Выбрать городской транспорт (G)");
  const dialog=h("dialog","mb-dialog");dialog.id="mobility-dialog";dialog.setAttribute("aria-labelledby","mb-title");
  const body=h("div","mb-shell"),head=h("div","mb-head"),titleWrap=h("div"),title=h("h2","","Городской транспорт");title.id="mb-title";
  titleWrap.append(h("span","mb-kicker","ELDARHANKA　/　 ГОРОД"),title,h("p","","Выбери отдельный транспорт для свободной езды."));
  const closeButton=h("button","mb-close","×");closeButton.type="button";closeButton.setAttribute("aria-label","Закрыть выбор транспорта");head.append(titleWrap,closeButton);
  const list=h("div","mb-list"),message=h("p","mb-choice-message");message.setAttribute("role","status");
  for(const id of MOBILITY_IDS){
    const spec=MOBILITY_SPECS[id],btn=h("button","mb-choice");btn.type="button";btn.dataset.mobilityChoice=id;
    const info=h("span","mb-choice-info"),stats=h("span","mb-choice-stats");
    info.append(h("strong","",spec.name),h("small","",spec.description));
    stats.append(h("b","",Math.round(spec.boost*3.6)+" км/ч"),h("small","",id==="chair"?"игровой турбо":"игровая скорость"));
    btn.append(rideIcon(id),info,stats);
    btn.onclick=()=>{
      if(!options.canSelect()||options.getMode()!=="city"||!options.onSelect(id)){message.textContent="Здесь нельзя сесть. Найди свободное место рядом с городской дорогой.";return}
      setActive(id);dialog.close();
    }; list.append(btn);
  }
  body.append(head,list,h("p","mb-note","На ходу удерживай J или кнопку трюка, чтобы поднять перед. Коротко отпускай для баланса; отпусти полностью для зачёта. У гироскутера это баланс на общей оси. Пробел — отдельный прыжок."),message);dialog.append(body);
  const hud=h("div","mb-hud");hud.id="mobility-hud";hud.hidden=true;
  const score=h("div","mb-score"),scoreTitle=h("span","mb-kicker","ТРЮКИ"),stuntPoints=h("strong","","0"),combo=h("b","","×1"),toast=h("span","mb-toast");toast.hidden=true;
  const rideName=h("span","mb-ride-name"),rideMode=h("span","mb-ride-mode","ГОРОД");
  score.append(rideName,rideMode,h("div","mb-score-row"));score.lastElementChild!.append(scoreTitle,stuntPoints,combo);score.append(toast);
  const speed=h("div","mb-speed"),speedRow=h("div"),speedValue=h("strong","","000"),speedUnit=h("span","","КМ/Ч"),gauge=h("div","mb-gauge"),gaugeFill=h("i");
  speedRow.append(speedValue,speedUnit);speed.append(speedRow);
  const charge=h("div","mb-charge"),chargeCaption=h("span","","ТУРБО"),chargeLabel=h("b","","100%");
  charge.append(chargeCaption,chargeLabel);gauge.append(gaugeFill);charge.append(gauge);speed.append(charge);
  const balance=h("div","mb-balance"),balanceLabel=h("span","","БАЛАНС"),balanceTrack=h("span","mb-balance-track"),balanceDot=h("i");
  balanceTrack.append(balanceDot);balance.append(balanceLabel,balanceTrack);speed.append(balance);
  const manual=h("div","mb-manual"),manualLabel=h("span","mb-manual-label"),manualReadout=h("span","mb-manual-readout"),
    manualMeter=h("div","mb-manual-meter"),zone=h("span","mb-manual-zone"),needle=h("i","mb-manual-needle");
  manualMeter.append(zone,needle);manual.append(manualLabel,manualReadout,manualMeter);score.append(manual);manual.hidden=true;
  const info=h("div","mb-keys","W/S · Газ/тормоз　 A/D · Поворот　 Пробел · Прыжок　 A/D в воздухе · Вращение");
  const dismount=h("button","mb-dismount","Встать　E");dismount.type="button";dismount.setAttribute("aria-label","Сойти с транспорта (E)");
  const touch=h("div","mb-touch");const touchButtons=new Map<HTMLButtonElement,{code:string;pointer:number|null}>();
  function control(code:string,txt:string){
    const b=h("button","",txt);b.type="button";b.dataset.mobKey=code;
    touchButtons.set(b,{code,pointer:null});touch.append(b);
    b.onpointerdown=e=>{
      const state=touchButtons.get(b)!;
      if(!active||state.pointer!==null)return;e.preventDefault();
      state.pointer=e.pointerId;b.setPointerCapture(e.pointerId);b.setAttribute("aria-pressed","true");options.onInput?.(state.code,true);
    };
    const release=()=>{
      const state=touchButtons.get(b)!;
      if(state.pointer===null)return;state.pointer=null;b.setAttribute("aria-pressed","false");options.onInput?.(state.code,false);
    };
    b.onpointerup=release;b.onpointercancel=release;b.onlostpointercapture=release;
    b.setAttribute("aria-pressed","false");return b;
  }
  control("KeyA","←");control("KeyD","→");control("Space","Прыжок");
  const manualButton=control("KeyJ","Вилли");const turbo=control("ShiftLeft","Турбо");control("KeyS","Тормоз");control("KeyW","Газ");
  hud.append(score,speed,info,dismount,touch);document.body.append(trigger,dialog,hud);
  function releaseButtons(){
    for(const [b,p] of touchButtons)if(p.pointer!==null){p.pointer=null;b.setAttribute("aria-pressed","false");options.onInput?.(p.code,false)}
  }
  function sync(){
    trigger.hidden=active!==null||options.getMode()!=="city"||!options.canSelect();
    if(options.getMode()!=="city"&&dialog.open)dialog.close();
    hud.hidden=!active||options.getMode()!=="city";
  }
  function showMessage(txt:string,ok=true){
    toast.textContent=txt;toast.dataset.ok=String(ok);toast.hidden=false;
    clearTimeout(toastTimer);toastTimer=window.setTimeout(()=>toast.hidden=true,2000);
  }
  function setActive(id:MobilityId|null){
    releaseButtons();active=id;
    clearTimeout(toastTimer);toast.hidden=true;
    hud.dataset.ride=id??"";
    rideName.textContent=id?MOBILITY_SPECS[id].name:"";
    rideMode.textContent=id==="chair"?"ТУРБО · ИГРА":"СВОБОДНАЯ ЕЗДА";
    charge.hidden=turbo.hidden=id!=="chair";manual.hidden=true;
    manualButton.textContent=id==="gyro"?"Баланс":"Вилли";
    manualButton.setAttribute("aria-label","Удерживать: "+(id?MANUAL_TUNE[id].name:"трюк"));
    if(id){const spec=MANUAL_TUNE[id];zone.style.left=100*spec.low/spec.tip+"%";zone.style.width=100*(spec.high-spec.low)/spec.tip+"%";}
    info.textContent="W/S · Газ/тормоз　 A/D · Руль　 J · "+(id==="gyro"?"Баланс":"Вилли")+" (удерживать)　 Пробел · Прыжок"+(id==="chair"?"　 Shift · Турбо":"");
    speedValue.textContent="000";stuntPoints.textContent="0";combo.textContent="×1";
    sync();
  }
  function open(){
    if(dialog.open)return true;
    if(active||!options.canSelect()||options.getMode()!=="city"||document.querySelector("dialog[open]"))return false;
    focusBefore=document.activeElement instanceof HTMLElement?document.activeElement:null;
    message.textContent="";dialog.showModal();closeButton.focus({preventScroll:true});options.onOpenChange?.(true);return true;
  }
  function close(){if(dialog.open)dialog.close()}
  function exit(){
    if(!active)return;
    if(options.onDismount()){setActive(null);return}
    showMessage("Остановись в безопасном месте",false);
  }
  trigger.onclick=open;closeButton.onclick=close;dismount.onclick=exit;
  dialog.addEventListener("cancel",e=>{e.preventDefault();close()});
  dialog.addEventListener("close",()=>{options.onOpenChange?.(false);focusBefore?.focus({preventScroll:true});focusBefore=null});
  dialog.addEventListener("click",e=>{if(e.target===dialog)close()});
  dialog.addEventListener("keydown",e=>e.stopPropagation());dialog.addEventListener("keyup",e=>e.stopPropagation());
  const key=(e:KeyboardEvent)=>{
    if(e.repeat||e.ctrlKey||e.altKey||e.metaKey)return;
    if(dialog.open&&(e.code==="Escape"||e.code==="KeyG")){e.preventDefault();e.stopImmediatePropagation();close();return}
    if(e.target instanceof HTMLElement&&e.target.closest("input,textarea,select,[contenteditable=true],dialog"))return;
    if(e.code==="KeyG"&&open()){e.preventDefault();e.stopImmediatePropagation()}
    if(e.code==="KeyE"&&active&&!hud.hidden){e.preventDefault();e.stopImmediatePropagation();exit()}
  };
  const visibility=()=>{if(document.hidden)releaseButtons()};
  window.addEventListener("keydown",key,true);document.addEventListener("visibilitychange",visibility);window.addEventListener("blur",releaseButtons);
  sync();
  return {
    get isOpen(){return dialog.open},get active(){return active},
    sync,open,close,setActive,
    update(pose:MobilityPose|null,events:readonly MobilityEvent[]=[]){
      sync();if(!active||!pose)return;
      const kph=String(Math.round(Math.abs(pose.speed)*3.6)).padStart(3,"0");
      if(speedValue.textContent!==kph)speedValue.textContent=kph;
      stuntPoints.textContent=pose.trickPoints.toLocaleString("ru-RU");combo.textContent="×"+pose.combo;
      chargeLabel.textContent=Math.round(pose.charge*100)+"%";gaugeFill.style.width=(pose.charge*100).toFixed(1)+"%";
      hud.classList.toggle("mb-boost",pose.boosting);
      balanceDot.style.left=(50+Math.max(-1,Math.min(1,pose.lean/MOBILITY_SPECS[pose.id].lean))*43).toFixed(1)+"%";
      manual.hidden=pose.manualPhase==="off";manual.dataset.phase=pose.manualPhase;
      if(!manual.hidden){
        manualLabel.textContent=pose.manualPhase==="recover"?"Стабилизация":pose.manualPhase==="high"?"Приотпусти":MANUAL_TUNE[pose.id].name;
        manualReadout.textContent=pose.manualSeconds.toFixed(1)+" с · "+Math.floor(pose.manualMeters)+" м";
        needle.style.left=Math.min(99,100*pose.manualAngle/MANUAL_TUNE[pose.id].tip).toFixed(1)+"%";
      }
      for(const e of events)showMessage(e.type==="stunt"?e.label+"　+"+e.points+"　×"+e.combo:e.label,e.type==="stunt");
    },
    destroy(){
      releaseButtons();clearTimeout(toastTimer);window.removeEventListener("keydown",key,true);
      document.removeEventListener("visibilitychange",visibility);window.removeEventListener("blur",releaseButtons);
      if(dialog.open)close();trigger.remove();dialog.remove();hud.remove();mounted.delete(document);
    }
  };
}
export function mountMobilityUI(options:Options){
  const existing=mounted.get(document);if(existing)return existing;
  const ui=createUI(options);mounted.set(document,ui);return ui;
}
