// The exact user-authored three-door Honda Civic EG, exported from their
// prior Blender model. All coordinates are metres, +Z is toward the nose.
import * as T from "three";

const WHEEL_NAMES = ["civic-wheel-FL","civic-wheel-FR","civic-wheel-RL","civic-wheel-RR"] as const;

export function civicModel(source: T.Group) {
  const copied=source.clone(true);
  if(!copied.getObjectByName("civic-eg")) throw new Error("Invalid original Honda Civic asset");
  const model=new T.Group();
  model.name="Honda Civic EG";
  model.add(copied);
  model.updateMatrixWorld(true);
  const hubs:T.Group[]=[];
  for(const name of WHEEL_NAMES) {
    const wheel=copied.getObjectByName(name);
    if(!wheel)throw new Error("Missing original Civic wheel: "+name);
    const hub=new T.Group();hub.name=name;
    wheel.updateWorldMatrix(true,false);
    wheel.matrixWorld.decompose(hub.position,hub.quaternion,hub.scale);
    model.add(hub);hub.updateWorldMatrix(true,false);
    for(const child of [...wheel.children])hub.attach(child);
    hub.traverse(o=>{if(o instanceof T.Mesh)o.userData.carFxWheel=true;});
    wheel.removeFromParent();hubs.push(hub);
  }
  model.traverse(o=>{
    if(!(o instanceof T.Mesh))return;
    const m=o.material;
    if(m instanceof T.MeshStandardMaterial) {
      // Material copies safely isolate paint, glass and emission edits from
      // the source asset and future instances. Geometry stays shared until dented.
      const clone=m.clone();
      if(clone.name==="Window"){clone.transparent=true;clone.depthWrite=false;clone.side=T.DoubleSide;}
      o.material=clone;
    }
  });
  model.updateMatrixWorld(true);
  return {model,hubs};
}
