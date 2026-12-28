"""Generate plate kit and traffic sedan in an empty Blender scene."""
import bpy,os,math
from math import pi
def clear():
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.object.delete()
def mat(name,c):
    if name in bpy.data.materials: bpy.data.materials[name].name='Unused'
    m=bpy.data.materials.new(name)
    m.diffuse_color=(*c,1)
    m.use_nodes=True
    shader=m.node_tree.nodes.get('Principled BSDF')
    shader.inputs['Base Color'].default_value=m.diffuse_color
    shader.inputs['Roughness'].default_value=m.roughness
    shader.inputs['Metallic'].default_value=m.metallic
    return m
def box(m,p,size,r=0):
    bpy.ops.mesh.primitive_cube_add(size=1,location=p)
    o=bpy.context.object
    o.dimensions=size
    bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
    if r:
        mod=o.modifiers.new('Round','BEVEL')
        mod.width=r
        mod.segments=2
        bpy.ops.object.modifier_apply(modifier=mod.name)
    o.data.materials.append(m)
def export(name):
    bpy.ops.object.select_all(action='SELECT')
    bpy.context.view_layer.objects.active=bpy.context.selected_objects[0]
    bpy.ops.object.convert(target='MESH')
    bpy.ops.object.join()
    bpy.context.object.name=name
    bpy.ops.object.transform_apply(location=True,rotation=True,scale=True)
    bpy.ops.export_scene.gltf(filepath=os.path.abspath('public/models/'+name+'.glb'),export_format='GLB',use_selection=True)
clear()
ink=mat('Ink',(.006,.007,.01))
white=mat('Plate',(.96,.96,.96))
blue=mat('Blue',(.01,.08,.8))
red=mat('Red',(.8,.01,.01))
for s,y,h in [(1,-2.368,.55),(-1,2.294,.732)]:
    def rect(m,x,z,w,d,t,depth,r=0):
        box(m,(s*x,y-s*depth,h+z),(w,d,t),r)
    rect(ink,0,0,.543,.064,.13,-.032,.009)
    rect(white,0,0,.52,.004,.11,.001,.002)
    rect(ink,.142,0,.003,.001,.11,.004)
    for label,x,z,w,t in [('A',-.218,-.008,.046,.06),('013',-.097,0,.17,.082),('EX',.075,-.008,.099,.06),('777',.2,.018,.092,.05),('RUS',.179,-.026,.052,.019)]:
        bpy.ops.object.text_add(location=(s*x,y-s*.005,h+z),rotation=(pi/2,0,0 if s==1 else pi))
        o=bpy.context.object
        o.data.body=label
        o.data.align_x='CENTER'
        o.data.align_y='CENTER'
        o.data.materials.append(ink)
        bpy.context.view_layer.update()
        o.scale.x=w/o.dimensions.x
        o.scale.y=t/o.dimensions.y
    for i,m in enumerate([blue,red]): rect(m,.23,-.027-i*.008,.035,.002,.008,.004)
export('plates')
clear()
paint=mat('Paint',(.2,.25,.3))
window=mat('Window',(.012,.025,.048))
tail=mat('Tail',(1,.003,.01))
box(paint,(0,0,.61),(1.85,4.52,.8),.17)
box(ink,(0,0,.34),(1.86,4.44,.14),.055)
box(window,(0,.15,1.08),(1.68,2.84,.85),.395)
box(paint,(0,.16,1.48),(1.22,1.82,.07),.03)
box(white,(0,2.26,.61),(.48,.02,.111))
for s in [-1,1]:
    box(tail,(s*.604,2.252,.787),(.5,.052,.118),.025)
    box(white,(s*.612,-2.239,.745),(.47,.055,.15),.026)
    box(paint,(s*.834,.025,1.14),(.032,.1,.38))
    for y in [-1.43,1.43]:
        for m,r,x in [(ink,.336,.846),(paint,.206,.86)]:
            bpy.ops.mesh.primitive_cylinder_add(vertices=16,rotation=(0,pi/2,0),radius=r,depth=.194,location=(s*x,y,.336))
            bpy.context.object.data.materials.append(m)
export('traffic')
for kind in ['wagon','van']:
    clear()
    van=kind=='van'
    box(paint,(0,0,.686),(1.88,4.59,.881),.152)
    box(ink,(0,0,.341),(1.895,4.563,.167),.06)
    box(window,(0,.47,1.3 if van else 1.24),(1.735,3.54,1.26 if van else .89),.245)
    if van:
        box(paint,(0,.95,1.435),(1.857,2.669,1.303),.135)
        box(ink,(0,2.287,1.484),(.025,.01,1.08))
        box(ink,(0,2.287,1.227),(.18,.024,.044))
    else:
        box(paint,(0,.5,1.66),(1.44,3.12,.09),.043)
        box(paint,(0,2.084,1.61),(1.59,.37,.065),.03)
        box(tail,(0,2.214,.909),(1.55,.14,.037))
    box(white,(0,2.306,.649),(.485,.016,.111))
    box(ink,(0,-2.297,.732),(1.09,.043,.253),.02)
    for s in [-1,1]:
        box(tail,(s*.763,2.269,.922 if van else .885),(.217,.074,.426 if van else .14),.033)
        box(white,(s*.689,-2.278,.834),(.38,.057,.128),.022)
        box(paint,(s*.962,-.895,1.227),(.207,.23,.123),.046)
        if not van:
            for y in [-.95,.05,1.17,1.99]:
                box(paint,(s*.841,y,1.32),(.069,.129,.538),.027)
            box(ink,(s*.61,.58,1.72),(.071,2.413,.068),.028)
        for y in [-1.46,1.46]:
            for m,r,x in [(ink,.35,.861),(paint,.206,.874)]:
                bpy.ops.mesh.primitive_cylinder_add(vertices=16,rotation=(0,pi/2,0),radius=r,depth=.194,location=(s*x,y,.35))
                bpy.context.object.data.materials.append(m)
    export(kind)
