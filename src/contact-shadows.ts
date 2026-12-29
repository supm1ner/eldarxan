// One batched local contact shadow for the whole traffic pool. The projected
// silhouette comes from the nearest existing street light. Four short tyre
// patches stay under the wheels even when the suspension pitches/rolls;
// neither the road/collision model nor a transparent moving decal is rotated
// with body roll. This is intentionally a bounded local occlusion approximation,
// not an expensive global shadow-map pass.
import * as T from 'three';
export type Footprint = {halfWidth:number;halfLength:number;track:number;axle:number;roof:number};
export function footprint(id:string):Footprint{
  if(id==='civic')return {halfWidth:.88,halfLength:2.05,track:.695,axle:1.28,roof:1.39};
  if(id==='van')return {halfWidth:1.01,halfLength:2.47,track:.89,axle:1.485,roof:2.08};
  if(id==='wagon')return {halfWidth:.97,halfLength:2.38,track:.844,axle:1.43,roof:1.65};
  if(id==='sedan')return {halfWidth:.96,halfLength:2.29,track:.844,axle:1.395,roof:1.48};
  return {halfWidth:.94,halfLength:2.36,track:.81,axle:1.425,roof:1.45};
}
// Light offset in actor-space; shape is limited to the local draw footprint
// (avoid metre-wide shadows running through walls from a distant light).
export function projectShadow(actor:{x:number,z:number,yaw:number},light:{x:number,y:number,z:number},roof:number) {
  const scale=Math.min(.20,Math.max(0,roof*.61/Math.max(2,light.y)));
  const x=(actor.x-light.x)*scale,z=(actor.z-light.z)*scale;
  const len=Math.hypot(x,z),limit=len>1.3?1.3/len:1,c=Math.cos(actor.yaw),s=Math.sin(actor.yaw);
  return {x:(x*c-z*s)*limit,z:(x*s+z*c)*limit};
}
type Actor = {root:T.Object3D;spec:Footprint;rear:number};

export function contactShadows(scene:T.Scene, maxCars:number){
  const halfX=2.65,halfZ=4.2;
  const geom=new T.PlaneGeometry(halfX*2,halfZ*2).rotateX(-Math.PI/2);
  const contact=new T.InstancedBufferAttribute(new Float32Array(maxCars*4),4).setUsage(T.DynamicDrawUsage);
  const lightOffset=new T.InstancedBufferAttribute(new Float32Array(maxCars*4),4).setUsage(T.DynamicDrawUsage);
  geom.setAttribute('contact',contact);geom.setAttribute('lightOffset',lightOffset);
  const mat=new T.ShaderMaterial({
    transparent:true,depthWrite:false,
    vertexShader:`
      attribute vec4 contact,lightOffset;
      varying vec2 localXZ;varying vec4 shape,spill;
      void main(){
        localXZ=position.xz;shape=contact;spill=lightOffset;
        gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec2 localXZ;varying vec4 shape,spill;
      float roundedBox(vec2 p,vec2 b,float radius){
        vec2 q=abs(p)-(b-vec2(radius));return length(max(q,0.))+min(max(q.x,q.y),0.)-radius;
      }
      void main(){
        vec2 p=localXZ;
        float under=1.-smoothstep(-.075,.20,roundedBox(p,shape.xy*.88,.24));
        vec2 tire=abs(p)-shape.zw;
        float contact=exp(-dot(tire*vec2(4.5,2.8),tire*vec2(4.5,2.8)));
        float broad=1.-smoothstep(-.15,.85,roundedBox(p,shape.xy*.93,.37));
        float projectedShadow=1.-smoothstep(-.13,.37,roundedBox(p-spill.xy,shape.xy*.92,.29));
        float dark=min(.93,.22*broad+.52*under+.22*projectedShadow*spill.z+.48*contact);
        // Tail optics tint the road only behind the bumper. The cast shadow
        // does not acquire a red halo on side panels or snow banks.
        float rear=-p.y-shape.y+.08;
        float wet=(.76+.24*cos(p.x*24.+p.y*9.));
        float faded=smoothstep(-.16,.45,rear)*(1.-smoothstep(.75,1.76,rear));
        float delta=(abs(p.x)-shape.x*.68)/(.27+max(rear,0.)*.29);
        float spread=exp(-delta*delta);
        float red=faded*spread*wet*spill.w*(.14+.09*exp(-max(0.,rear)*2.));
        float alpha=dark+red*(1.-dark);
        if(alpha<.005)discard;
        gl_FragColor=vec4((vec3(.0019,.0022,.0030)*dark+vec3(.62,.010,.018)*red*(1.-dark))/alpha,alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  const mesh=new T.InstancedMesh(geom,mat,maxCars);mesh.name='Vehicle contact and projected road shadows';
  // Streamed world/terrain shift. This tiny batch follows the actor list.
  mesh.frustumCulled=false;mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);mesh.renderOrder=2;
  mesh.count=0;scene.add(mesh);
  const dummy=new T.Object3D(),lights=new Map<T.Object3D,T.Light[]>(),pos=new T.Vector3(),best=new T.Vector3(),cameraPos=new T.Vector3();
  function findLights(group:T.Object3D){
    let result=lights.get(group);if(result)return result;
    result=[];group.traverse(o=>{if(o instanceof T.PointLight||o instanceof T.DirectionalLight)result!.push(o);});
    lights.set(group,result);return result;
  }
  function update(actors:Actor[],world:T.Object3D,camera:T.Camera,indoors=false){
    cameraPos.copy(camera.position);
    const ls=findLights(world);let n=0;
    for(const {root,spec,rear} of actors){
      if(!root.visible||n>=maxCars||Math.hypot(root.position.x-cameraPos.x,root.position.z-cameraPos.z)>140)continue;
      let strength=.56,closest=Infinity;best.set(root.position.x-1.6,6,root.position.z-1.8);
      // The road marks its current two nearby real lights. Their poses are
      // already updated before this call, so the shadow tracks actual lamps.
      for(const light of ls){
        if(!light.visible||light.intensity<.09||light.parent?.visible===false)continue;
        if(light instanceof T.DirectionalLight){
          if(closest<Infinity)continue;
          light.getWorldPosition(pos);
          best.set(root.position.x+pos.x*.26,Math.max(4,pos.y),root.position.z+pos.z*.26);
          strength=indoors?.76:.46;
        }else{
          light.getWorldPosition(pos);const dist=Math.hypot(pos.x-root.position.x,pos.z-root.position.z);
          if(dist<closest&&dist<24){closest=dist;best.copy(pos);strength=.76-.5*dist/24;}
        }
      }
      const yaw=root.rotation.y,shadow=projectShadow({x:root.position.x,z:root.position.z,yaw},best,spec.roof);
      dummy.position.set(root.position.x,.061,root.position.z);dummy.rotation.set(0,yaw,0);dummy.updateMatrix();
      mesh.setMatrixAt(n,dummy.matrix);
      contact.setXYZW(n,spec.halfWidth,spec.halfLength,spec.track,spec.axle);
      lightOffset.setXYZW(n,shadow.x,shadow.z,strength,indoors?0:rear);n++;
    }
    mesh.count=n;mesh.instanceMatrix.needsUpdate=contact.needsUpdate=lightOffset.needsUpdate=true;
  }
  return {mesh,update};
}
