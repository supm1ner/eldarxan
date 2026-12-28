import * as T from "three";
import { ground } from "./world";

// Static studio. No traffic, precipitation or reflection pass while choosing a profile.
export function showroom(parent: T.Group) {
  const material = new T.ShaderMaterial({
    side: T.BackSide,
    vertexShader: `
    varying vec3 p;
    void main(){p=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}
  `,
    fragmentShader: `
    varying vec3 p;
    void main(){
      float a=atan(p.x,p.z);
      float y=p.y+3.;
      float rib=pow(.5+.5*cos(a*480.),6.);
      vec3 color=vec3(.025,.038,.06)*(.33+rib*.31);
      color+=vec3(.12,.22,.33)*exp(-abs(y-1.42)*.96)*(.6+.4*cos(a*8.));
      float tube=abs(y-1.75);
      float lit=smoothstep(.15,.19,abs(sin(a*6.)));
      color+=vec3(.38,.77,1.)*lit*(exp(-tube*2.7)*.29+1.6*exp(-tube*35.));
      color+=vec3(.23,.42,.49)*exp(-abs(y-.12)*12.);
      gl_FragColor=vec4(color,1.);
      #include <colorspace_fragment>
    }
  `,
  });
  const wall = new T.Mesh(
    new T.CylinderGeometry(21, 21, 14, 128, 1, true),
    material,
  );
  wall.position.y = 3;
  parent.add(wall);
  const floor = new T.Mesh(
    new T.CircleGeometry(22, 96),
    new T.ShaderMaterial({
      vertexShader: `varying vec2 p;
 void main(){p=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `varying vec2 p;
 void main(){
   float d=length(p);
   float ring=abs(d-3.54);
   float grain=fract(sin(dot(floor(p*220.),vec2(12.43,70.22)))*4375.1);
   vec3 base=vec3(.027,.043,.063)*(.76+grain*.25);
   base+=vec3(.055,.107,.18)*smoothstep(3.,16.,d);
   base+=vec3(.26,.64,.82)*(.45*exp(-ring*63.)+.032*exp(-ring*3.));
   base+=vec3(.065,.107,.15)*exp(-.26*length(p-vec2(-2.,4.)));
   gl_FragColor=vec4(base,1.);
   #include <colorspace_fragment>
 }`,
    }),
  );
  floor.rotation.x = -Math.PI / 2;
  parent.add(floor);
  ground(parent, 0, 0.1, 6.6, 4.4, 0, 0.88);
  ground(parent, -2.1, 1.1, 4, 3, 0x569bff, 0.31);
  const key = new T.DirectionalLight(0xfff1de, 2.1);
  key.position.set(1, 5, 4);
  const rim = new T.DirectionalLight(0x82cdff, 3.8);
  rim.position.set(-2, 3, -4);
  parent.add(key, rim, new T.HemisphereLight(0xffffff, 0x4c587a, 1.22));
}
