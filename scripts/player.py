"""Run via Blender MCP in a fresh scene from the project root."""
import bpy, math, os, random
from math import sin, cos, pi
from mathutils import Vector
bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.delete()
bpy.ops.outliner.orphans_purge(do_recursive=True)
for mat in list(bpy.data.materials):
    if not mat.users: bpy.data.materials.remove(mat)
def material(name,col,metal=0):
    if name in bpy.data.materials: bpy.data.materials[name].name='Unused'
    m=bpy.data.materials.new(name)
    m.diffuse_color=tuple((int(col[i:i+2],16)/255)**2.2 for i in [0,2,4])+(1,)
    m.metallic=metal
    m.roughness=.27 if metal else .65
    m.use_nodes=True
    shader=m.node_tree.nodes.get('Principled BSDF')
    shader.inputs['Base Color'].default_value=m.diffuse_color
    shader.inputs['Roughness'].default_value=m.roughness
    shader.inputs['Metallic'].default_value=m.metallic
    return m
shirt=material('Eldarhanka','FFFFFF')
skin=material('Skin','BD8069')
hair=material('Hair','160F11')
lip=material('Lip','8E4846')
cream=material('Ivory','FFF6E5')
black=material('Trousers','212535')
gold=material('Gold','E7B963',.65)
iris=material('Eyes','28181A')
shoe=material('Sneakers','212338')
def mesh(m,v,f):
    data=bpy.data.meshes.new(m.name)
    data.from_pydata(v,[],f)
    data.update()
    o=bpy.data.objects.new(m.name,data)
    bpy.context.collection.objects.link(o)
    data.materials.append(m)
    for p in data.polygons: p.use_smooth=True
    return o
def loft(m,rows,n=24):
    v=[]; f=[]
    for j,(z,x,y,w,d) in enumerate(rows):
        for i in range(n):
            a=2*pi*i/n
            v.append((x+w*sin(a),y-d*cos(a),z))
            k=j*n+i; l=j*n+(i+1)%n
            if j: f.append((k-n,l-n,l,k))
    f.extend([tuple(reversed(range(n))),tuple(range(len(v)-n,len(v)))])
    return mesh(m,v,f)
def oval(m,x,y,z,w,d,h,n=16):
    return loft(m,[(z+h*sin(t),x,y,w*cos(t),d*cos(t)) for t in [(i/10-.5)*3.12 for i in range(11)]],n)
def bar(m,a,b,r):
    a,b=Vector(a),Vector(b)
    bpy.ops.mesh.primitive_cylinder_add(vertices=8,radius=r,depth=(b-a).length,location=(a+b)/2)
    o=bpy.context.object
    o.rotation_euler=(b-a).to_track_quat('Z','Y').to_euler()
    o.data.materials.append(m)
def panel(m,v):
    mesh(m,v,[tuple(range(len(v)))])
# Woven navy tartan. The game rotates the hue of this texture per profile.
im=bpy.data.images.new('Eldarhanka Tartan',128,128)
pixels=[]
for j in range(128):
    for i in range(128):
        p,q=i%128,j%128
        c=[.067,.105,.27]
        for k in (p,q):
            if k<30: c=[v*1.41 for v in c]
            if k in (0,1,29,30,31): c=[.71,.76,.89]
            if k in (15,70): c=[.36,.42,.68]
        pixels.extend([v*(.94+.06*((i+j)%2)) for v in c]+[1])
im.pixels[:]=pixels
im.pack()
nodes=shirt.node_tree.nodes
tex=nodes.new('ShaderNodeTexImage')
tex.image=im
shirt.node_tree.links.new(tex.outputs['Color'],nodes.get('Principled BSDF').inputs['Base Color'])
def cloth(rows,n=40):
    obj=loft(shirt,rows,n)
    uv=obj.data.uv_layers.new()
    for face in obj.data.polygons:
        for index in face.loop_indices:
            j,i=divmod(obj.data.loops[index].vertex_index,n)
            if i==0 and face.index%n==n-1:i=n
            uv.data[index].uv=(i/n*(9 if n==40 else 4)+.48,rows[j][0]*8)
