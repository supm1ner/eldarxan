import * as T from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

// Keep foreground pillars out of the optical path when portrait/zoom places
// the viewing camera outside the circular wall. The far ring stays physical.
export function showroomPostMask(cameraX:number,cameraZ:number){
  if(Math.hypot(cameraX,cameraZ)<18)return 0xffff;
  let mask=0;for(let i=0;i<16;i++){
    const a=2*Math.PI*i/16;
    if(cameraX*Math.sin(a)+cameraZ*Math.cos(a)<=0)mask|=1<<i;
  }return mask;
}

// A quiet automotive photography stage: continuous cyclorama, charcoal panels,
// high rectangular softboxes and an inlaid turntable, drawn in two opaque calls.
export function showroom(parent: T.Group) {
  const material = new T.ShaderMaterial({
    side:T.BackSide,
    vertexShader:`varying vec3 p;
      void main(){p=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`
    varying vec3 p;
    void main(){
      float a=atan(p.x,p.z), y=p.y+3., bay=fract(a*2.54648+.5);
      float vane=.5+.5*cos(a*672.);
      float lod=1.-smoothstep(.24,1.6,fwidth(a)*672.);
      float rib=mix(.47,vane*vane,lod);
      float reveal=smoothstep(.004,.020,min(bay,1.-bay));
      float wash=exp(-abs(y-2.6)*.57);
      vec3 color=mix(vec3(.015,.020,.027),vec3(.044,.053,.065),rib*.32+wash*.38);
      color*=.72+.28*reveal;
      // Wall washers are visible in their own banks; the darkness between
      // banks helps read the paint profile instead of making one neon ring.
      float bank=smoothstep(.075,.13,bay)*(1.-smoothstep(.84,.9,bay));
      float cool=.5+.5*cos(a*3.);
      vec3 lamp=mix(vec3(.98,.80,.62),vec3(.77,.87,1.),cool);
      float rail=abs(y-1.6);
      color+=lamp*bank*(.047*exp(-rail*1.6)+.29*exp(-rail*23.));
      float ceiling=smoothstep(3.2,3.8,y);
      color+=vec3(.026,.030,.037)*ceiling;
      float box=smoothstep(3.34,3.39,y)*(1.-smoothstep(4.09,4.14,y));
      float blinds=mix(.76,1.,smoothstep(.015,.04,abs(fract(bay*9.)-.5)));
      color+=lamp*bank*box*blinds*.27;
      color+=vec3(.008,.010,.014)*exp(-abs(y-.32)*9.);
      gl_FragColor=vec4(color,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`
  });
  const wall=new T.Mesh(new T.CylinderGeometry(21,21,14,96,1,true),material);
  wall.position.y=3;parent.add(wall);
  const floor=new T.Mesh(new T.CircleGeometry(22,96),new T.ShaderMaterial({
    vertexShader:`varying vec2 p;
      void main(){p=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`
    varying vec2 p;
    void main(){
      float d=length(p),az=atan(p.y,p.x),ff=max(.002,fwidth(d));
      vec2 uv=p/2.5;
      vec2 seams=abs(fract(uv+.5)-.5)/max(fwidth(uv),vec2(.0001));
      float seam=1.-smoothstep(.1,1.20,min(seams.x,seams.y));
      float d2=dot(p,p);float pod=1.-smoothstep(3.48,3.55,d);
      float grain=.5+.25*sin(p.x*75.+cos(p.y*47.)*.9)+.25*sin(p.y*87.+p.x*39.);
      grain=mix(grain,.5,smoothstep(.35,1.3,length(fwidth(p))*60.));
      float radialJoint=1.-smoothstep(.007,.009+ff,abs(d-3.49));
      float swept=.5+.5*cos(d*19.+sin(az*5.)*.4);
      float band=1.-smoothstep(.01,.013+ff,abs(d-3.52));
      vec3 slab=vec3(.024,.031,.040)*(1.-.35*seam)*(.96+.09*grain);
      float wash=.07+.15*exp(-.071*d2);
      vec3 base=mix(slab,vec3(.037,.045,.055)*(.91+.10*grain+.03*swept),pod);
      // Broad softbox reflection on the sealed floor. No extra scene render.
      base+=wash*vec3(.12,.16,.22);
      base+=vec3(.065,.057,.046)*exp(-.2*(p.x+3.)*(p.x+3.)-.38*(p.y-3.)*(p.y-3.));
      base*=1.-.59*radialJoint;
      base+=vec3(.12,.14,.17)*band*(.57+.43*cos(az*3.1));
      float seamsInside=1.-smoothstep(.012,.012+ff,abs(abs(p.x)-2.5))*pod;
      base*=.88+.12*seamsInside;
      gl_FragColor=vec4(base,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`
  }));
  floor.rotation.x=-Math.PI/2;parent.add(floor);
  // Model real silhouettes in front of the backdrop. Ten heavy structural
  // columns, a recessed kicker and crisp upper washer mullions. Batches do
  // not grow per frame or with viewport size.
  const posts=new T.InstancedMesh(new RoundedBoxGeometry(.64,5.25,.78,2,.08),
    new T.MeshPhongMaterial({color:0x242a31,shininess:13,specular:0x313a43}),16);
  const kick=new T.InstancedMesh(new T.BoxGeometry(.78,.20,.89),
    new T.MeshPhongMaterial({color:0x313b43,shininess:22}),16);
  const dummy=new T.Object3D();posts.frustumCulled=kick.frustumCulled=false;
  let lastMask=-1;
  function updateDecor(cameraX:number,cameraZ:number){
    const mask=showroomPostMask(cameraX,cameraZ);if(mask===lastMask)return;lastMask=mask;
    let n=0;for(let i=0;i<16;i++){
      if(!(mask&(1<<i)))continue;
      const a=2*Math.PI*i/16;dummy.rotation.y=a;
      dummy.position.set(20.37*Math.sin(a),2.625,20.37*Math.cos(a));dummy.updateMatrix();posts.setMatrixAt(n,dummy.matrix);
      dummy.position.y=.10;dummy.updateMatrix();kick.setMatrixAt(n,dummy.matrix);n++;
    }
    posts.count=kick.count=n;posts.instanceMatrix.needsUpdate=kick.instanceMatrix.needsUpdate=true;
  }
  updateDecor(0,0);
  parent.add(posts,kick);
  const key=new T.DirectionalLight(0xffead8,2.42);key.position.set(1.5,5,4);
  const rim=new T.DirectionalLight(0xb7d8ff,1.85);rim.position.set(-2.2,3,-4.5);
  parent.add(key,rim,new T.HemisphereLight(0xe6edf8,0x62584f,.72));
  return updateDecor;
}
