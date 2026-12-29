import "./citymap-ui.css";
import {CITY_RUNS,sample as raceSample} from "./street-races";
import {CITY_MAP,landmark,cityNode,type CityPoint,type Landmark,type CityRoute} from "./citymap";
import {MAP_WIDTH,MAP_HEIGHT,mapProjection,pathFor,miniViewBox,headingDegrees,roadDistance,poiRoute,validCityPoint} from "./citymap-view";
export type CityMapPlayer={x:number;z:number;yaw:number;mode?:string;speed?:number};
export type CityMapOptions={
  /** Map is unavailable in the legacy infinite-highway mode. */
  getMode?(): "highway"|"city";
  /** Integration clears held controls and optionally freezes drive while a map is open. */
  onOpenChange?(open:boolean):void;
  onDestinationChange?(id:string|null):void;
};
type MapController={
  readonly isOpen:boolean;
  open():boolean;close():void;
  update(player:CityMapPlayer|null):void;
  setDestination(id:string|null):boolean;
  getDestination():string|null;
  getRoute():CityRoute|null;
  destroy():void;
};
const mounted=new WeakMap<Document,MapController>();
const NS="http://www.w3.org/2000/svg";
function h<K extends keyof HTMLElementTagNameMap>(tag:K, cls="", text=""):HTMLElementTagNameMap[K]{
  const e=document.createElement(tag);e.className=cls;e.textContent=text;return e;
}
function s<K extends keyof SVGElementTagNameMap>(tag:K,attrs:Record<string,string|number>={}):SVGElementTagNameMap[K]{
  const e=document.createElementNS(NS,tag);for(const [k,v] of Object.entries(attrs))e.setAttribute(k,String(v));return e;
}
const coffeePath="M-5 -5H3V1Q3 5 -1 5Q-5 5 -5 1ZM3 -4H5A2 2 0 0 1 5 0H3M-6 7H5";
const officePath="M-5 6V-5L3 -7V6ZM-6 6H6M-2 -3V-1M1 -4V-2M-2 1V3M1 0V2";
const pinPath=(p:Landmark)=>p.kind==="office"?officePath:p.kind==="coffee"?coffeePath:storePath;
const storePath="M-6 -1L-4 -6H4L6 -1Z M-5 -1V6H5V-1 M-1 6V2H2V6";
function poiIcon(poi:Landmark,small=false){
  const g=s("g",{class:"cm-pin "+(poi.kind==="coffee"?"cm-coffee":"cm-store"),"data-poi":poi.id});
  const radius=small?6.7:12;
  g.append(s("circle",{r:radius,class:"cm-pin-ring"}),s("path",{d:pinPath(poi),transform:small?"scale(.57)":"scale(.96)",class:"cm-pin-icon"}));
  return g;
}
function miniIcon(poi:Landmark){
  const icon=s("svg",{viewBox:"-11 -11 22 22","aria-hidden":"true",class:"cm-list-icon"});
  icon.append(s("path",{d:pinPath(poi)}));return icon;
}
function svgMap(mini:boolean,onSelect:(id:string)=>void){
  const svg=s("svg",{class:mini?"cm-svg cm-svg-mini":"cm-svg cm-svg-full",viewBox:"0 0 "+MAP_WIDTH+" "+MAP_HEIGHT,"aria-hidden":"true",preserveAspectRatio:"xMidYMid meet"});
  // Combine graph roads of the same physical class/width into a compact set
  // of SVG paths. Each segment keeps its actual geometry and graph connectivity.
  const byStyle=new Map<string,{kind:string;width:number;paths:string[]}>();
  for(const road of CITY_MAP.roads){
    const key=road.kind+":"+road.width;
    let entry=byStyle.get(key);
    if(!entry){entry={kind:road.kind,width:road.width,paths:[]};byStyle.set(key,entry)}
    entry.paths.push(pathFor(road.points));
  }
  const layers=Array.from(byStyle.values());
  const river=pathFor(CITY_MAP.river.points),waterWidth=Math.max(8,CITY_MAP.river.width*mapProjection.scale);
  svg.append(s("path",{d:river,class:"cm-river-bank","stroke-width":waterWidth+2}),s("path",{d:river,class:"cm-river","stroke-width":waterWidth}));
  const roadWidth=(width:number)=>Math.max(1.35,width*mapProjection.scale);
  for(const road of layers)svg.append(s("path",{d:road.paths.join(" "),class:"cm-road-casing","stroke-width":roadWidth(road.width)+1.55}));
  for(const road of layers)svg.append(s("path",{d:road.paths.join(" "),class:"cm-road cm-road-"+road.kind,"stroke-width":roadWidth(road.width)}));
  if(!mini){
    // Four ring labels sit on their own graph segments; no invented streets.
    const labelRoads=["mkad:10","ttk:14","garden:4","boulevard:0"];
    for(const id of labelRoads){
      const road=CITY_MAP.roads.find(r=>r.id===id);if(!road)continue;
      const p=mapProjection.project(road.points[Math.floor(road.points.length*.55)]);
      const name=s("text",{x:p.x,y:p.y-8,class:"cm-road-label","text-anchor":"middle"});
      name.textContent=road.name;svg.append(name);
    }
  }
  if(!mini){
    const x=48,y=MAP_HEIGHT-38,w=1000*mapProjection.scale;
    svg.append(s("path",{d:"M"+x+" "+(y-6)+"V"+y+"H"+(x+w)+"V"+(y-6),class:"cm-scale-line"}));
    const txt=s("text",{x,y:y+15,class:"cm-scale-text"});txt.textContent="1 км";svg.append(txt);
  }
  const routeOutline=s("path",{class:"cm-route-outline"}),routeLine=s("path",{class:"cm-route-line"});
  svg.append(routeOutline,routeLine);
  const markers=new Map<string,SVGGElement>();
  for(const poi of CITY_MAP.landmarks){
    const access=cityNode(poi.accessNode);if(!access)continue;
    const p=mapProjection.project(access.point);
    const mark=poiIcon(poi,mini);mark.setAttribute("transform","translate("+p.x+" "+p.y+")");
    if(!mini){
      const label=s("text",{class:"cm-poi-label","text-anchor":"middle",y:28});label.textContent=poi.name;mark.append(label);
      mark.addEventListener("click",()=>onSelect(poi.id));
    }
    markers.set(poi.id,mark);svg.append(mark);
  }
  for(const c of CITY_RUNS){
    const p=mapProjection.project(raceSample(c,0)),g=s("g",{"data-race-marker":c.id,transform:"translate("+p.x+" "+p.y+") scale("+(mini?.64:1)+")"});
    const title=s("title");title.textContent="Заезд: "+c.name+" · "+c.length+" м";
    g.append(title,s("circle",{r:8,fill:"#18231b",stroke:"#cffc88","stroke-width":1.5}),s("path",{d:"M-3 5V-4H4L2 -1L4 1H-3",fill:"#cffc88",stroke:"#cffc88","stroke-width":1.3}));
    if(!mini){const name=s("text",{x:-11,y:-8,"text-anchor":"end",class:"cm-poi-label"});name.textContent=c.name;g.append(name)}
    svg.append(g);
  }
  const player=s("g",{class:"cm-player","data-city-player":mini?"mini":"full",visibility:"hidden"});
  const playerScale=mini?.63:1;
  const p=s("g",{transform:"scale("+playerScale+")"});
  p.append(s("circle",{r:12,class:"cm-player-halo"}),s("path",{d:"M0 -11L7.5 8L0 4L-7.5 8Z",class:"cm-player-arrow"}));
  player.append(p);svg.append(player);
  return {svg,player,markers,routeOutline,routeLine};
}
/** North-up map in game coordinates. Install once after game's main HUD. */
export function mountCityMapUI(options:CityMapOptions={}):MapController{
  const existing=mounted.get(document);if(existing)return existing;
  let current:CityMapPlayer|null=null, destination:string|null=null, route:CityRoute|null=null;
  let lastRoutePoint:CityPoint|null=null,lastRouteAt=-Infinity,lastDraw=-Infinity,focusBefore:HTMLElement|null=null;
  const miniWrap=h("button","cm-minimap");miniWrap.type="button";miniWrap.id="citymap-toggle";
  miniWrap.setAttribute("aria-label","Открыть карту города (N)");miniWrap.title="Карта города (N)";
  const miniHeader=h("span","cm-mini-header"),miniTitle=h("b","","КАРТА"),miniKey=h("span","cm-key","N");miniHeader.append(miniTitle,miniKey);
  const miniStage=h("span","cm-mini-stage");miniStage.append(h("span","cm-north","С"));
  const miniCaption=h("span","cm-mini-caption","Москва · МКАД");
  miniWrap.append(miniHeader,miniStage,miniCaption);document.body.append(miniWrap);
  const dialog=h("dialog","cm-dialog");dialog.id="citymap-dialog";dialog.setAttribute("aria-labelledby","cm-title");
  const main=h("div","cm-shell"),head=h("div","cm-head"),titles=h("div");
  const kicker=h("div","cm-kicker","ELDARHANKA　/　 НАВИГАЦИЯ");
  const title=h("h2","","Москва");title.id="cm-title";
  titles.append(kicker,title,h("p","cm-subtitle","Игровая схема дорог · офлайн"));
  const closeButton=h("button","cm-close","×");closeButton.type="button";closeButton.setAttribute("aria-label","Закрыть карту");head.append(titles,closeButton);
  const content=h("div","cm-content"),fullStage=h("div","cm-full-stage");
  const fullNorth=h("div","cm-full-north","С ↑");
  const fullLegend=h("div","cm-legend");
  for(const [cl,txt] of [["mkad","МКАД"],["road","Улицы"],["river","Река"],["route","Маршрут"]]){
    const item=h("span");item.append(h("i","cm-legend-"+cl),document.createTextNode(txt));fullLegend.append(item);
  }
  fullStage.append(fullNorth,fullLegend);
  const side=h("div","cm-destinations");
  const sectionTitle=h("div","cm-list-head");sectionTitle.append(h("span","cm-micro","ТОЧКИ ИНТЕРЕСА"),h("b","",""+CITY_MAP.landmarks.length));
  const list=h("div","cm-poi-list"),poiButtons=new Map<string,HTMLButtonElement>();
  const navCard=h("div","cm-nav-card"),navTitle=h("span","cm-micro","МАРШРУТ"),navName=h("strong","","Куда поедем?"),navDistance=h("p","","Выбери точку на карте или в списке.");
  const clearButton=h("button","cm-clear","Сбросить маршрут");clearButton.type="button";clearButton.disabled=true;navCard.append(navTitle,navName,navDistance,clearButton);
  const announcement=h("div","cm-sr-only");announcement.setAttribute("role","status");
  side.append(sectionTitle,list,navCard,h("p","cm-disclaimer","Стилизованная городская сеть игры. Не для реальной навигации."));
  content.append(fullStage,side);main.append(head,content,announcement);dialog.append(main);document.body.append(dialog);
  const full=svgMap(false,id=>setDestination(id)),mini=svgMap(true,()=>{});
  fullStage.prepend(full.svg);miniStage.prepend(mini.svg);
  for(const poi of CITY_MAP.landmarks){
    const b=h("button","cm-poi");b.type="button";b.dataset.cityDestination=poi.id;b.setAttribute("aria-pressed","false");
    const icon=h("span","cm-poi-icon "+(poi.kind==="coffee"?"cm-icon-coffee":"cm-icon-store"));icon.append(miniIcon(poi));
    const info=h("span","cm-poi-info");info.append(h("strong","",poi.name),h("small","",poi.kind==="office"?"Лобби · кабинеты · лифт":poi.kind==="coffee"?"Кафе · парковка":"Магазин · парковка"));
    b.append(icon,info,h("span","cm-poi-chevron","›"));b.onclick=()=>setDestination(poi.id);
    list.append(b);poiButtons.set(poi.id,b);
  }
  function renderPlayer(){
    const player=validCityPoint(current)?current:null;
    mini.svg.setAttribute("viewBox",miniViewBox(player));
    for(const m of [mini,full]){
      if(!player){m.player.setAttribute("visibility","hidden");continue}
      const p=mapProjection.project(player);
      m.player.setAttribute("visibility","visible");
      m.player.setAttribute("transform","translate("+p.x.toFixed(2)+" "+p.y.toFixed(2)+") rotate("+headingDegrees(player.yaw).toFixed(1)+")");
    }
  }
  function renderDestination(){
    const selected=destination?landmark(destination):undefined;
    clearButton.disabled=!selected;
    for(const [id,b] of poiButtons)b.setAttribute("aria-pressed",String(id===destination));
    for(const m of [mini,full]){
      for(const [id,g] of m.markers)g.classList.toggle("cm-selected",id===destination);
      const d=route?pathFor(route.points):"";
      m.routeLine.setAttribute("d",d);m.routeOutline.setAttribute("d",d);
    }
    if(!selected){navName.textContent="Куда поедем?";navDistance.textContent="Выбери точку на карте или в списке.";miniCaption.textContent="Москва · МКАД";return}
    navName.textContent=selected.name;
    if(!validCityPoint(current)){
      navDistance.textContent="Ожидаем позицию водителя.";
      miniCaption.textContent="Ожидаем позицию";
    }else if(!route){
      navDistance.textContent="Маршрут не найден. Подъедь ближе к городской дороге.";
      miniCaption.textContent="Вне сети дорог";
    }else{
      const metres=roadDistance(route.distance);
      const p=cityNode(selected.accessNode)?.point;
      const arrived=route.distance<12&&!!p&&Math.hypot(current.x-p.x,current.z-p.z)<25;
      navDistance.textContent=arrived?"Ты у точки назначения.":route.distance<12?"Рядом · подъедь к парковке.":"По дорогам · "+metres;
      miniCaption.textContent=selected.name+" · "+metres;
    }
  }
  function refreshRoute(){
    route=poiRoute(current,destination);
    lastRoutePoint=validCityPoint(current)?{x:current.x,z:current.z}:null;
    lastRouteAt=performance.now();renderDestination();
  }
  function setDestination(id:string|null){
    if(id!==null&&!landmark(id))return false;
    destination=id;refreshRoute();
    announcement.textContent=id?"Маршрут: "+landmark(id)!.name:"Маршрут сброшен";
    options.onDestinationChange?.(id);return true;
  }
  function open(){
    if(dialog.open)return true;
    if(options.getMode?.()==="highway"||document.querySelector("dialog[open]")||document.body.dataset.state==="photo")return false;
    focusBefore=document.activeElement instanceof HTMLElement?document.activeElement:null;
    renderPlayer();refreshRoute();dialog.showModal();closeButton.focus({preventScroll:true});
    options.onOpenChange?.(true);return true;
  }
  function close(){if(dialog.open)dialog.close()}
  miniWrap.onclick=open;closeButton.onclick=close;clearButton.onclick=()=>setDestination(null);
  dialog.addEventListener("close",()=>{options.onOpenChange?.(false);focusBefore?.focus({preventScroll:true});focusBefore=null});
  dialog.addEventListener("cancel",e=>{e.preventDefault();close()});
  dialog.addEventListener("click",e=>{if(e.target===dialog)close()});
  dialog.addEventListener("keydown",e=>e.stopPropagation());
  dialog.addEventListener("keyup",e=>e.stopPropagation());
  const shortcuts=(e:KeyboardEvent)=>{
    if(e.repeat||e.ctrlKey||e.altKey||e.metaKey)return;
    if(dialog.open&&(e.code==="Escape"||e.code==="KeyN")){
      e.preventDefault();e.stopImmediatePropagation();close();return;
    }
    if(e.code!=="KeyN"||e.target instanceof HTMLElement&&e.target.closest("input,textarea,select,[contenteditable=true]"))return;
    if(open()){e.preventDefault();e.stopImmediatePropagation()}
  };
  window.addEventListener("keydown",shortcuts,true);
  const controller:MapController={
    get isOpen(){return dialog.open},
    open,close,setDestination,
    getDestination(){return destination},
    getRoute(){return route},
    update(input){
      const city=options.getMode?.()!=="highway";
      current=city&&validCityPoint(input)?{...input}:null;
      miniWrap.hidden=!city||!current;
      if(!city&&dialog.open)close();
      const time=performance.now(),gap=current&&lastRoutePoint?Math.hypot(current.x-lastRoutePoint.x,current.z-lastRoutePoint.z):Infinity;
      if(destination&&((!current&&lastRoutePoint!==null)||(!!current&&gap>24&&(time-lastRouteAt>=900||gap>200))))refreshRoute();
      if(time-lastDraw<80)return;lastDraw=time;renderPlayer();
    },
    destroy(){
      window.removeEventListener("keydown",shortcuts,true);
      if(dialog.open)close();
      dialog.remove();miniWrap.remove();mounted.delete(document);
    },
  };
  renderPlayer();renderDestination();mounted.set(document,controller);return controller;
}
