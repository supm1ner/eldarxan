import * as T from "three";
import { cafeOffset } from "./route.ts";

let seed = 777;
const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

// Sixteen floors per atlas, with individually illuminated rooms and blinds.
function facade(kind: number, software: boolean) {
  const c = document.createElement("canvas");
  // Render the same facade design at half resolution on CPU renderers.
  const scale = software ? .5 : 1;
  c.width = 1024*scale;
  c.height = 2048*scale;
  const ctx = c.getContext("2d")!;
  ctx.scale(scale, scale);
  const rect = (color: string, x: number, y: number, w: number, h: number) => {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
  };
  rect(["#34394b", "#202c45", "#112239"][kind], 0, 0, 1024, 2048);
  const width = kind === 2 ? 64 : 128;
  for (let y = 0; y < 2048; y += 128) {
    const rowLit = random();
    for (let x = 0; x < 1024; x += width) {
      const on = random() < (kind === 2 ? rowLit * 0.72 : 0.38);
      const inset = kind === 2 ? 3 : 21;
      const w = width - 2 * inset;
      const tint = ["#ffaf5e", "#ffda94", "#ffdeb1", "#acdaff", "#89b4ea"][
        Math.floor(random() * 5)
      ];
      rect("#10172c", x + inset - 3, y + 12, w + 6, 91);
      const gradient = ctx.createLinearGradient(x, y, x, y + 100);
      gradient.addColorStop(0, on ? tint : "#334566");
      gradient.addColorStop(1, on ? tint + "63" : "#0b1326");
      ctx.fillStyle = gradient;
      ctx.fillRect(x + inset, y + 16, w, 82);
      if (on) {
        rect("#0b152248", x + inset, y + 16, w * random(), 82);
        rect("#111a2aba", x + inset, y + 16, w, random() * 36);
        if (random() > 0.6) rect("#fff4d7", x + inset + 6, y + 28, w * 0.6, 5);
        if (random() > 0.5) rect("#19172280", x + inset, y + 72, w * 0.48, 26);
      }
      rect("#111930", x + width / 2, y + 15, 4, 84);
      rect("#77839a", x + inset - 2, y + 101, w + 4, 3);
      rect("#131927", x, y + 121, width, 6);
      rect("#12182d80", x, y, 4, 128);
    }
  }
  const map = new T.CanvasTexture(c);
  map.wrapS = map.wrapT = T.RepeatWrapping;
  map.anisotropy = 4;
  map.colorSpace = T.SRGBColorSpace;
  // Separate lit interiors from concrete, mullions and cool reflective glass.
  if (software) return new T.MeshBasicMaterial({ map });
  const mat = new T.MeshStandardMaterial({
    map,
    roughness: 0.48,
    metalness: 0.22,
    emissiveMap: map,
    emissive: 0xffffff,
  });
  mat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <emissivemap_fragment>",
      `
      #include <emissivemap_fragment>
      float lit=smoothstep(.15,.46,max(totalEmissiveRadiance.r,totalEmissiveRadiance.b));
      totalEmissiveRadiance*=lit*1.55;
      diffuseColor.rgb*=.49-lit*.34;
    `,
    );
  };
  return mat;
}

