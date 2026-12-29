import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const html=await readFile(new URL('../dist/ELDARHANKA.html',import.meta.url),'utf8');
assert.ok(Buffer.byteLength(html)<32*1024*1024,'Portable HTML exceeds 32 MiB');
const version=JSON.parse(await readFile(new URL('../package.json',import.meta.url),'utf8')).version;
assert.equal(html.match(/<small id="version">[^<]*?V([0-9.]+)<\/small>/)?.[1],version,'Displayed version must match the shipped package');
assert.match(html,/<template id="asset-notices">/);assert.match(html,/OpenStreetMap contributors/);
assert.match(html,/Ddiaz Design/);assert.match(html,/CC BY-NC-SA 4\.0/);
const models=[...html.matchAll(/"\.\/models\/[^"\n]+?\.glb":"data:model\/gltf-binary;base64,([A-Za-z0-9+/=]+)"/g)];
assert.equal(models.length,9,'Keep bundled original cars and city landmarks');
for(const model of models){const b=Buffer.from(model[1],'base64');assert.equal(b.readUInt32LE(0),0x46546c67);assert.equal(b.readUInt32LE(8),b.length);}
const dom=html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'').replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi,'');
for(const m of dom.matchAll(/\b(?:src|href)=["']([^"']+)["']/g))assert.match(m[1],/^(?:#|data:)/,'Unexpected resource dependency: '+m[1]);
assert.doesNotMatch(dom,/<iframe\b|<audio\b/i);
console.log('Portable exact HTML package/size/GLBs/authors: PASS');
