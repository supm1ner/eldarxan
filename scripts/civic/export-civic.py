"""Export only the user's EG model collection as runtime metres/+Z forward.
Run on a copy/background; this script never saves or overwrites the blend."""
import bpy,bmesh,math,sys,os
from mathutils import Matrix,Vector
from collections import defaultdict

dst=sys.argv[sys.argv.index('--')+1]
src=bpy.data.collections['EG • 1992–95']
original=[o for o in src.all_objects if o is not None]
assert not list(bpy.data.libraries), 'Unexpected linked assets'
assert not any(i.source=='FILE' and i.filepath and not i.packed_file for i in bpy.data.images), 'External image dependency'
print('SOURCE-INSPECTION',len(src.all_objects),len(bpy.data.images),[t.name for t in bpy.data.texts],flush=True)
rot=Matrix.Rotation(math.pi/2,4,'Z')
groups={}
collection=bpy.data.collections.new('Runtime Civic EG');bpy.context.scene.collection.children.link(collection)
root=bpy.data.objects.new('civic-eg',None);collection.objects.link(root)
keys=['civic-wheel-FL','civic-wheel-FR','civic-wheel-RL','civic-wheel-RR']
hub_by_name={}
pivots={}
for o in original:
    if o.type=='EMPTY' and o.name.startswith('Axle'):
        pos=o.matrix_world.translation
        name='civic-wheel-'+('F' if pos.x<0 else 'R')+('L' if pos.y<0 else 'R')
        h=bpy.data.objects.new(name,None); collection.objects.link(h);h.parent=root;h.location=rot@pos
        hub_by_name[o.name]=(h,h.location.copy())
        pivots[name]=tuple(h.location)
assert len(hub_by_name)==4
materials={}
names={'Pine green pearl':'Paint','Graphite trim':'Trim','Panel gaps':'Seam','Tyres':'Tyre','Alloy':'Alloy','Chrome':'Chrome','Smoked glass':'Window','Deep shadow':'Dark','Anthracite cloth':'CabinCloth','Ruby lenses':'Tail','Amber':'Indicator','Prismatic glass':'Head','Lens ribs':'HeadRibs'}
def getmat(old):
    key=old.name.split(' / ')[-1]
    runtime=names.get(key,key.replace(' ','_'))
    if runtime in materials:return materials[runtime]
    m=bpy.data.materials.new(runtime);m.use_nodes=True
    p=m.node_tree.nodes.get('Principled BSDF')
    col=tuple(old.diffuse_color)
    p.inputs['Base Color'].default_value=col
    p.inputs['Roughness'].default_value=old.roughness
    p.inputs['Metallic'].default_value=old.metallic
    if key=='Smoked glass':
        p.inputs['Base Color'].default_value=(.12,.18,.21,.39)
        p.inputs['Alpha'].default_value=.39
        p.inputs['Metallic'].default_value=.15
        p.inputs['Roughness'].default_value=.12
        m.surface_render_method='BLENDED';m.use_backface_culling=False
    elif runtime in ('Head','Tail','Indicator'):
        p.inputs['Emission Color'].default_value=col
        p.inputs['Emission Strength'].default_value=.15
    m.diffuse_color=tuple(p.inputs['Base Color'].default_value)
    materials[runtime]=m
    return m
# Evaluate original model's own modifiers and curves. Process only car objects.
dep=bpy.context.evaluated_depsgraph_get()
for o in original:
    if o.type not in ('MESH','CURVE','FONT','SURFACE') or not o.active_material:continue
    if o.name.startswith(('Tread','Fluted','Sidewall')):continue
    owner=o.parent; hub=None
    while owner:
        if owner.name in hub_by_name:
            hub=hub_by_name[owner.name];break
        owner=owner.parent
    parent,zero=hub if hub else (root,Vector())
    material=getmat(o.active_material)
    k=(parent.name,material.name)
    if k not in groups:groups[k]=(parent,material,bmesh.new())
    bm=groups[k][2]
    evaluated=o.evaluated_get(dep)
    me=bpy.data.meshes.new_from_object(evaluated,depsgraph=dep)
    me.transform(Matrix.Translation(-zero)@rot@o.matrix_world)
    bm.from_mesh(me);bpy.data.meshes.remove(me)
# Flatten batches while keeping the four exact wheel pivots. Slight decimation
# only of unusually dense surfaces, with seams and small details left intact.
objs=[root]+[pair[0] for pair in hub_by_name.values()]
tot=0
for (owner,name),(parent,material,bm) in groups.items():
    if not bm.faces:bm.free();continue
    objname=owner+'/'+name
    me=bpy.data.meshes.new(objname);bm.to_mesh(me);bm.free();me.update()
    me.materials.clear();me.materials.append(material)
    for p in me.polygons:p.material_index=0
    o=bpy.data.objects.new(objname,me);collection.objects.link(o);o.parent=parent
    me.calc_loop_triangles();n=len(me.loop_triangles)
    # Original completely custom shell already has clean surface tessellation.
    # Collapse only redundant triangles in large round or tessellated batches.
    if n>18000:
        ratio=max(.48,min(.88,18000/n))
        mod=o.modifiers.new('Runtime detail budget','DECIMATE');mod.ratio=ratio
        bpy.context.view_layer.objects.active=o;o.select_set(True)
        bpy.ops.object.modifier_apply(modifier=mod.name);o.select_set(False)
    o.data.calc_loop_triangles();tot+=len(o.data.loop_triangles);objs.append(o)
print('OUTPUT-GEOMETRY',tot,'triangles',len(objs),'nodes','pivots',pivots,'materials',sorted(materials),flush=True)
bpy.ops.object.select_all(action='DESELECT')
for o in objs:o.select_set(True)
bpy.context.view_layer.objects.active=root
bpy.ops.export_scene.gltf(filepath=dst,export_format='GLB',use_selection=True,export_apply=True,export_yup=True,export_cameras=False,export_lights=False)
print('EXPORTED',dst,os.path.getsize(dst),flush=True)