rows=[(.847,0,0,.206,.151),(.884,0,0,.203,.15),(.93,0,0,.212,.158),(1.04,0,0,.199,.146),(1.08,0,0,.204,.149),(1.25,0,0,.216,.151),(1.33,0,0,.225,.154),(1.43,0,0,.231,.137),(1.49,0,0,.184,.107),(1.53,0,0,.087,.084)]
cloth(rows)
for z,x,y,w,d in rows[1:6]: oval(cream,0,-d-.002,z,.005,.004,.005,8)
loft(skin,[(1.45,0,0,.077,.077),(1.64,0,0,.068,.07)])
panel(cream,[(-.07,-.113,1.496),(0,-.165,1.31),(.07,-.113,1.496),(0,-.135,1.459)])
loft(black,[(.815,0,0,.174,.098),(.85,0,0,.189,.111),(.96,0,0,.178,.128)])
for s in [-1,1]:
    def side(m,rows): loft(m,[(z,s*x,y,w,d) for z,x,y,w,d in rows])
    side(black,[(.119,.148,0,.069,.073),(.15,.148,0,.075,.078),(.19,.146,0,.069,.076),(.43,.13,-.014,.089,.092),(.5,.125,-.024,.084,.093),(.82,.1,0,.104,.128),(.91,.093,0,.095,.126)])
    oval(shoe,s*.148,-.045,.084,.081,.154,.064)
    side(cream,[(.01,.148,-.045,.081,.155),(.035,.148,-.045,.082,.155)])
    for i in range(3): bar(cream,(s*.117,-.115+i*.018,.137),(s*.179,-.115+i*.018,.137),.0025)
    oval(skin,.30*s,-.08,.825,.039,.049,.075)
    for i in range(4): oval(skin,.30*s,-.11+.022*i,.759+.006*abs(i-1),.019,.014,.047,10)
    oval(skin,.274*s,-.116,.799,.018,.024,.041)
    cloth([(z,s*x,y,w,d) for z,x,y,w,d in [(.845,.30,-.077,.052,.054),(.905,.30,-.061,.055,.062),(.923,.298,-.052,.07,.073),(.96,.299,-.046,.065,.068),(1.10,.29,.007,.077,.088),(1.13,.284,0,.072,.077),(1.17,.273,0,.087,.092),(1.36,.231,0,.093,.112),(1.429,.213,0,.084,.095),(1.484,.181,0,.053,.057)]],24)
    panel(shirt,[(s*.026,-.156,1.385),(s*.101,-.155,1.36),(s*.116,-.113,1.49),(s*.067,-.076,1.55)])
    bar(shirt,(s*.068,-.111,1.49),(0,-.163,1.31),.009)
# Chin, jaw, cheekbones and temples.
loft(skin,[(1.548,0,-.064,.029,.045),(1.567,0,-.047,.06,.073),(1.604,0,-.025,.087,.096),(1.657,0,-.006,.102,.113),(1.686,0,0,.105,.112),(1.714,0,0,.104,.117),(1.76,0,0,.108,.12),(1.83,0,0,.078,.09),(1.844,0,0,.04,.05)],40)
loft(skin,[(1.63,0,-.119,.014,.01),(1.64,0,-.127,.017,.017),(1.655,0,-.121,.013,.019),(1.705,0,-.11,.009,.007)])
oval(lip,0,-.121,1.602,.029,.004,.005)
oval(lip,0,-.121,1.61,.026,.004,.004)
oval(iris,0,-.125,1.606,.027,.001,.0015)
for s in [-1,1]:
    oval(skin,s*.105,0,1.668,.017,.015,.037)
    oval(lip,s*.111,-.012,1.668,.007,.004,.018)
    oval(skin,s*.014,-.121,1.636,.009,.009,.008)
    oval(cream,s*.043,-.104,1.678,.021,.005,.008)
    oval(iris,s*.042,-.109,1.678,.007,.003,.008)
    oval(cream,s*.041,-.112,1.681,.0015,.001,.0015,8)
    bar(hair,(s*.021,-.11,1.697),(s*.054,-.103,1.705),.005)
    bar(hair,(s*.054,-.103,1.705),(s*.073,-.089,1.699),.0035)
oval(hair,0,.011,1.766,.122,.133,.105,32)
rng=random.Random(13)
for i in range(65):
    a=2*pi*i/65
    drop=(1-cos(a))*.048+.01*sin(4*a)+rng.uniform(-.011,.012)
    rows=[]
    for t,r,w in [(0,1,.002),(.18,1.04,.015),(.47,.975,.024),(.78,.68,.026),(1,.19,.014)]:
        angle=a-.32*t
        z=1.727-drop+(.143+drop)*t
        rows.append((z,.115*r*sin(angle),-.122*r*cos(angle),w,w))
    loft(hair,rows,9)
bpy.ops.object.select_all(action='SELECT')
bpy.context.view_layer.objects.active=bpy.context.selected_objects[0]
bpy.ops.object.join()
bpy.context.object.name='Driver'
bpy.context.object.data.validate()
shirt.use_backface_culling=False
bpy.ops.object.transform_apply(location=True,rotation=True,scale=True)
bpy.ops.wm.save_as_mainfile(compress=True,filepath=os.path.abspath('scripts/player.blend'))
bpy.ops.export_scene.gltf(filepath=os.path.abspath('public/models/player.glb'),export_format='GLB',use_selection=True)
print('Driver exported',len(bpy.context.object.data.vertices))
