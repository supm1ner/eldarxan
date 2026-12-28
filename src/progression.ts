import "./progression.css";
import {SAVE_KEY, UPGRADES, FACTOR, DAILY_LAB_LIMIT, readProgress, carKey, freshRun, maneuver, purchase, level, price, tuning, prepareDay, chart, answer, type Receipt, type Part, type Action, type Chart} from "./economy";
const parts: Record<Part,{name:string;detail:string;spec:string}> = {
  engine:{name:"Двигатель",detail:"Больше тяги при разгоне",spec:"ТЯГА"},
  handling:{name:"Шасси",detail:"Лучше сцепление в повороте",spec:"СЦЕПЛЕНИЕ"},
  brakes:{name:"Тормоза",detail:"Сильнее замедление",spec:"ТОРМОЗНОЕ УСИЛИЕ"}
};
const format = (n:number) => n.toLocaleString("ru-RU");
const today = () => new Date().toISOString().slice(0,10);
const tabName = {garage:"Мастерская",lab:"P2P-тренажёр"};
const html = <K extends keyof HTMLElementTagNameMap>(tag:K, cls = "", txt=""):HTMLElementTagNameMap[K] => {
  const el=document.createElement(tag); el.className=cls; el.textContent=txt; return el;
};
function spark(lesson:Chart, revealed:boolean) {
  const ns="http://www.w3.org/2000/svg", svg=document.createElementNS(ns,"svg");
  svg.setAttribute("viewBox","0 0 330 100"); svg.setAttribute("role","img");
  const last=lesson.values.slice(-5), desc="Последние пять значений: "+last.map(x=>x.toFixed(1)).join(", ");
  svg.setAttribute("aria-label",desc+(revealed?". Следующее: "+lesson.next.toFixed(1):". Следующая точка скрыта."));
  const v=lesson.values, data=revealed ? [...v,lesson.next] : v;
  const low=Math.min(...data)-1, high=Math.max(...data)+1, x=(i:number)=>8+i*17.6, y=(n:number)=>90-(n-low)/(high-low)*76;
  function path(d:string, cls:string) {
    const e=document.createElementNS(ns,"path"); e.setAttribute("d",d); e.setAttribute("class",cls); svg.append(e);
  }
  for (const row of [20,49,78]) path("M0 "+row+"H330","eg-gridline");
  path("M"+x(16)+" 4V96","eg-gridline eg-boundary");
  const pts=v.map((n,i)=>(i?"L":"M")+x(i).toFixed(1)+" "+y(n).toFixed(1)).join(" ");
  path(pts,"eg-trace");
  if(revealed) path("M"+x(16)+" "+y(v[16])+"L"+x(17)+" "+y(lesson.next),"eg-next");
  const point=document.createElementNS(ns,"circle");point.setAttribute("r","3.4");point.setAttribute("cx",String(x(revealed?17:16)));point.setAttribute("cy",String(y(revealed?lesson.next:v[16])));point.setAttribute("class","eg-dot");svg.append(point);
  return svg;
}
export function mountProgression(onTuneChanged:()=>void=()=>{}) {
  let raw:string|null=null;
  try {raw=localStorage.getItem(SAVE_KEY)} catch { /* Storage may be disabled on file://. */ }
  const state=readProgress(raw);
  let run=freshRun(), car="default", carName="Текущий автомобиль", tab:keyof typeof tabName="garage";
  let current=chart(state), result:{correct:boolean;coins:number}|null=null;
  let pending=false, saveTimer=0, hideTimer=0, lastFocus:HTMLElement|null=null;
  const flush=()=>{clearTimeout(saveTimer); if(!pending)return; try{localStorage.setItem(SAVE_KEY,JSON.stringify(state));pending=false}catch{/* Session still works. */}};
  const persist=(soon=false)=>{if(!pending){pending=true;saveTimer=window.setTimeout(flush,500)} if(soon)flush()};
  const pagehide=()=>flush(), visibility=()=>{if(document.hidden)flush()};
  window.addEventListener("pagehide",pagehide); document.addEventListener("visibilitychange",visibility);
  const fx=html("div","eg-receipt"); fx.id="eg-receipt"; fx.hidden=true;
  const fxLabel=html("div","eg-fxlabel"), fxValue=html("strong"), fxMeta=html("span","eg-fxmeta");
  const sweep=html("i","eg-streak-flare"); sweep.setAttribute("aria-hidden","true");
  fx.append(fxLabel,fxValue,fxMeta,sweep);
  const panel=html("dialog","eg-dialog"); panel.id="eg-workshop";
  panel.setAttribute("aria-labelledby","eg-title");
  const box=html("div","eg-box"), heading=html("div","eg-heading"), headings=html("div");
  const kicker=html("div","eg-kicker","ELDARHANKA　 /　 ПИТ-ЛЕЙН");
  const title=html("h2","","Мастерская");title.id="eg-title";headings.append(kicker,title);
  const x=html("button","eg-close","×");x.type="button";x.title="Закрыть";x.setAttribute("aria-label","Закрыть мастерскую");x.onclick=()=>panel.close();
  heading.append(headings,x);
  const nav=html("div","eg-tabs"), buttons:Partial<Record<keyof typeof tabName,HTMLButtonElement>>={};
  nav.setAttribute("aria-label","Раздел мастерской");nav.setAttribute("role","group");
  const body=html("div","eg-body"), live=html("div","eg-feedback");live.setAttribute("role","status");
  for(const key of Object.keys(tabName) as (keyof typeof tabName)[]){
    const b=html("button","",tabName[key]);b.type="button";buttons[key]=b;nav.append(b);
    b.onclick=()=>{tab=key;live.textContent="";redraw()};
  }
  box.append(heading,nav,body,live);panel.append(box);document.body.append(fx,panel);
  // Keep the underlying game's keyboard handlers from resuming or moving the car.
  panel.addEventListener("keydown",e=>{e.stopPropagation();if(e.key==="Escape"){e.preventDefault();panel.close()}});
  panel.addEventListener("keyup",e=>e.stopPropagation());
  panel.addEventListener("click",e=>{if(e.target===panel) panel.close()});
  panel.addEventListener("close",()=>{flush();lastFocus?.focus();lastFocus=null});
  function wallet(){
    const header=html("div","eg-wallet"), left=html("div"), right=html("div","eg-wallet-best");
    left.append(html("span","eg-micro","БАЛАНС"),html("strong","","₿ "+format(state.coins)),html("p","","Игровые биткоины · не криптовалюта"));
    right.append(html("span","eg-micro","РЕКОРД СЕРИИ"),html("b","",format(state.bestSeries)));
    header.append(left,right);return header;
  }
  function garage(){
    const caption=html("div","eg-caption");
    caption.append(html("span","eg-micro","ТЮНИНГ"),html("b","",carName));
    body.append(wallet(),caption);
    for(const p of UPGRADES) {
      const lvl=level(state,car,p),cost=price(p,lvl),row=html("div","eg-part"), name=html("div","eg-part-name"), meter=html("span","eg-bars");
      for(let n=0;n<4;n++)meter.append(html("i",n<lvl?"is-on":""));
      name.append(html("strong","",parts[p].name),meter,html("small","",parts[p].detail+" · "+Math.round(lvl*FACTOR[p]*1000)/10+"%"));
      const buy=html("button","eg-buy",cost===null?"Максимум":"₿ "+cost);
      buy.type="button";buy.disabled=cost===null||cost>state.coins;
      buy.setAttribute("aria-label",cost===null?parts[p].name+": максимум":parts[p].name+": уровень "+(lvl+1)+", "+cost+" игровых биткоинов");
      buy.dataset.part=p;buy.title=cost===null?"Все уровни установлены":cost>state.coins?"Не хватает "+(cost-state.coins)+" биткоинов":"Установить улучшение";
      buy.onclick=()=>{
        if(!purchase(state,car,p))return;
        persist(true);onTuneChanged();redraw();
        live.textContent=parts[p].name+": установлен уровень "+(lvl+1)+". Баланс ₿ "+state.coins+".";
        (panel.querySelector<HTMLButtonElement>('[data-part="'+p+'"]:not(:disabled)')||buttons.garage)?.focus();
      };
      row.append(name,buy);body.append(row);
    }
    body.append(html("p","eg-note","Близкий обгон приносит больше. Связывай обгоны и дрифт без столкновений: каждые три манёвра повышают множитель следующего, до ×4. Улучшения привязаны к выбранной машине."));
  }
  function lab(){
    const before=state.lab.day;
    prepareDay(state,today());
    if(before!==state.lab.day){result=null;persist(true)}
    if(!result)current=chart(state);
    const tag=html("div","eg-caption"), n=Number(current.id.split("/")[1]||0)+1;
    tag.append(html("span","eg-micro","СИНТЕТИЧЕСКИЕ ДАННЫЕ"),html("b","","Трасса "+String(n).padStart(2,"0")));
    const c=html("div","eg-chart");c.append(spark(current,!!result));
    const choices=html("div","eg-guess");
    body.append(tag,html("h3","","Куда пойдёт линия?"),html("p","eg-intro","Смотри на наклон последних точек. В этой модели тренд продолжается ещё один шаг."),c);
    function choice(id:"up"|"down",text:string){
      const b=html("button","",text);b.type="button";b.onclick=()=>{
        // If left open overnight never pay against stale day's graph.
        if(state.lab.day!==today()){result=null;redraw();live.textContent="Новый день: график обновлён.";return}
        result=answer(state,current.id,id);if(!result)return;
        persist(true);redraw();
        live.textContent=(result.correct?"Верно! ":"Не в этот раз. ")+(current.answer==="up"?"Линия пошла вверх.":"Линия пошла вниз.")+(result.coins?" +"+result.coins+" игровых биткоина.":"");
        body.querySelector<HTMLButtonElement>(".eg-guess button")?.focus();
      };return b;
    }
    if(!result) choices.append(choice("up","↗ Выше"),choice("down","↘ Ниже"));
    else {const b=html("button","eg-next-btn","Следующий график →");b.type="button";b.onclick=()=>{result=null;live.textContent="";redraw();body.querySelector<HTMLButtonElement>(".eg-guess button")?.focus()};choices.append(b)}
    const cap=html("div","eg-cap");cap.append(html("span","","Бонус за сегодня"),html("b","","₿ "+state.lab.bonus+" / "+DAILY_LAB_LIMIT));
    body.append(choices,cap,html("p","eg-note","Учебная мини-игра: до 3 игровых биткоинов за верный ответ. Ставок, потерь и реальных денег нет. График не связан с рынком."));
  }
  function redraw(){
    for(const k of Object.keys(buttons) as (keyof typeof tabName)[])buttons[k]!.setAttribute("aria-pressed",String(tab===k));
    title.textContent=tab==="garage"?"Мастерская":"Линия тренда";
    body.replaceChildren();if(tab==="garage")garage();else lab();
  }
  function present(r:Receipt){
    fxLabel.textContent=r.label;fxValue.textContent=r.kind==="crash"?"×1":"+"+r.coins+" ₿";
    fxMeta.textContent=r.kind==="crash"?"Множитель сброшен":"Серия "+r.series+"  /  ×"+r.multiplier;
    fx.classList.toggle("eg-impact",r.kind==="crash");fx.hidden=false;
    const isChain=r.kind!=="crash" && r.multiplier>1;
    fx.classList.toggle("eg-chain",isChain);
    sweep.hidden=!isChain;
    if(!matchMedia("(prefers-reduced-motion: reduce)").matches && typeof fx.animate==="function"){
      for(const a of fx.getAnimations()) a.cancel();
      if(isChain && typeof sweep.animate==="function"){
        for(const a of sweep.getAnimations()) a.cancel();
        sweep.animate([{transform:"translateX(-10px) skew(-20deg)",opacity:.12},{transform:"translateX(0) skew(-20deg)",opacity:.88,offset:.35},{transform:"translateX(5px) skew(-20deg)",opacity:0}],{duration:410,easing:"ease-out"});
      }
      fx.animate([{transform:"translate(-50%, 6px) scale(.96)",opacity:.55},{transform:"translate(-50%, 0) scale(1)",opacity:1}],{duration:165,easing:"ease-out"});
    }
    clearTimeout(hideTimer);hideTimer=window.setTimeout(()=>fx.hidden=true,1650);
  }
  return {
    open(){if(panel.open)return;lastFocus=document.activeElement instanceof HTMLElement?document.activeElement:null;tab="garage";live.textContent="";redraw();panel.showModal();x.focus()},
    close(){if(panel.open)panel.close()},
    get isOpen(){return panel.open},
    selectCar(id:string,displayName?:string){car=carKey(id);carName=displayName||id||"Текущий автомобиль";if(panel.open)redraw()},
    getTune(){return tuning(state,car)},
    getBalance(){return state.coins},
    event(kind:Action,quality=1,simTimeSeconds=performance.now()/1000){
      const r=maneuver(state,run,kind,quality,simTimeSeconds);if(!r)return;
      if(r.kind!=="crash")persist();present(r);
    },
    resetRun(){run=freshRun();clearTimeout(hideTimer);fx.hidden=true;flush()},
    destroy(){flush();clearTimeout(hideTimer);if(panel.open)panel.close();panel.remove();fx.remove();window.removeEventListener("pagehide",pagehide);document.removeEventListener("visibilitychange",visibility)}
  };
}
