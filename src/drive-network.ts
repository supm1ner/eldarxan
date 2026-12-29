/** No authoritative economy or physics is read from another client. Only
 * visible presence travels over this socket, never a save or a profile. */
export type DriveWorld="city"|"highway";
export const DRIVE_VEHICLES=["bmw","sedan","wagon","van","civic","foot","scooter","hoverboard","wheelchair"] as const;
export type DriveVehicle=(typeof DRIVE_VEHICLES)[number];
export type DrivePose={world:DriveWorld,vehicle:DriveVehicle,color:string,x:number,y:number,z:number,yaw:number,speed:number};
export type Peer=DrivePose&{id:string,nick:string};
type Sample={at:number,p:Peer};
export type NetStatus="off"|"connecting"|"online"|"retry"|"rejected";
export function nickname(raw:string):string|null {
  const s=raw.normalize("NFKC").trim().replace(/ +/g," ");
  return [...s].length>=1&&[...s].length<=20&&/[\p{L}\p{N}]/u.test(s)&&/^[\p{L}\p{M}\p{N} ._-]+$/u.test(s)?s:null;
}
export function socketURL(url:string):string|null {
  const page=new URL(url);if(page.protocol!=="http:"&&page.protocol!=="https:")return null;
  return (page.protocol==="https:"?"wss://":"ws://")+page.host+"/ws/drive";
}
export function peerFrom(data:unknown,world:DriveWorld):Peer|null{
  if(data===null||typeof data!=="object")return null;
  const q=data as Record<string,unknown>;
  if(typeof q.id!=="string"||!q.id||q.id.length>80||typeof q.nick!=="string"||!q.nick||[...q.nick].length>26||
    q.world!==world||!DRIVE_VEHICLES.includes(q.vehicle as DriveVehicle)||
    ![q.x,q.y,q.z,q.yaw,q.speed].every(v=>typeof v==="number"&&Number.isFinite(v)))return null;
  return {id:q.id,nick:q.nick,world,vehicle:q.vehicle as DriveVehicle,color:typeof q.color==="string"&&/^#[0-9a-f]{6}$/i.test(q.color)?q.color:"#657984",
    x:q.x as number,y:q.y as number,z:q.z as number,yaw:q.yaw as number,speed:q.speed as number};
}
export class PeerTrack{
  samples:Sample[]=[];
  push(p:Peer,at:number){
    const last=this.samples.at(-1);
    if(last&&(last.p.world!==p.world||last.p.vehicle!==p.vehicle||Math.hypot(last.p.x-p.x,last.p.z-p.z)>32||Math.abs(last.p.y-p.y)>3||at-last.at>900))this.samples.length=0;
    this.samples.push({at,p});if(this.samples.length>6)this.samples.shift();
  }
  pose(now:number):Peer{
    const list=this.samples,target=now-135;
    const right=list.findIndex(s=>s.at>=target);
    if(right===0)return list[0].p;
    if(right<0)return list[list.length-1].p; // never extrapolate a stopped/disconnected vehicle into traffic
    const a=list[right-1],b=list[right],t=Math.max(0,Math.min(1,(target-a.at)/Math.max(1,b.at-a.at))),blend=(u:number,v:number)=>u+(v-u)*t;
    const delta=b.p.yaw-a.p.yaw;
    return {...b.p,x:blend(a.p.x,b.p.x),y:blend(a.p.y,b.p.y),z:blend(a.p.z,b.p.z),yaw:a.p.yaw+Math.atan2(Math.sin(delta),Math.cos(delta))*t,speed:blend(a.p.speed,b.p.speed)};
  }
}
export class DriveNetwork{
  peers=new Map<string,PeerTrack>();status:NetStatus="off"; nick=""; id="";slot=0;reason="";
  private desired=""; private sock:WebSocket|null=null; private joined=false;private failures=0;private retryAt=0;
  private deadline=0;private sentAt=-Infinity;private world:DriveWorld|null=null;private lastFrame=0;
  private url:string|null;private create:(u:string)=>WebSocket;private clock:()=>number;
  constructor(url:string|null,create:(u:string)=>WebSocket=u=>new WebSocket(u),clock:()=>number=()=>performance.now()){
    this.url=url;this.create=create;this.clock=clock;
  }
  configure(nick:string|null){
    const valid=nick&&nickname(nick);if(this.desired===valid&&this.status!=="rejected")return;
    this.disconnect();this.desired=valid&&this.url?valid:"";this.nick=this.desired;this.reason="";this.failures=0;this.retryAt=0;
    if(this.desired)this.connect();
  }
  private disconnect(){
    const s=this.sock;this.sock=null;if(s){s.onopen=s.onmessage=s.onclose=s.onerror=null;try{s.close(1000)}catch{}}
    this.joined=false;this.id="";this.slot=0;this.peers.clear();this.world=null;this.sentAt=-Infinity;this.status="off";
  }
  private failed(){
    this.disconnect();if(!this.desired)return;
    this.status="retry";this.retryAt=this.clock()+Math.min(16000,800*2**Math.min(5,this.failures++))*(.85+.3*Math.random());
  }
  get reconnecting(){return this.failures>0&&(this.status==="retry"||this.status==="connecting");}
  private connect(){
    if(!this.url||!this.desired||this.sock)return;
    let s:WebSocket;
    try{s=this.create(this.url);}catch{this.failed();return}
    this.sock=s;this.status="connecting";this.deadline=this.clock()+9000;this.reason="";
    s.onopen=()=>{if(s!==this.sock)return;this.send({type:"join",v:1,nick:this.desired})};
    s.onmessage=e=>{
      if(this.sock!==s||typeof e.data!=="string"||e.data.length>32000)return;
      let d;try{d=JSON.parse(e.data)}catch{return}if(!d||typeof d!=="object")return;
      if(d.type==="welcome"&&d.v===1&&typeof d.id==="string"&&typeof d.nick==="string"){
        this.id=d.id;this.nick=d.nick;this.slot=Number.isInteger(d.slot)&&d.slot>=0&&d.slot<32?d.slot:0;
        this.joined=true;this.failures=0;this.status="online";this.sentAt=-Infinity;this.lastFrame=this.clock();return;
      }
      if(d.type==="error"){this.reason=typeof d.code==="string"?d.code:"error";return}
      if(d.type!=="snapshot"||!this.joined||!Array.isArray(d.players))return;
      this.lastFrame=this.clock();
      if(!this.world)return;
      const received=new Set<string>();
      for(const a of d.players.slice(0,32)){
        const p=peerFrom(a,this.world);if(!p||p.id===this.id||received.has(p.id))continue;
        received.add(p.id);const track=this.peers.get(p.id)??new PeerTrack();track.push(p,this.lastFrame);this.peers.set(p.id,track);
      }
      for(const id of this.peers.keys())if(!received.has(id))this.peers.delete(id);
    };
    s.onerror=()=>{}; // browsers emit close after an error; only one retry timer
    s.onclose=e=>{if(s!==this.sock)return;if(e.code===1008){this.disconnect();this.status="rejected"}else this.failed()};
  }
  private send(d:unknown){const s=this.sock;if(!s||s.readyState!==1||s.bufferedAmount>8192)return;
    try{s.send(JSON.stringify(d))}catch{this.failed()}}
  /** Stepped by a 10Hz wall clock, independent from GPU frame rate and pause. */
  tick(p:DrivePose|null){
    const now=this.clock();
    if(this.status==="retry"&&now>=this.retryAt)this.connect();
    if(this.status==="connecting"&&now>this.deadline){this.failed();return;}
    if(!this.joined)return;
    const changing=this.world!==(p?.world??null);
    if(changing){this.peers.clear();this.world=p?.world??null;this.lastFrame=now;}
    if(this.world&&now-this.lastFrame>17000){this.failed();return;}
    if(!p){if(changing||now-this.sentAt>=12000){this.send({type:"idle"});this.sentAt=now;}return;}
    this.send({type:"state",...p});this.sentAt=now;
  }
  close(){this.desired="";this.disconnect();this.nick="";}
}
