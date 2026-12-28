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
          if(s<0) add("Bank", -8.65, 0.003, -i * 24, 0.69, 1.04, 1);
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
  const particles = new T.BufferGeometry();
  const coords = new Float32Array((software ? 2200 : 6400) * 3);
  for (let i = 0; i < coords.length; i++) coords[i] = random();
  particles.setAttribute("position", new T.BufferAttribute(coords, 3));
  const uniforms = {
    time: { value: 0 },
    offset: { value: 0 },
    speed: { value: 0 },
    height: { value: 0 },
    shelterZ: { value: 0 },
  };
  const shader = new T.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    vertexShader: `
    uniform float time, offset, speed, height, shelterZ;
    varying float alpha;
    void main(){
      float r=fract(position.x*431.);
      vec3 p=vec3(fract(position.x+time*.015)*36.-18.+sin(time+position.z*44.)*.32,
        fract(position.y-time*(.072+.09*r))*14.,
        -1.-fract(position.z-offset/55.)*55.);

      p.x=cameraPosition.x+mod(p.x-cameraPosition.x+18.,36.)-18.;
      p.z=cameraPosition.z+mod(p.z-cameraPosition.z+27.5,55.)-27.5;
      vec4 mv=viewMatrix*vec4(p,1.);
      gl_Position=projectionMatrix*mv;
      gl_PointSize=clamp(height*(.016+.04*r)/max(1.,-mv.z),1.2,10.);
      // An actual shelter volume, not a camera toggle: the snow remains
      // visible through the café windows, but no particles spawn indoors.
      if (p.x>21.92 && p.x<30.1 && abs(p.z-shelterZ)<4.24 && p.y<3.84) {
        gl_Position=vec4(2.,2.,2.,1.); gl_PointSize=1.; alpha=0.;return;
      }
      alpha=(.35+.64*r)*smoothstep(1.,4.,-mv.z)*(1.-smoothstep(20.,55.,-mv.z))*(1.-speed*.003);
    }`,
    fragmentShader: `
    varying float alpha;
    void main(){
      float d=distance(gl_PointCoord,vec2(.5));
      gl_FragColor=vec4(.9,.95,1.,alpha*(1.-smoothstep(.06,.5,d)));
    }`,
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
    uniforms.height.value = innerHeight * Math.min(devicePixelRatio, 1.65);
    uniforms.speed.value = speed;
    uniforms.offset.value = distance % 55;
    uniforms.shelterZ.value=cafeOffset(distance);
  };
}
