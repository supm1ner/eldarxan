import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { civicModel } from "../src/civic.ts";

test("original author-model export is exact, with physical four-wheel pivots, paint, windows and lights",async()=>{
 const buf=await readFile(new URL("../public/models/honda-civic-eg.glb",import.meta.url));
 assert.equal(createHash("sha256").update(buf).digest("hex"),"3858ffa3ef9efdaabeb5155fc9c9f34b04575e372efe0c5d49fb0ab534e90842");
 const source=(await new GLTFLoader().parseAsync(buf.buffer.slice(buf.byteOffset,buf.byteOffset+buf.byteLength),"")).scene;
 const c=civicModel(source);
 assert.equal(c.hubs.length,4);
 for(const h of c.hubs){
   assert.equal(h.parent,c.model); assert.ok(Math.abs(Math.abs(h.position.x)-.716)<.001);
   assert.ok(Math.abs(h.position.y-.291)<.001);
   assert.ok(Math.abs(h.position.z-(h.name.includes("-F")?1.235:-1.335))<.001);
   assert.ok(h.children.every(m=>m.userData.carFxWheel===true||m.children.length));
 }
 const box=new T.Box3().setFromObject(c.model), size=box.getSize(new T.Vector3());
 console.log("Civic exact GLB bounds",box.min.toArray(),box.max.toArray(),size.toArray());
 assert.ok(size.z>=3.9&&size.z<4.5&&size.x>1.55&&size.x<2.08&&size.y>1.2&&size.y<1.6);
 let meshes=0,triangles=0;const m=new Set();
 c.model.traverse(o=>{if(o.isMesh){meshes++;triangles+=(o.geometry.index?.count??o.geometry.attributes.position.count)/3;m.add(o.material.name);}});
 for(const n of ["Paint","Window","Head","Tail","Indicator","Tyre","Alloy"])assert.ok(m.has(n));
 assert.ok(meshes<=40&&triangles>150000&&triangles<220000);
 const get=(root)=>{let found;root.traverse(o=>{if(o.isMesh&&o.material.name==="Paint")found=o;});return found;};
 const initial=get(source).material.color.getHexString();get(c.model).material.color.set("#ff0000");
 assert.equal(get(source).material.color.getHexString(),initial);
});
