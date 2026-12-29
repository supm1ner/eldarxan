import {DriveNetwork,nickname,socketURL,type DrivePose} from "./drive-network.ts";
import "./online.css";
const by=<T extends HTMLElement>(s:string):T=>document.getElementById(s) as T;
const distance=(d:number)=>d<1000?Math.round(d)+" м":(d/1000).toFixed(1)+" км";
const set=(el:HTMLElement,text:string)=>{if(el.textContent!==text)el.textContent=text;};
const help:Record<string,string>={city:"Город",highway:"МКАД"};
export function onlineEntry(){
  const url=socketURL(location.href),net=new DriveNetwork(url);
  const dialog=by<HTMLDialogElement>("net-entry"),form=by<HTMLFormElement>("net-form"),input=by<HTMLInputElement>("net-nick"),
    solo=by<HTMLButtonElement>("net-solo"),submit=by<HTMLButtonElement>("net-go"),err=by<HTMLElement>("net-error"),note=by<HTMLElement>("net-hint");
  const badge=by<HTMLButtonElement>("net-badge"),caption=by<HTMLElement>("net-caption"),roster=by<HTMLElement>("net-roster"),list=by<HTMLUListElement>("net-people");
  let chosen:"solo"|"online"|null=null,chosenName="",pending:"solo"|"online"|null=null;
  let bind:(name:string|null,online:boolean)=>void=()=>{},pose:()=>DrivePose|null=()=>null;
  let oldList="",beforeEntry:HTMLElement|null=null;
  try{chosenName=nickname(localStorage.getItem("eldarhanka-driver-nick")??"")??""}catch{}
  input.value=chosenName;
  if(!url){submit.disabled=true;note.textContent="Этот файл открыт без сервера. Одиночный режим работает без интернета.";}
  function show(){
    roster.hidden=true;badge.setAttribute("aria-expanded","false");err.textContent="";input.value=chosenName;input.setCustomValidity("");
    beforeEntry=document.activeElement instanceof HTMLElement?document.activeElement:null;
    dialog.showModal();
    if(matchMedia("(pointer:fine)").matches)input.focus({preventScroll:true});else by("net-heading").focus({preventScroll:true});
  }
  function choose(mode:"online"|"solo"){
    if(mode==="online"&&!url)return;
    const n=nickname(input.value);if(mode==="online"&&!n){err.textContent="От 1 до 20 символов. Нужна хотя бы одна буква или цифра; можно добавить пробел, точку, _ или дефис.";input.focus();return;}
    chosen=mode;if(n){chosenName=n;try{localStorage.setItem("eldarhanka-driver-nick",n)}catch{}}
    bind(n,mode==="online");net.configure(mode==="online"?n:null);pending=mode;
    dialog.close();beforeEntry?.focus({preventScroll:true});badge.hidden=false;refresh();
  }
  form.onsubmit=e=>{e.preventDefault();choose("online")};solo.onclick=()=>choose("solo");
  input.oninput=()=>{err.textContent=""};
  dialog.addEventListener("cancel",e=>{if(!chosen)e.preventDefault()});
  dialog.addEventListener("keydown",e=>e.stopPropagation());dialog.addEventListener("keyup",e=>e.stopPropagation());
  badge.onclick=()=>{
    if(document.body.dataset.state==="menu"){show();return;}
    roster.hidden=!roster.hidden;badge.setAttribute("aria-expanded",String(!roster.hidden));oldList="";refresh();
  };
  by("net-close-list").onclick=()=>{roster.hidden=true;badge.setAttribute("aria-expanded","false");badge.focus()};
  document.addEventListener("pointerdown",e=>{if(!(e.target instanceof Node)||badge.contains(e.target)||roster.contains(e.target))return;roster.hidden=true;badge.setAttribute("aria-expanded","false")});
  function refresh(){
    if(!chosen)return;
    const p=pose(),n=net.peers.size;
    const status=net.reconnecting?"retry":net.status;
    if(document.body.dataset.state==="menu"&&chosen==="online"&&status==="online")set(by("name"),net.nick);
    badge.dataset.status=status;
    const micro=chosen==="solo"?"Соло":status==="online"?(p?"Онлайн · "+(1+n):"Онлайн"):status==="connecting"?"Вход…":status==="retry"?"Переподключение":status==="rejected"?"Вход отклонён":"Без сети";
    set(caption,micro);badge.title=document.body.dataset.state==="menu"?"Сменить ник или режим":micro+" · Участники";
    if(roster.hidden)return;
    const title=by("net-roster-title"),body=by("net-roster-info");
    set(title,p?"В эфире · "+help[p.world]:"Эфир");
    set(body,chosen==="solo"?"Одиночная игра. В гараже можно выбрать онлайн.":status==="retry"?"Нет связи с сервером. Вождение доступно, пробуем подключиться снова.":status==="rejected"?"Сервер отклонил вход. Открой выбор ника в гараже.":status!=="online"?"Подключаемся к серверу…":p?(n?"Расстояние до игроков на твоей карте.":"На этой карте пока только ты."):"Выезжай на дорогу, чтобы появиться у других.");
    const rows=status==="online"&&p?[{name:net.nick,sub:"Ты"},...Array.from(net.peers.values(),track=>{const a=track.samples.at(-1)!.p;return {name:a.nick,sub:distance(Math.hypot(a.x-p.x,a.z-p.z))}})]:[];
    const key=JSON.stringify(rows);if(oldList===key)return;oldList=key;list.replaceChildren();
    for(const row of rows){const li=document.createElement("li"),who=document.createElement("b"),desc=document.createElement("span");who.textContent=row.name;desc.textContent=row.sub;li.append(who,desc);list.append(li);}
  }
  let timer=0;
  const startClock=()=>{clearInterval(timer);timer=window.setInterval(()=>{net.tick(pose());refresh()},100)};
  window.addEventListener("pagehide",()=>{clearInterval(timer);net.close()});
  window.addEventListener("pageshow",e=>{if(e.persisted){startClock();if(chosen==="online")net.configure(chosenName)}});
  startClock();
  if(url)show();else{chosen="solo";pending="solo";badge.hidden=false;refresh();}
  return {net,get modal(){return dialog.open},get online(){return chosen==="online"},show,
    attach(read:()=>DrivePose|null,onChoice:(name:string|null,online:boolean)=>void){pose=read;bind=onChoice;if(pending)bind(chosenName||null,pending==="online")},
    refresh
  };
}
