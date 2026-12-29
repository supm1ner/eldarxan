import * as T from "three";
import { ground } from "./world";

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
      color+=lamp*bank*(.038*exp(-rail*1.6)+.49*exp(-rail*19.));
      float ceiling=smoothstep(3.2,3.8,y);
      color+=vec3(.026,.030,.037)*ceiling;
      float box=smoothstep(3.34,3.39,y)*(1.-smoothstep(4.09,4.14,y));
      float blinds=mix(.76,1.,smoothstep(.015,.04,abs(fract(bay*9.)-.5)));
      color+=lamp*bank*box*blinds*.47;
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
      float grain=.5+.5*sin(p.x*131.+sin(p.y*8.)*.7);
      float band=1.-smoothstep(.01,.013+ff,abs(d-3.52));
      vec3 slab=vec3(.030,.038,.049)*(1.-.24*seam);
      float wash=.07+.15*exp(-.071*d2);
      vec3 base=mix(slab,vec3(.053,.060,.071)*(.97+.03*grain),pod);
      // Broad softbox reflection on the sealed floor. No extra scene render.
      base+=wash*vec3(.12,.16,.22);
      base+=vec3(.065,.057,.046)*exp(-.2*(p.x+3.)*(p.x+3.)-.38*(p.y-3.)*(p.y-3.));
      base+=vec3(.16,.18,.21)*band*(.68+.32*cos(az*3.1));
      gl_FragColor=vec4(base,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`
  }));
  floor.rotation.x=-Math.PI/2;parent.add(floor);
  ground(parent,0,.1,6.6,4.4,0,.80);
  const key=new T.DirectionalLight(0xffe6d1,2.1);key.position.set(1.5,5,4);
  const rim=new T.DirectionalLight(0xc8ddf5,2.55);rim.position.set(-2.2,3,-4);
  parent.add(key,rim,new T.HemisphereLight(0xe4e9f4,0x64594e,.94));
}
