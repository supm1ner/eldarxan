// A driver-space rig: dimensions in metres. The car's nose points along +Z.
import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export function cabin() {
  const root = new T.Group();
  root.name = 'Driver cockpit';
  const trim = new T.MeshPhongMaterial({color:0x22282e,shininess:15});
  const leather = new T.MeshPhongMaterial({color:0x111820,specular:0x37424c,shininess:21});
  const alloy = new T.MeshPhongMaterial({color:0x8a969e,shininess:60});
  const black = new T.MeshBasicMaterial({color:0x060d14});
  const glow = new T.MeshBasicMaterial({color:0x84e0eb});
  const hood = new T.MeshPhongMaterial({color:0x8c213e, specular:0x8a9bae, shininess:70});
  const bounds = (parent:T.Object3D, material:T.Material, x:number,y:number,z:number,w:number,h:number,d:number)=>{
    const m=new T.Mesh(new RoundedBoxGeometry(w,h,d,2,Math.min(w,h,d)*.23),material);m.position.set(x,y,z); parent.add(m); return m;
  };
  function beam(x:number,y:number,z:number,u:number,v:number,w:number, width:number, depth:number, mat:T.Material) {
    const a=new T.Vector3(x,y,z), b=new T.Vector3(u,v,w);
    const m=new T.Mesh(new RoundedBoxGeometry(width,a.distanceTo(b),depth,2,Math.min(width,depth)*.32),mat);
    m.position.addVectors(a,b).multiplyScalar(.5);
    m.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),b.sub(a).normalize()); root.add(m); return m;
  }
  // Dashboard, upholstered lip, curved metal grille and centre air outlets.
  bounds(root,leather,0,.790,.64,1.75,.215,.50).rotation.x=-.11;
  bounds(root,trim,0,.886,.66,1.73,.054,.48).rotation.x=-.09;
  bounds(root,alloy,0,.800,.397,1.62,.008,.012);
  bounds(root,trim,0,.836,.409,1.61,.008,.013);
  bounds(root,black,-.26,.86,.395,.56,.056,.038);
  for(let i=0;i<3;i++) bounds(root,trim,-.26,.841+i*.015,.372,.55,.004,.011);
  bounds(root,trim,.385,.933,.616,.62,.181,.162).rotation.x=-.14;
  // Bonnet visible between the pillars: raised character lines taper toward the nose.
  const geo=new T.BufferGeometry();
  const cross=[[.88,.88,.83],[.84,.845,1.12],[.81,.75,1.78],[.76,.64,2.15]];
  const arr:number[]=[]; const idx:number[]=[];
  for(let row=0;row<cross.length;row++){
    const [width,h,z]=cross[row];
    for(const t of [-1,-.64,-.55,0,.55,.64,1]) arr.push(t*width,h+(Math.abs(t)===.64?.025:0)-.028*Math.abs(t),z);
    if(row) for(let i=0;i<6;i++){const a=(row-1)*7+i;idx.push(a,a+7,a+1,a+1,a+7,a+8);}
  }
  geo.setAttribute('position',new T.Float32BufferAttribute(arr,3)); geo.setIndex(idx);geo.computeVertexNormals();
  const hoodMesh=new T.Mesh(geo,hood);root.add(hoodMesh);
  // Two parked wiper blades are visible just beyond the dashboard.
  for(const s of [-1,1]){
    beam(.29*s,.947,.78,.28*s-.24,.932,.82,.009,.013,leather);
    beam(.28*s-.32,.93,.819,.28*s+.08,.943,.80,.009,.014,black);
  }
  for(const s of [-1,1]){
    beam(.86*s,.91,.88,.67*s,1.48,-.07,.031,.042,leather);
    bounds(root,trim,.85*s,.73,.14,.09,.25,.68);
    const mc=bounds(root,trim,.987*s,.95,.51,.21,.112,.1);mc.rotation.y=-s*.21;
    const mirr=bounds(root,new T.MeshPhongMaterial({color:0x496674,specular:0x79929d,shininess:80}),
      .99*s,.955,.454,.17,.076,.012);mirr.rotation.y=-s*.21;
  }
  // Low-profile rearview mirror, stalk and steering hub.
  bounds(root,trim,0,1.396,.57,.014,.09,.019);
  const mirror=bounds(root,black,0,1.372,.55,.204,.057,.027);mirror.rotation.y=-.06;
  // Glazed reflection sheen, not a simulated image of traffic.
  const glass=new T.ShaderMaterial({
    vertexShader:'varying vec2 p;void main(){p=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:`varying vec2 p;
      void main(){float band=exp(-pow((p.y-.67)*9.,2.));
        vec3 color=mix(vec3(.034,.064,.092),vec3(.14,.25,.33),smoothstep(.0,1.,p.y));
        color+=vec3(.15,.23,.28)*band*(.56+.44*cos((p.x+.2)*3.15));
        gl_FragColor=vec4(color,1.); #include <colorspace_fragment>
      }`.replace(' #include','\n#include')
  });
  const reflective=new T.Mesh(new T.PlaneGeometry(.181,.041),glass);reflective.position.set(0,1.372,.535);reflective.rotation.y=Math.PI-.06;root.add(reflective);
  const wheel=new T.Group(); wheel.position.set(.385,.844,.32);wheel.rotation.x=-.29;root.add(wheel);
  const spinning=new T.Group();wheel.add(spinning);
  spinning.add(new T.Mesh(new T.TorusGeometry(.169,.016,7,40),leather));
  for(const s of [-1,1])bounds(spinning,trim,.107*s,0,0,.105,.029,.018).rotation.z=.16*s;
  bounds(spinning,alloy,0,-.101,0,.021,.087,.016);
  const hub=new T.Mesh(new T.CapsuleGeometry(.042,.047,3,8),leather);hub.rotation.z=Math.PI/2;spinning.add(hub);
  const centerMark=bounds(spinning,glow,0,.169,-.002,.012,.019,.024);

  let surface:HTMLCanvasElement|null=null,tex:T.CanvasTexture|null=null,lastSpeed=-1;
  const cluster=new T.MeshBasicMaterial({color:0xffffff});
  if(typeof document!=='undefined'){
    surface=document.createElement('canvas');surface.width=512;surface.height=156;
    tex=new T.CanvasTexture(surface);tex.colorSpace=T.SRGBColorSpace;tex.generateMipmaps=false;tex.minFilter=T.LinearFilter;
    cluster.map=tex;
  } else cluster.color.set(0x20343d);
  const panel=new T.Mesh(new T.PlaneGeometry(.569,.169),cluster);
  panel.position.set(.385,.953,.500);panel.rotation.set(0,Math.PI,0);root.add(panel);
  function instruments(kmh:number){
    if(!surface||kmh===lastSpeed)return;lastSpeed=kmh;
    const c=surface.getContext('2d');if(!c)return;
    const grad=c.createLinearGradient(0,0,0,156);grad.addColorStop(0,'#162833');grad.addColorStop(1,'#050a0f');
    c.fillStyle=grad;c.fillRect(0,0,512,156);
    const start=Math.PI*.77,sweep=Math.PI*1.46;
    for(const [x,ratio] of [[86,Math.min(kmh/220,1)],[426,Math.min(.15+(kmh%42)/59,.95)]]){
      c.lineWidth=8;c.strokeStyle='#34434d';c.beginPath();c.arc(x,86,55,start,start+sweep);c.stroke();
      c.strokeStyle=x>300?'#ffa87e':'#83dbed';c.beginPath();c.arc(x,86,55,start,start+sweep*ratio);c.stroke();
      for(let i=0;i<19;i++){
        const a=start+sweep*i/18;c.lineWidth=i%3===0?2.6:1;c.strokeStyle='#9eabb5';c.beginPath();
        c.moveTo(x+(i%3===0?39:42)*Math.cos(a),86+(i%3===0?39:42)*Math.sin(a));
        c.lineTo(x+47*Math.cos(a),86+47*Math.sin(a));c.stroke();
      }
      const a=start+sweep*ratio;c.strokeStyle='#f1f7f9';c.lineWidth=3;c.beginPath();c.moveTo(x,86);c.lineTo(x+39*Math.cos(a),86+39*Math.sin(a));c.stroke();
    }
    c.textAlign='center';c.fillStyle='#edf7fa';c.font='600 70px sans-serif';c.fillText(String(kmh),256,88);
    c.font='17px sans-serif';c.fillStyle='#90b1c0';c.fillText('КМ/Ч',256,117);
    c.fillStyle='#b1c5cb';c.font='11px monospace';c.fillText('СКОРОСТЬ',86,138);c.fillText('×1000 ОБ/МИН',426,138);
    tex!.needsUpdate=true;
  }
  // Transparent windshield: frost gathers at the gasket, not across the driver's sightline.
  const ice=new T.ShaderMaterial({
    transparent:true,depthWrite:false,side:T.DoubleSide,
    uniforms:{level:{value:0}},
    vertexShader:'varying vec2 coord; void main(){coord=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:`varying vec2 coord;uniform float level;
      float hash(vec2 p){return fract(sin(dot(p,vec2(71.1,183.3)))*4375.38);}
      void main(){vec2 u=coord;float border=min(min(u.x,1.-u.x),min(u.y,1.-u.y));
        float cell=hash(floor(u*vec2(125.,70.)));float w=.005+level*(.043+.056*cell);
        float fr=(1.-smoothstep(w*.13,w,border))*(.18+.65*cell)*level;
        gl_FragColor=vec4(.71,.83,.90,fr);
        #include <colorspace_fragment>
      }`
  });
  const frost=new T.Mesh(new T.PlaneGeometry(1.68,.715),ice);
  frost.rotation.x=-.96;frost.position.set(0,1.19,.57);root.add(frost);
  root.visible=false;
  let tick=1;
  const update=(dt:number,speed:number,steer:number,snow:number)=>{
    spinning.rotation.z=steer*3.35;centerMark.visible=true;
    tick+=dt;if(tick>.1){instruments(Math.max(0,Math.round(Math.abs(speed)*3.6)));tick=0;}
    ice.uniforms.level.value=snow;frost.visible=snow>.012;
  };
  return {root,hood,hoodMesh,update};
}
