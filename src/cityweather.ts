import * as T from "three";
import { type Landmark } from "./citymap.ts";
export function cityWeather(parent:T.Object3D,software:boolean){
 let seed=29873;const rnd=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
 const g=new T.BufferGeometry(),data=new Float32Array((software?3700:6100)*3);
 for(let i=0;i<data.length;i++)data[i]=rnd();
 g.setAttribute("position",new T.BufferAttribute(data,3));
 const u={time:{value:0},distance:{value:0},height:{value:600},speed:{value:0},shelter:{value:new T.Vector4(10000,10000,0,1)}};
 const m=new T.ShaderMaterial({uniforms:u,transparent:true,depthWrite:false,
  vertexShader:`
    uniform float time,distance,height,speed;uniform vec4 shelter;
    varying float alpha;varying vec2 trail;varying float size;
    void main(){
      float r=fract(position.x*431.),r2=fract(position.y*739.),fall=.58+1.24*r;
      vec3 p=vec3(position.x*54.+time*.38+sin(time*.71+position.z*27.)*.31,
        mod(position.y*12.-time*fall,12.),position.z*106.+distance+sin(time*.6+position.x*35.)*.43);
      p.x=cameraPosition.x+mod(p.x-cameraPosition.x+27.,54.)-27.;
      p.z=cameraPosition.z+mod(p.z-cameraPosition.z+53.,106.)-53.;
      vec2 q=vec2(p.x,p.z-distance)-shelter.xy;
      float longitudinal=dot(q,shelter.zw),lateral=dot(q,vec2(-shelter.w,shelter.z));
      vec4 mv=viewMatrix*vec4(p,1.);float d=-mv.z;alpha=0.;trail=vec2(0.);size=1.;
      if((longitudinal>0.&&longitudinal<14.&&abs(lateral)<12.15&&p.y<4.25)||d<.64||d>92.){
        gl_Position=vec4(2.,2.,2.,1.);gl_PointSize=1.;return;
      }
      gl_Position=projectionMatrix*mv;
      float focal=height*.5*projectionMatrix[1][1];
      float diameter=clamp((.015+.023*r*r)*focal/d,.83,3.4);
      vec3 vel=(viewMatrix*vec4(.38,-fall,speed,0.)).xyz;
      vec2 v=focal*(vel.xy*d+mv.xy*vel.z)/(d*d)*.013;
      v*=min(1.,3.3/max(length(v),.01));
      gl_PointSize=clamp(diameter+length(v)+.55,1.,6.3);
      trail=vec2(v.x,-v.y)*.5/gl_PointSize;size=diameter*.49/gl_PointSize;
      alpha=(.26+.49*r2)*smoothstep(.7,2.1,d)*(1.-smoothstep(34.,92.,d));
    }`,
  fragmentShader:`
    varying float alpha,size;varying vec2 trail;
    void main(){vec2 p=gl_PointCoord-.5;float d=length(p-trail*clamp(dot(p,trail)/max(dot(trail,trail),.0001),-1.,1.));
      float a=(1.-smoothstep(size*.35,max(size,.091),d))*alpha;
      if(a<.012)discard;gl_FragColor=vec4(.73,.80,.9,a);}
  `});
 const points=new T.Points(g,m);points.frustumCulled=false;points.renderOrder=10;parent.add(points);
 return (dt:number,distance:number,speed:number,shelter?:Landmark)=>{
   u.time.value+=Math.max(0,dt);u.distance.value=distance;u.height.value=innerHeight*Math.min(devicePixelRatio,1.45);u.speed.value=Math.abs(speed);
   if(shelter)u.shelter.value.set(shelter.building.door.x,shelter.building.door.z,shelter.parking.direction.x,shelter.parking.direction.z);
   else u.shelter.value.set(10000,10000,0,1);
 };
}
