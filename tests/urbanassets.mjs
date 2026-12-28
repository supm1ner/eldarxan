import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {createHash} from "node:crypto";
const dir=new URL("../src/assets/polyhaven/",import.meta.url);
const manifest=JSON.parse(await readFile(new URL("manifest.json",dir),"utf8"));
test("CC0 Poly Haven resources are pinned, credited, integrity checked and bounded",async()=>{
 let bytes=0;
 assert.deepEqual(Object.keys(manifest).sort(),["asphalt_03","brick_wall_08","concrete_pavement_02","concrete_tile_facade","painted_wooden_bench","utility_box_01"]);
 for(const [id,x] of Object.entries(manifest)){
  assert.equal(x.license,"CC0-1.0");assert.equal(x.page,"https://polyhaven.com/a/"+id);
  assert.ok(x.authors.length>3);
  for(const source of x.files){
    assert.ok(source.url.startsWith("https://dl.polyhaven.org/file/ph-assets/"));
    assert.match(source.md5,/^[0-9a-f]{32}$/);assert.ok(source.size>0);
  }
  for(const [name,meta]of Object.entries(x.outputs)){
    const b=await readFile(new URL(name,dir));assert.equal(b.length,meta.size);
    assert.equal(createHash("sha256").update(b).digest("hex"),meta.sha256);bytes+=b.length;
  }
 }
 assert.ok(bytes<600_000,"compact offline resources");
});
test("actual Poly Haven models embed geometry and diffuse maps without external resources",async()=>{
 for(const [name,maxTris] of [["utility_box_01",6000],["painted_wooden_bench",2000]]){
  const b=await readFile(new URL(name+".glb",dir));
  assert.equal(b.readUInt32LE(0),0x46546c67);assert.equal(b.readUInt32LE(8),b.length);
  const j=JSON.parse(b.subarray(20,20+b.readUInt32LE(12)));
  assert.equal(j.asset.version,"2.0");assert.ok(j.meshes.length);
  assert.ok(j.buffers.every(x=>!x.uri));assert.ok(j.images.every(x=>!x.uri&&x.bufferView!==undefined&&x.mimeType==="image/jpeg"));
  const triangles=j.meshes.flatMap(m=>m.primitives).reduce((n,p)=>n+(j.accessors[p.indices??p.attributes.POSITION].count/3),0);
  assert.ok(triangles>100&&triangles<=maxTris);
 }
});
