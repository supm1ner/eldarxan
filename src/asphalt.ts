import * as T from "three";

// Project the road lights into the wet surface in world space. A roughness
// texture breaks the reflections up without a second full render of the city.
export function asphaltMaterial(map: T.Texture) {
  const conditions = new T.Vector4();
  const material = new T.MeshBasicMaterial({ map });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.conditions = { value: conditions };
    shader.vertexShader =
      "varying vec3 roadPoint;\n" +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\nroadPoint=(modelMatrix*vec4(position,1.)).xyz;",
      );
    shader.fragmentShader =
      "varying vec3 roadPoint; uniform vec4 conditions;\n" +
      shader.fragmentShader.replace(
        "#include <map_fragment>",
        `
      #include <map_fragment>
      vec2 p=roadPoint.xz;
      float z=-p.y;
      float x=p.x-conditions.y;
      float ahead=max(0.,z-2.);
      float offset=conditions.x;
      float grit=texture2D(map,vec2(vMapUv.y*1.7,vMapUv.x*.24)).r;
      float broken=clamp(grit*12.,0.,1.);
      float lamp=mod(p.y-offset+12.,24.)-12.;
      float pool=exp(-.024*lamp*lamp);
      vec3 cold=vec3(.39,.55,.81);
      vec3 warm=vec3(1.,.51,.19);
      vec3 lit=diffuseColor.rgb*(cold*.53+pool*warm*1.24);
      // The white cut-off moves with the steering and widens in the distance.
      float dx=x-conditions.z*min(ahead,16.)*.029;
      float beam=exp(-pow(abs(dx)/(.95+ahead*.215),2.))*
          smoothstep(0.,2.,ahead)*(1.-smoothstep(8.,39.,ahead));
      lit+=beam*(vec3(.05,.074,.115)+diffuseColor.rgb*1.65);
      vec3 eye=cameraPosition-roadPoint;
      float wet=.28+broken*.86;
      for(int i=0;i<2;i++){
        float side=i==0?-1.:1.;
        float reflectionX=(side*6.-p.x)-eye.x*8.9/max(eye.y,.5);
        float reflectionZ=mod(p.y-eye.z*8.9/max(eye.y,.5)-offset+12.,24.)-12.;
        float spec=1./(1.+reflectionX*reflectionX*1.3+reflectionZ*reflectionZ*.09);
        lit+=warm*spec*wet*.94;
        float trace=x-side*.62;
        float streak=exp(-trace*trace*9./max(1.,p.y-1.))*smoothstep(2.,2.55,p.y)*exp(-max(0.,p.y-2.6)*.58);
        lit+=vec3(1.,.007,.014)*streak*wet*(.21+conditions.w*.64);
      }
      diffuseColor.rgb=lit;
      `,
      );
  };
  return { material, conditions };
}
