import test from 'node:test';
import assert from 'node:assert/strict';
import {DriveNetwork,PeerTrack,nickname,peerFrom,socketURL} from '../src/drive-network.ts';
import {cityDepartureRun} from '../src/cityrace.ts';
function state(x=0,w='city'){return {vehicle:'bmw',color:'#aa1188',world:w,x,y:0,z:-17,yaw:3.1,speed:0}}
function actor(id='p',x=0,w='city'){return {...state(x,w),id,nick:'Друг #2'}}
test('nickname normalization allows Cyrillic and numbers, rejects controls/tags/oversize and punctuation-only',()=>{
  assert.equal(nickname('  БＭＷ  Дима  '),'БMW Дима');for(const x of ['<b>','\u202eabc','---',' ','\u0301','A'.repeat(21)])assert.equal(nickname(x),null);
  assert.equal(nickname('Я_1.2-3'),'Я_1.2-3');
});
test('same origin only; local file never opens a websocket',()=>{
  assert.equal(socketURL('https://example.test/path/?code=X'),'wss://example.test/ws/drive');
  assert.equal(socketURL('http://localhost:555/a'),'ws://localhost:555/ws/drive');
  assert.equal(socketURL('file:///game.html'),null);
});
test('reject malformed pose and wrong map; duplicate nick suffix is visible',()=>{
  assert.equal(peerFrom(actor(),'city').nick,'Друг #2');
  for(const x of [null,{...actor(),x:NaN},{...actor(),yaw:'1'},{...actor(),vehicle:'unknown'},actor('p',0,'highway')])assert.equal(peerFrom(x,'city'),null);
});
test('interpolation takes shortest yaw arc, never extrapolates, teleports/vehicle changes reset',()=>{
  const t=new PeerTrack(),a=actor(),b={...actor('p',10),yaw:-3.1};
  t.push(a,100);t.push(b,200);
  assert.equal(t.pose(285).x,5);assert(Math.abs(t.pose(285).yaw-Math.PI)<.0001);
  assert.equal(t.pose(800).x,10);t.push(actor('p',200),300);assert.equal(t.pose(301).x,200);
  t.push({...actor('p',201),vehicle:'foot'},400);assert.equal(t.pose(401).vehicle,'foot');
});
class Sock{readyState=1;bufferedAmount=0;sent=[];send(s){this.sent.push(JSON.parse(s))}close(){}msg(d){this.onmessage({data:JSON.stringify(d)})}}
const harness=()=>{const sockets=[];let now=100;
  const n=new DriveNetwork('ws://localhost/ws/drive',()=>{const s=new Sock();sockets.push(s);return s},()=>now);
  return {n,sockets,advance(ms){now+=ms},start(){n.configure('Ваня');const s=sockets.at(-1);s.onopen();s.msg({type:'welcome',v:1,id:'self',nick:'Ваня #2',slot:1});return s}}};
test('real session, full snapshots, self/world isolation, remove on leave and idle',()=>{
  const h=harness(),s=h.start();assert.equal(h.n.slot,1);assert.equal(h.n.nick,'Ваня #2');assert.equal(h.n.status,'online');
  assert.deepEqual(s.sent[0],{type:'join',v:1,nick:'Ваня'});h.n.tick(state());
  s.msg({type:'snapshot',players:[actor('self'),actor(),actor('p'),actor('other',0,'highway')]});assert.deepEqual([...h.n.peers.keys()],['p']);
  s.msg({type:'snapshot',players:[]});assert.equal(h.n.peers.size,0);
  s.msg({type:'snapshot',players:[actor()]});h.n.tick(null);assert.equal(h.n.peers.size,0);assert.equal(s.sent.at(-1).type,'idle');
});
test('server outage purges peers, retries and rejoins; stale events cannot become online',()=>{
  const h=harness(),s=h.start();h.n.tick(state());s.msg({type:'snapshot',players:[actor()]});
  const late=s.onmessage;s.onclose({code:1006});assert.equal(h.n.status,'retry');assert.equal(h.n.peers.size,0);
  h.advance(2200);h.n.tick(state());const s2=h.sockets[1];assert(s2);s2.onopen();assert.equal(s2.sent[0].nick,'Ваня');
  late({data:JSON.stringify({type:'welcome',v:1,id:'stale',nick:'ghost'})});assert.equal(h.n.id,'');
  s2.msg({type:'welcome',v:1,id:'fresh',nick:'Ваня'});h.n.tick(state(77));assert.equal(s2.sent.at(-1).x,77);assert.equal(h.n.id,'fresh');
  h.n.close();h.advance(40000);h.n.tick(state());assert.equal(h.sockets.length,2);assert.equal(h.n.status,'off');
});
test('ordinary solo arrival unchanged and city grid staggers along real road at each landmark',()=>{
  for(const loc of ['mkad','rassvet-office','univermag']){
    const a=cityDepartureRun(loc),b=cityDepartureRun(loc,1);
    assert.equal(a.speed,0);assert.equal(b.speed,0);assert(Math.hypot(a.x-b.x,a.distance-b.distance)>6.7);
    assert(Math.hypot(a.x-b.x,a.distance-b.distance)<7.3);
    b.step(.02,new Set());assert.equal(b.impact,0);
  }
});