export function* winterStages(
  scene: T.Scene,
  garage: T.Group,
  road: T.Group,
  kit: T.Group,
  software: boolean,
) {
  const faces: T.Material[] = [];
  for (const kind of [0,1,2]) { faces.push(facade(kind,software)); yield; }
  const snow = new T.MeshBasicMaterial({
    color: 0x566e90,
    vertexColors: true,
    side: T.DoubleSide,
  });
  const trim = new T.MeshStandardMaterial({
    color: 0x7787a7,
    vertexColors: true,
    roughness: 0.72,
  });
  const blocks: T.Group[] = [];
  function build(parent: T.Group, driving: boolean) {
    const matrices = new Map<string, T.Matrix4[]>();
    function add(
      name: string,
      x: number,
      y: number,
      z: number,
      w: number,
      h: number,
      d: number,
      angle = 0,
    ) {
      const o = new T.Object3D();
      o.position.set(x, y, z);
      o.scale.set(w, h, d);
      o.rotation.y = angle;
      o.updateMatrix();
      if (!matrices.has(name)) matrices.set(name, []);
      matrices.get(name)!.push(o.matrix);
    }
    function tower(
      kind: number,
      x: number,
      y: number,
      z: number,
      w: number,
      h: number,
      d: number,
      angle: number,
    ) {
      for (const name of ["Facade", "Roof"])
        add(name + kind, x, y, z, w, h, d, angle);
    }
    if (driving) {
      for (const s of [-1, 1]) {
        for (let i = 0; i < 4; i++) {
          // Keep the eastern cut clear for the tapering service lanes and café.
          // New continuous rounded road banks are provided by highwayFurniture.
          for (let j = 0; j < 4; j++) {
            const k = 0.74 + 0.65 * random();
            add(
              "Spruce",
              s * ((s>0 ? 34 : 11) + random()*5),
              -0.18,
              10 - i * 24 - j * 6,
              k,
              k,
              k,
              random() * 6,
            );
          }
        }
        for (let i = 0; i < 3; i++) {
          const kind = Math.floor(random() * 3);
          tower(
            kind,
            s * ((s>0 ? 56 : 34) + random()*9),
            -8,
            6 - i * 32,
            1,
            0.68 + random() * 0.45,
            1.04,
            random() * 0.32 - 0.16,
          );
          tower(
            (kind + 1) % 3,
            s * (66 + random() * 11),
            -5,
            -i * 32,
            1.3,
            1 + random() * 0.67,
            1.26,
            0.12,
          );
        }
      }
    } else {
      add("Bank", 0, 0, 24, 1, 1.3, 1, Math.PI / 2);
      for (const s of [-1, 1]) {
        for (let i = 0; i < 6; i++) {
          const scale = 0.54 + random() * 0.66;
          add(
            "Spruce",
            s * (34 + random() * 2),
            -0.46,
            20 - i * 12,
            scale,
            scale,
            scale,
            random() * 6,
          );
        }
        add("Bank", s * 32, 0, -3, 0.97, 1.33, 1);
      }
      for (let j = 0; j < 7; j++) {
        for (const side of [-1, 1])
          tower(
            j % 3,
            side * 56,
            -5,
            j * 32 - 100,
            1,
            0.6 + random() * 0.55,
            1,
            0.15,
          );
        tower(
          (j + 2) % 3,
          j * 31 - 93,
          -7,
          68,
          1,
          0.56 + random() * 0.4,
          1,
          0.07,
        );
        if (j !== 3)
          tower(
            (j + 1) % 3,
            j * 31 - 93,
            -6,
            -82,
            1,
            0.55 + random() * 0.5,
            1,
            0.06,
          );
      }
      for (let i = -5; i <= 5; i++) {
        const k = (i + 6) % 3;
        tower(
          k,
          i * 29,
          -20,
          -140 - random() * 18,
          1,
          0.42 + random() * 0.27,
          1,
          0.42,
        );
        if (i !== 0 && i !== 2)
          tower(
            (k + 1) % 3,
            i * 36 + 6,
            -30,
            -203,
            1.2,
            0.89 + random() * 0.47,
            1.1,
            -0.28,
          );
      }
    }
    for (const [name, transforms] of matrices) {
      const source = kit.getObjectByName(name) as T.Mesh;
      const mat = name.startsWith("Facade")
        ? faces[Number(name.at(-1))]
        : name.startsWith("Roof")
          ? trim
          : snow;
      const mesh = new T.InstancedMesh(source.geometry, mat, transforms.length);
      transforms.forEach((v, i) => mesh.setMatrixAt(i, v));
      parent.add(mesh);
    }
  }
  build(garage, false); yield;
  for (let i = 0; i < 6; i++) {
    const block = new T.Group();
    build(block, true);
    blocks.push(block);
    road.add(block); yield;
  }
  // Stable world-volume snowfall, not a layer of screen-facing white blobs.
  // Seeded position/depth, independent fall speeds, a gentle crosswind and a
  // short camera-relative exposure trail. One GPU draw; no per-frame CPU loops.
  const particles = new T.BufferGeometry();
  const coords = new Float32Array((software ? 3800 : 6400)*3);
  for(let i=0;i<coords.length;i++)coords[i]=random();
  particles.setAttribute("position",new T.BufferAttribute(coords,3));
  const uniforms={
    time:{value:0},offset:{value:0},speed:{value:0},height:{value:0},
    shelterZ:{value:0},pixelRatio:{value:1}
  };
  const shader=new T.ShaderMaterial({
    uniforms,transparent:true,depthWrite:false,
    vertexShader:`
      uniform float time,offset,speed,height,shelterZ,pixelRatio;
      varying float alpha,shape;varying vec2 streak;varying vec3 tint;
      void main(){
        float r=fract(position.x*431.),r2=fract(position.y*719.);
        float fall=.65+1.25*r;
        float wx=.23+.38*r2, drift=sin(time*.73+position.z*31.)*.41;
        vec3 p=vec3(position.x*52.+time*wx+drift,
          mod(position.y*12.-time*fall,12.),
          position.z*106.+offset+sin(time*.5+position.x*34.)*.53);
        p.x=cameraPosition.x+mod(p.x-cameraPosition.x+26.,52.)-26.;
        p.z=cameraPosition.z+mod(p.z-cameraPosition.z+53.,106.)-53.;
        // No heavy reflected-camera pass and no flakes in the solid café roof.
        alpha=0.;shape=1.;streak=vec2(0.);tint=vec3(.75,.82,.90);
        if(cameraPosition.y<-.065||
          (p.x>21.92&&p.x<30.1&&abs(p.z-shelterZ)<4.24&&p.y<3.84)){
          gl_Position=vec4(2.,2.,2.,1.);gl_PointSize=1.;return;
        }
        vec4 mv=viewMatrix*vec4(p,1.);
        float dist=-mv.z;
        if(dist<.65||dist>93.){
          gl_Position=vec4(2.,2.,2.,1.);gl_PointSize=1.;return;
        }
        gl_Position=projectionMatrix*mv;
        float focal=height*.5*projectionMatrix[1][1];
        float rawDiameter=(.015+.023*pow(r,2.3))*focal/max(.7,dist);
        float diameter=clamp(rawDiameter,.88*pixelRatio,3.35*pixelRatio);
        // Exposure vector from perspective projection of a flake's physical velocity.
        // Cap apparent trail to avoid arrows/sparks at racing speed.
        vec3 vel=(viewMatrix*vec4(wx,-fall,speed,0.)).xyz;
        vec2 pixVel=focal*(vel.xy*dist+mv.xy*vel.z)/(dist*dist);
        vec2 trail=pixVel*.016;
        float lengthTrail=length(trail), maxTrail=mix(1.65,4.55,smoothstep(2.,36.,speed))*pixelRatio;
        trail*=min(1.,maxTrail/max(.01,lengthTrail));
        float extent=diameter+length(trail)+pixelRatio*.48;
        gl_PointSize=clamp(extent,1.,6.6*pixelRatio);
        streak=vec2(trail.x,-trail.y)*.5/max(gl_PointSize,1.);
        shape=diameter*.49/max(gl_PointSize,1.);
        float nightFog=1.-smoothstep(36.,92.,dist);
        float subpixel=clamp(rawDiameter/(.65*pixelRatio) ,.58,1.);
        float lamp=exp(-pow((mod(p.z-offset+12.,24.)-12.)/4.1,2.))*exp(-pow((p.y-5.)/7.,2.));
        float nearFade=smoothstep(.7,2.1,dist);
        alpha=(.36+.56*r2)*nightFog*nearFade*subpixel*(.74+.26*lamp);
        tint=mix(vec3(.68,.81,.94),vec3(.98,.875,.70),lamp*.48);
      }`,
    fragmentShader:`
      varying float alpha,shape;varying vec2 streak;varying vec3 tint;
      void main(){
        vec2 p=gl_PointCoord-.5;
        float d=length(p-streak*clamp(dot(p,streak)/max(dot(streak,streak),.0001),-1.,1.));
        float a=(1.-smoothstep(shape*.39,max(shape,.095),d))*alpha;
        if(a<.012)discard;
        gl_FragColor=vec4(tint,a);
      }`
  });
  const flakes = new T.Points(particles, shader);
  flakes.frustumCulled = false;
  flakes.renderOrder = 10;
  flakes.layers.set(0);
  scene.add(flakes);
  return (dt: number, distance: number, speed: number) => {
    blocks.forEach((group,i)=>{
      group.position.z=(((distance + i*96) % 576 + 576) % 576)-240;
      // Buildings are already deep in the fog before this cutoff. Avoid
      // drawing extra rows of towers just to support the rear view on CPUs.
      group.visible=Math.abs(group.position.z-40)<(software?220:300);
    });
    uniforms.time.value += dt;
    uniforms.height.value = innerHeight*Math.min(devicePixelRatio,1.65);
    uniforms.pixelRatio.value=Math.min(devicePixelRatio,1.45);
    uniforms.speed.value = speed;
    uniforms.offset.value = distance % 106;
    uniforms.shelterZ.value=cafeOffset(distance);
  };
}
