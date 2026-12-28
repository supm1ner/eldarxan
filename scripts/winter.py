"""Modular winter scenery for Night Drive. Run via Blender MCP in a fresh scene."""
import bpy, math, random, os
from math import cos,sin,pi
from mathutils import Vector
bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.delete()
bpy.ops.outliner.orphans_purge(do_recursive=True)
rand=random.Random(137)
def reset():
    global vertices,faces,uv,colors
    vertices=[];faces=[];uv=[];colors=[]
def poly(points,color,coords=None):
    faces.append(list(range(len(vertices),len(vertices)+len(points))))
    vertices.extend(points)
    colors.extend([(*color,1)]*len(points))
    uv.extend(coords or [(0,0)]*len(points))
def finish(name,facade=False):
    data=bpy.data.meshes.new(name)
    data.from_pydata(vertices,[],faces)
    data.update()
    if facade:
        channel=data.uv_layers.new()
        for loop in data.loops: channel.data[loop.index].uv=uv[loop.vertex_index]
    else:
        attr=data.color_attributes.new(name='Tint',type='FLOAT_COLOR',domain='POINT')
        for d,c in zip(attr.data,colors): d.color=c
    o=bpy.data.objects.new(name,data)
    bpy.context.collection.objects.link(o)
    return o
def box(x,y,z,w,d,h,col,tiles=0):
    base=[(x+i*w/2,y+j*d/2,z) for i,j in [(-1,-1),(1,-1),(1,1),(-1,1)]]
    top=[(i,j,z+h) for i,j,_ in base]
    for i in range(4):
        j=(i+1)%4
        poly([base[i],base[j],top[j],top[i]],col,[(0,0),(1,0),(1,tiles),(0,tiles)])
    poly(top,col)
    poly(base[::-1],col)
roof=(.43,.53,.69)
for i in range(3):
    reset()
    sections=[[(24,24,16)],[(24,22,10),(19,18,6),(14,14,4)],[(23,19,23)]][i]
    z=0
    for w,d,n in sections:
        box(0,0,z,w,d,3*n,roof,n/16)
        z+=3*n
    finish('Facade'+str(i),True)
    reset()
    z=0
    for w,d,n in sections:
        z+=3*n
        box(0,0,z,w+.38,d+.38,.25,roof)
        for side in (-1,1):
            for x in [-w*.49,w*.49]:
                box(x,side*d*.5,z-3*n,.38,.38,n*3,(.07,.1,.15))
            for level in range(0,n,4):
                box(0,0,z-3*level-.24,w+.23,d+.23,.23,(.095,.12,.17))
    box(0,0,z,9,7,2.4,(.045,.067,.106))
    box(0,0,z+2.4,9.24,7.24,.19,roof)
    box(2,1,z+2.5,.19,.19,6,(.09,.13,.18))
    box(2,1,z+8.5,.48,.48,.52,(1,.015,.008))
    # Projecting loggias, glazed curtain wall fins and limestone pilasters.
    stone=(.22,.25,.32)
    for sign in (-1,1):
        if i==0:
            for a in [-9,-3,3,9]:
                for level in range(1,16):
                    x=sign*12.62
                    box(x,a,level*3,1.35,3.8,.14,roof)
                    box(sign*13.21,a,level*3+.14,.12,3.8,.81,(.055,.084,.137))
                    box(sign*13.21,a,level*3+.95,.12,3.8,.07,roof)
                    box(x,a-1.82,level*3,1.32,.15,3,stone)
        if i==1:
            for w,d,z0,h in [(24,22,0,30),(19,18,30,18),(14,14,48,12)]:
                for j in range(9):
                    box(sign*w/2,d*(j/8-.5),z0,.52,.33,h,stone)
                    box(w*(j/8-.5),sign*d/2,z0,.33,.52,h,stone)
            for j in range(4):
                box(0,0,60+j*2,11-2*j,11-2*j,2,stone)
            box(0,0,68,.64,.64,13,roof)
        if i==2:
            for j in range(17):
                box(sign*11.53,19*(j/16-.5),0,.29,.12,69,(.09,.16,.23))
                box(23*(j/16-.5),sign*9.51,0,.14,.29,69,(.09,.16,.23))
            for j in range(1,24):
                box(0,0,j*3-.08,23.27,19.27,.1,(.2,.3,.38))
        box(0,sign*10,0,24,1,4,stone)
    finish('Roof'+str(i))
reset()
box(0,0,0,.24,.24,2,(.062,.044,.032))
for layer in range(14):
    radius=1.58*(1-layer/15)
    for k in range(13):
        a=k*2*pi/13+layer*1.1+rand.uniform(-.09,.09)
        u=Vector((cos(a),sin(a),0));v=Vector((-sin(a),cos(a),0))
        length=radius*rand.uniform(.7,1.18)
        origin=Vector((0,0,1.38+layer*.34))
        tip=origin+u*length-Vector((0,0,.69*length))
        mid=origin.lerp(tip,.64)
        left=mid+v*length*.235
        right=mid-v*length*.235
        crest=mid+Vector((0,0,length*.235))
        dark=(.018,.06,.076)
        for p,q in [(origin,left),(left,tip),(tip,right),(right,origin)]:
            snow=rand.uniform(.42,.86)
            poly([p,crest,q],(snow*.68,snow*.83,snow))
            poly([p,q,mid-Vector((0,0,.105))],dark)
finish('Spruce')
reset()
def drift(i,j):
    x=i/36
    a=j*pi/8
    h=(.42+.08*sin(x*17)+.055*cos(x*38)+.031*sin(x*71))
    return (cos(a)*(.79+h*.6),24*x-12,sin(a)*h)
for i in range(36):
    for j in range(8):
        shade=rand.uniform(.77,.98)*(.57+.43*sin((j+.5)*pi/8))
        poly([drift(i,j),drift(i,j+1),drift(i+1,j+1),drift(i+1,j)],(shade*.59,shade*.74,shade))
finish('Bank')
bpy.ops.export_scene.gltf(filepath=os.path.abspath('public/models/winter.glb'),export_format='GLB',export_vertex_color='ACTIVE',export_all_vertex_colors=True)
print('Winter kit exported')
