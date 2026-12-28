import bpy, bmesh, math
from math import sin,cos,pi,sqrt,exp
from mathutils import Vector, Matrix
D=bpy.data
sc=bpy.context.scene
# Only replace objects made by this generator
for ob in list(sc.objects):
 if ob.get('civic_eg_auto'): D.objects.remove(ob,do_unlink=True)
def group(name,parent=None):
 c=D.collections.get(name)
 if not c:
  c=D.collections.new(name)
  (parent or sc.collection).children.link(c)
 return c
car=group('EG • 1992–95')
body=group('01   Sheet metal',car)
trim=group('02   Exterior trim',car)
windows=group('03   Greenhouse',car)
opt=group('04   Lighting & badges',car)
inside=group('05   Interior',car)
studio=group('Studio • presentation')
G=body
def add(n,d):
 o=D.objects.new(n,d);G.objects.link(o);o['civic_eg_auto']=True;return o
def mat(n,col,metal=0,r=.38,coat=0,trans=0,em=0):
 n='EG / '+n
 m=D.materials.get(n) or D.materials.new(n)
 m.use_nodes=True
 p=m.node_tree.nodes.get('Principled BSDF')
 c=(*col,1)
 m.diffuse_color=c;m.metallic=metal;m.roughness=r
 for k,v in [('Base Color',c),('Metallic',metal),('Roughness',r),('Coat Weight',coat),('Coat Roughness',.15),('Transmission Weight',trans),('Emission Color',c),('Emission Strength',em),('IOR',1.47)]:p.inputs[k].default_value=v
 return m
paint=mat('Pine green pearl',(.009,.032,.035),.61,.223,.43)
black=mat('Graphite trim',(.013,.015,.017),.12,.36)
seam=mat('Panel gaps',(.003,.004,.005),0,.57)
rub=mat('Tyres',(.009,.01,.012),0,.52)
silver=mat('Alloy',(.53,.55,.56),.62,.28,.2)
chrome=mat('Chrome',(.71,.74,.76),.9,.16)
glass=mat('Smoked glass',(.40,.52,.56),.05,.075,.32,.88)
dark=mat('Deep shadow',(.005,.007,.008),0,.88)
cloth=mat('Anthracite cloth',(.05,.056,.062),0,.78)
red=mat('Ruby lenses',(.24,.002,.005),.35,.2,.26,0,.033)
orange=mat('Amber',(.68,.129,.001),.32,.196,.24,0,.075)
white=mat('Prismatic glass',(.32,.33,.34),.75,.235,.31,0,.04)
lens=mat('Lens ribs',(.82,.85,.85),.42,.19,.2)
# Thin tinted windows: avoid refraction through a single sheet
nt=glass.node_tree; nodes=nt.nodes;links=nt.links
for node in list(nodes):
 if node.type not in ('OUTPUT_MATERIAL','BSDF_PRINCIPLED'):nodes.remove(node)
pr=nodes.get('Principled BSDF')
pr.inputs['Transmission Weight'].default_value=0
pr.inputs['Base Color'].default_value=(.4,.44,.49,1)
pr.inputs['Metallic'].default_value=1
tr=nodes.new('ShaderNodeBsdfTransparent')
tr.inputs[0].default_value=(.65,.73,.75,1)
mx=nodes.new('ShaderNodeMixShader')
fr=nodes.new('ShaderNodeFresnel');fr.inputs[0].default_value=1.87
links.new(fr.outputs[0],mx.inputs[0]);links.new(tr.outputs[0],mx.inputs[1]);links.new(pr.outputs[0],mx.inputs[2])
links.new(mx.outputs[0],nodes.get('Material Output').inputs[0])
floor=mat('Porcelain',(.73,.735,.75),0,.69)
nt=floor.node_tree
geo=nt.nodes.new('ShaderNodeNewGeometry');length=nt.nodes.new('ShaderNodeVectorMath');length.operation='LENGTH'
mp=nt.nodes.new('ShaderNodeMapRange');mp.inputs[1].default_value=2.8;mp.inputs[2].default_value=10;mp.inputs[4].default_value=.67
nt.links.new(geo.outputs['Position'],length.inputs[0]);nt.links.new(length.outputs['Value'],mp.inputs[0]);nt.links.new(mp.outputs[0],nt.nodes.get('Principled BSDF').inputs['Emission Strength'])
def mesh(n,V,F,m,closed=False):
 d=D.meshes.new(n);d.from_pydata(V,[],F);d.update()
 if closed:
  b=bmesh.new();b.from_mesh(d);bmesh.ops.recalc_face_normals(b,faces=list(b.faces));b.to_mesh(d);b.free()
 for p in d.polygons:p.use_smooth=True
 o=add(n,d);d.materials.append(m);return o
def seq(a,b,N):return [a+(b-a)*i/N for i in range(N+1)]
def grid(n,A,m,loop=False,wrap=False):
 h=len(A);w=len(A[0])
 def idx(i,j):return (i%h)*w+j%w
 return mesh(n,[v for row in A for v in row],[(idx(i,j),idx(i+1,j),idx(i+1,j+1),idx(i,j+1)) for i in range(h-1+loop) for j in range(w-1+wrap)],m,loop and wrap)
def line(n,P,r,m,loop=False):
 d=D.curves.new(n,'CURVE');d.dimensions='3D';d.bevel_depth=r;d.bevel_resolution=2;d.use_fill_caps=True
 s=d.splines.new('POLY');s.points.add(len(P)-1)
 for p,v in zip(s.points,P):p.co=(*v,1)
 s.use_cyclic_u=loop
 o=add(n,d);d.materials.append(m);return o
def box(n,pos,size,m,r=0,rot=(0,0,0)):
 V=[(a*size[0]/2,b*size[1]/2,c*size[2]/2) for a in [-1,1] for b in [-1,1] for c in [-1,1]]
 o=mesh(n,V,[(0,1,3,2),(4,6,7,5),(0,4,5,1),(2,3,7,6),(0,2,6,4),(1,5,7,3)],m,True)
 o.location=pos;o.rotation_euler=rot
 if r:
  b=o.modifiers.new('Soft edges','BEVEL');b.width=r;b.segments=5;b.harden_normals=True
  o.modifiers.new('Weighted normals','WEIGHTED_NORMAL')
 else:
  for p in o.data.polygons:p.use_smooth=False
 return o
def oval(n,P,R,m):
 return grid(n,[[(P[0]+R[0]*cos(a)*cos(b),P[1]+R[1]*sin(a)*cos(b),P[2]+R[2]*sin(b)) for a in seq(0,2*pi,32)[:-1]] for b in seq(-pi/2,pi/2,16)],m,False,True)
def mix(a,b,t):return a+(b-a)*t
def curve(tab,x):
 if x<=tab[0][0]:return tab[0][1]
 for i,((a,u),(b,v)) in enumerate(zip(tab,tab[1:])):
  if a<=x<=b:
   f,g=tab[max(i-1,0)];h,j=tab[min(i+2,len(tab)-1)]
   t=(x-a)/(b-a)
   return mix(u,v,t*t*(3-2*t))+(b-a)*t*(1-t)*((1-t)*(v-g)/(b-f)-t*(j-u)/(h-a))
 return tab[-1][1]
def outline(P,k=3):
 for _ in range(k):
  P=[(mix(a,c,t),mix(b,d,t)) for (a,b),(c,d) in zip(P,P[1:]+P[:1]) for t in (.25,.75)]
 return P
def plate(n,P,fn,m,edge=None,r=.005,k=3):
 Q=outline(P,k);x=sum(p[0] for p in Q)/len(Q);y=sum(p[1] for p in Q)/len(Q)
 grid(n,[[fn(mix(x,a,t),mix(y,b,t)) for a,b in Q] for t in seq(0,1,12)],m,False,True)
 if n in ('Halogen','Turn signal','Tail lens','Indicator and reverse'):
  L=[fn(*p) for p in Q]
  dx=.047 if n in ('Halogen','Turn signal') else (-.044 if n=='Tail lens' else -.008)
  grid(n+' housing',[L,[(x+dx,a,b) for x,a,b in L]],black if edge else m,False,True)
 if edge:line(n+' • rim',[fn(*p) for p in Q],r,edge,True)
def rect(x,y,w,h,f=.18):
 a=w/2;b=h/2;c=min(a,b)*f
 return [(x+u,y+v) for u,v in [(-a+c,-b),(a-c,-b),(a,-b+c),(a,b-c),(a-c,b),(-a+c,b),(-a,b-c),(-a,-b+c)]]
S=(-1,1);axles=(-1.235,1.335)
def H(x):return curve([(-1.99,.627),(-1.957,.666),(-1.88,.705),(-1.62,.772),(-1.26,.835),(-.86,.877),(-.68,.884),(.5,.91),(1.54,.946),(1.82,.937),(1.93,.89),(1.98,.83)],x)
def width(x):return curve([(-1.99,.779),(-1.74,.824),(-1.26,.8475),(-.78,.831),(.18,.827),(1.32,.8475),(1.77,.827),(1.98,.79)],x)
def shift(x,y):return (.175*max(0,(-x-1.6)/.39)**2-.126*max(0,(x-1.67)/.31)**2)*(abs(y)/.8)**4
def dist(x):return min(abs(x-a) for a in axles)
def sill(x):
 d=dist(x)
 if d<.354:return .294+.36*sqrt(1-(d/.354)**2)
 if d<.365:return mix(.294,.196,(d-.354)/.011)
 return .196
def profile(x):
 w=width(x);h=H(x);z=sill(x)
 l=min(.062,(h-z)*.33)
 A=[(w-.156,z+.009),(w-.045,z),(w-.014,z),(w-.011,z+.008),(w-.011,z+.017),(w-.016,z+.033),(w-.02,z+.045),(w-.008,z+.25*(h-z)),(w,z+.53*(h-z)),(w-.002,h-l-.012),(w-.006,h-l),(w-.014,h-.036),(w-.034,h-.015),(w-.066,h),(w-.118,h+.009),(.52,h+.019),(.31,h+.026),(0,h+.031)]
 if x< -1.60 or x>1.70:
  A[7:9]=[(w-.057,.37),(w-.041,.46)]
  A.insert(9,(w-.004,.5))
  A.pop(5)
  A=[(y-.036*min(1,max(0,(.465-z)/.09)),z) for y,z in A]
 return A
xs=sorted(set([round(x,6) for x in seq(-1.99,1.98,160) if dist(x)>.366]+[round(a+.354*sin(t),6) for a in axles for t in seq(-pi/2,pi/2,64)]+[round(a+s*d,6) for a in axles for s in S for d in (.365,.359,.3541)]))
for s in S:
 def section(x):
  return [(x+shift(x,y),s*y,z) for y,z in profile(x)]
 grid('Quarter panels',[section(x)[:14] for x in xs],paint)
 for xx in [[x for x in xs if x<-.894]+[-.894],[1.902]+[x for x in xs if x>1.902]]:
  grid('Bonnet and rear deck',[section(x)[13:] for x in xx],paint)
 # Top panels cut away inside the cabin
 for k in (0,1):
  def deck(u,t):
   x0,x1=((-.894,-.725) if not k else (1.902,1.797))
   x=mix(x0,x1,t)
   b=width(x)-.066
   y=mix(b,(width(x1)-.086)*sqrt(t),u)
   z=H(x)+.031*(1-(y/b)**2)
   zz=H(x1)+.004+.033*(1-t)
   return x+shift(x,y)*(1-u),s*y,mix(z,zz,u**3)
  grid('Cowl',[[deck(u,t) for u in seq(0,1,25)] for t in seq(0,1,30)],paint)
 grid('Belt line',[[(x,s*y,H(x)+h) for y,h in [(width(x)-.066,0),(width(x)-.092,.007),(width(x)-.115,.003),(width(x)-.14,-.066)]] for x in seq(-.741,1.816,96)],paint)
 for x in (-1.99,1.98):
  A=profile(x)[2:]
  def nose(t,i):
   y,z=A[i]
   q=max(0,(i-7)/4)
   d=(.019 if x<0 else -.009)*sin(pi*q)
   return x+shift(x,y*t)-d*(1-t**4),s*y*t,z+.031*(1-t*t)*q*q
  grid('Front apron' if x<0 else 'Tailgate', [[nose(t,i) for t in seq(0,1,44)] for i in range(12)],paint)
  def lip(t):
   y=A[11][0]*t
   return x+shift(x,y),s*y,curve(list(reversed(A[11:])),y)
  grid('Deck return',[[fn(t) for t in seq(0,1,44)] for fn in (lip,lambda t:nose(t,11))],paint)
 for a in axles:
  X=[x for x in xs if abs(x-a)<.366]
  line('Rolled arch',[(x,s*(width(x)-.013),sill(x)+.006) for x in X],.008,paint)
  grid('Wheelhouse liner',[[(x,s*y,sill(x)-.004) for y in (.49,width(x)-.023)] for x in X],dark)
  grid('Inner wall',[[(x,s*.53,z) for z in (.188,sill(x))] for x in X],dark)
box('Underfloor',(0,0,.227),(3.69,1.19,.13),dark,.045)
for s in S:
 box('Inner rocker',(.05,.69*s,.25),(1.83,.21,.122),dark,.034)
 for a in axles:
  box('Axle carrier',(a,s*.425,.275),(.138,.514,.133),black,.038)
# Cabin: curved A pillars, shared boundaries for the glass and painted roof
G=windows
def ends(t):
 return (curve([(0,-.725),(.54,-.205),(.86,.111),(.97,.288),(1,.44)],t),curve([(0,1.797),(.65,1.54),(.94,1.432),(1,1.33)],t))
def side(x,t,s,d=0):
 z=mix(H(x)+.004,1.305-.018*(x-.85)**2,t)
 y=mix(width(x)-.086,.604,t)+.025*sin(t*pi)-.024*t**10
 return x,s*(y+d),z
def pane(i,u,t,d=0):
 x=ends(t)[i];_,y,z=side(x,t,1)
 return (x+(-1 if i==0 else 1)*(((.105 if i else .153)-.041*t)*(1-u*u)+d),u*y,z+(.033+.003*t)*(1-u*u)+d*.63)
T=seq(0,1,55)
for s in S:
 def wall(p,t):
  a,b=ends(t);return side(mix(a,b,p),t,s)

 def win(x,t):return side(x,t,s,.007)
 q=[(-.667,.05),(-.604,.049),(.55,.049),(.57,.055),(.643,.904),(.605,.923),(.305,.919),(.176,.873),(-.13,.636),(-.599,.19),(-.668,.105)]
 q2=[(.651,.057),(1.39,.113),(1.488,.162),(1.48,.46),(1.433,.754),(1.355,.847),(.94,.91),(.724,.918),(.711,.899),(.639,.077)]
 # Build A and C pillars around the actual openings
 for j,P in enumerate([q,q2]):
  Q=outline(P)
  def bounds(t):
   B=.596+.08*t
   a,b=ends(t)
   lo,hi=(a,B) if not j else (B,b)
   hit=[mix(x,X,(t-z)/(Z-z)) for (x,z),(X,Z) in zip(Q,Q[1:]+Q[:1]) if min(z,Z)<=t<=max(z,Z) and Z!=z]
   return (lo,min(hit),max(hit),hi) if len(hit)>1 else (lo,lo,lo,hi)
  T1=sorted(set([z for x,z in Q]+seq(0,1,45)))
  # use short strips below and above to avoid triangles at extrema
  b0=min(z for x,z in Q);b1=max(z for x,z in Q)
  for K,L,R in [(seq(0,b0,6),0,3),(seq(b1,1,12),0,3),([t for t in T1 if b0<=t<=b1],0,1),([t for t in T1 if b0<=t<=b1],2,3)]:
   grid('Pillars',[[side(mix(A[L],A[R],u),t,s) for u in seq(0,1,14)] for t in K for A in [bounds(t)]],paint)
  plate('Door glass' if not j else 'Quarter glass',P,win,glass,black,.019)
  line('Window seal',[side(x,t,s,.019) for x,t in outline(P)],.006,seam,True)
 grid('B pillar',[[side(.555+.08*t+v,t,s,.01) for v in (0,.085)] for t in seq(.031,.93,24)],black)
 line('Rain rail',[side(mix(*ends(.958),u),.958,s,.002) for u in seq(0,1,42)],.006,black)
 line('Glass scraper',[side(x,.018,s,.008) for x in seq(-.707,.613,34)],.009,black)
for i in [0,1]:
 for t0,t1,m in [(0,.059,black),(.059,.907,glass),(.907,.94,black),(.94,1,paint)]:
  for a,b,mt in [(-1,-.971,paint),(-.971,-.936,black),(-.936,.936,m),(.936,.971,black),(.971,1,paint)]:
   grid(['Windscreen','Rear screen'][i],[[pane(i,u,t) for u in seq(a,b,40 if b-a>1 else 3)] for t in seq(t0,t1,36 if t1-t0>.5 else 4)],mt)
 for s in S:line('Weatherstrip',[pane(i,s*.975,t,.001) for t in seq(0,.944,36)],.007,black)
def roof(u,v):
 a=pane(0,u,1);b=pane(1,u,1)
 return (mix(a[0],b[0],v),a[1],mix(a[2],b[2],v)+.001*sin(pi*v))
grid('Roof',[[roof(u,v) for u in seq(-1,1,40)] for v in seq(0,1,24)],paint)
# Exterior
G=trim
def flank(x,z,s,d=0):
 A=profile(x)[2:14]
 for (a,b),(c,e) in zip(A,A[1:]):
  if b<=z<=e:return (x,s*(mix(a,c,(z-b)/(e-b))+d),z)
 return (x,s*(A[-1][0]+d),z)
for s in S:
 box('Rocker guard',(.05,.777*s,.212),(1.84,.089,.073),black,.025)
 line('Sill highlight',[(x,s*(width(x)-.016),.259) for x in seq(-.86,.959,48)],.009,paint)
 P=[(-.867,.469),(-.802,.463),(1.029,.469),(1.062,.484),(1.057,.528),(.98,.534),(-.85,.528)]
 plate('Side protection',P,lambda x,z:flank(x,z,s,.012),black,seam,.005)
 line('Moulding ridge',[flank(x,.52,s,.018) for x in seq(-.841,1.02,65)],.0035,cloth)
 for a in [-.749,.605]:
  def door(t):
   x=a+(.046*(1-t)-.032*sin(t*pi) if a<0 else -.055*(1-t)+.029*sin(pi*t))
   z=mix(.25,H(x),t)
   return flank(x,z,s,.014 if .465<z<.532 else .002)
  line('Door shut', [door(t) for t in seq(0,1,100)],.0038,seam)
 line('Door lower seam',[flank(x,.251,s,.001) for x in seq(-.704,.55,36)],.003,seam)
 plate('Recess',rect(.426,.791,.18,.069,.72),lambda x,z:flank(x,z,s,.003),seam)
 box('Pull handle',(.414,s*.831,.795),(.132,.024,.044),black,.011)
 oval('Lock',(.493,s*.835,.798),(.009,.004,.009),silver)
 oval('Repeater',(-.837,s*.843,.598),(.037,.013,.018),orange)
 if s<0:line('Fuel filler',[flank(x,z,s,.003) for x,z in outline(rect(1.534,.802,.157,.129,.45))],.0032,seam,True)
 line('Mirror stalk',[(-.613,s*.755,.907),(-.607,s*.85,.923),(-.582,s*.91,.963)],.024,black)
 box('Mirror housing',(-.589,s*.905,.976),(.117,.19,.107),paint,.047,(0,-.08,-s*.19))
 box('Mirror seal',(-.536,s*.916,.982),(.023,.163,.087),black,.011,(0,-.08,-s*.19))
 box('Reflector',(-.523,s*.918,.983),(.006,.145,.074),chrome,.003,(0,-.08,-s*.19))
 line('Bonnet seam',[(x+shift(x,y),s*y,curve(list(reversed(profile(x)[13:])),y)+.001) for x in seq(-1.99,-.75,60) for y in [mix(.543,.69,(x+1.99)/1.24)]],.0039,seam)
 line('Bonnet crease',[(x+shift(x,y),s*y,curve(list(reversed(profile(x)[13:])),y)-.002) for x in seq(-1.99,-.90,52) for y in [mix(.343,.522,(x+1.99)/1.09)]],.0036,paint)
 line('Wiper',[pane(0,u,.069+.034*(u+.3),.015) for u in seq(.43*s-.411,.43*s+.412,18)],.009,black)
 line('Arm',[pane(0,.44*s+.23,.031,.013),pane(0,.43*s,.086,.026)],.006,black)
line('Rear wiper',[pane(1,u,.145+.014*u,.009) for u in seq(-.68,.04,24)],.012,black)
box('Rear spoiler',(1.527,0,1.294),(.208,1.236,.05),paint,.024,(0,.022,0))
box('High stop',(1.632,0,1.289),(.012,.364,.022),red,.005)
# moulded bumper sections
def bumper(i,y,z,d=0):
 a=1 if i else -1
 k=curve([(.166,.071),(.21,.036),(.31,.016),(.421,0),(.46,.005),(.49,.026),(.512,.053)],z)
 return (a*(2.035-k-.167*(abs(y)/.812)**4-d*-1),y,z)
for i in (0,1):
 a=1 if i else -1
 def ring(z):
  w=curve([(.166,.786),(.23,.815),(.405,.835),(.456,.833),(.515,.791)],z)
  X=1.701 if i else 1.601
  P=[bumper(i,y,z) for y in seq(-w*.923,w*.923,72)]
  x,y,_=P[-1]
  L=[(x-a*(.136*t-.015*t*t),y+(w-y)*(1-(1-t)**2.7),z) for t in seq(0,1,14)[1:]]+[(X*a,.826+.01*sin((z-.175)*9),z),(X*a,w-.154,z)]
  return [(x,-y,z) for x,y,z in L[::-1]]+P+L
 for lo,hi,m in [(.174,.218,black),(.218,.476,paint),(.476,.485,seam),(.485,.512,paint)]:
  grid('Bumper cover',[ring(z) for z in seq(lo,hi,16)],m)
 for z in (.174,.512):
  A=ring(z)[1:-1];grid('Bumper return',[A,[(1.79*a,y*.79,z) for x,y,z in A]],paint if z>.3 else black)
def vent(c,w,h):
 def f(u,v):return bumper(0,c+u*(1+.68*v),.319+v,.003)
 plate('Air intake',rect(0,0,w,h,.29),f,dark,black,.009)
 for z in [-.028,.024]:line('Intake blade',[f(u,z) for u in seq(-w*.48,w*.48,22)],.006,black)
 if c==0:
  for x in seq(-.312,.312,7):line('Grille',[f(x,z) for z in seq(-.069,.071,9)],.004,black)
vent(0,.788,.15)
for s in S:vent(.56*s,.196,.102)
G=opt
def end(i,y,z,d=.0):
 x=1.98 if i else -1.99
 return x+shift(x,y)+(d if i else -d),y,z
for s in S:
 def front(u,z,d=.014):
  return end(0,u*s,z,d+.009+.017*(1-((z-.56)/.082)**2)-.015*max(0,(u-.667)/.09)**2)
 P=[(.359,.503),(.39,.496),(.635,.499),(.644,.617),(.59,.626),(.463,.621),(.403,.601),(.365,.55)]
 plate('Halogen',P,front,white,black,.008)
 plate('Turn signal',[(.641,.499),(.768,.509),(.755,.581),(.711,.616),(.648,.617)],front,orange,black,.006)
 for u in seq(.415,.618,24)+seq(.658,.726,9):
  line('Fluted lens',[front(u,z,.016) for z in seq(.514,.602-max(0,.456-u)*.64,10)],.0016,lens if u<.63 else orange)
 line('Lamp reflector',[front(.51+.051*cos(t),.559+.046*sin(t),.018) for t in seq(0,2*pi,48)],.0035,chrome)
 oval('Bulb',front(.51,.56,.019),(.007,.017,.017),lens)
 def rear(y,z,d=.013):return end(1,s*y,z,d+.006+.013*(1-((z-.658)/.095)**2))
 plate('Tail lens',[(.347,.576),(.784,.576),(.777,.717),(.745,.739),(.41,.738),(.365,.714)],rear,red,black,.008)
 for l,h,m in [(.388,.545,white),(.573,.764,orange)]:
  plate('Indicator and reverse',rect((h+l)/2,.693,h-l,.062,.36),lambda u,z:rear(u,z,.02),m)
 line('Hatch seam',[rear(.555+(z-.58)*.196,z,.04 if .572<z<.74 else .002) for z in seq(.522,.83,60)],.004,seam)
line('Boot sill',[end(1,y,.522,.004) for y in seq(-.546,.546,48)],.004,seam)
plate('Plate recess',rect(0,.65,.413,.18,.38),lambda y,z:end(1,y,z,.008),dark,black,.012)
box('Rear plate',(1.994,0,.649),(.01,.333,.149),black,.004)
line('Hood edge',[end(0,y,.536,.012) for y in seq(-.36,.36,36)],.005,seam)
def badge(p,a,b,u):
 def point(x,y,w=0):return Vector(p)+Vector(a)*x*u+Vector((0,0,y*u))+Vector(b)*w*u
 P=outline([(-.52,.41),(.52,.41),(.438,-.39),(-.438,-.39)],2)
 plate('Crest',P,point,seam,chrome,.04*u,0)
 for s in S:line('H',[point(s*x,y,.05) for x,y in [(.293,.373),(.216,.04),(.195,-.32)]],.055*u,chrome)
 line('H',[point(-.19,-.014,.055),point(.19,-.014,.055)],.055*u,chrome)
badge((-2.014,0,.574),(0,-1,0),(-1,0,0),.078)
badge((1.998,0,.791),(0,1,0),(1,0,0),.082)
d=D.curves.new('Script','FONT');d.body='C I V I C';d.size=.052;d.shear=.29;d.extrude=.002;d.materials.append(silver)
o=add('Civic',d);o.location=(1.99,.348,.774);o.rotation_euler=(pi/2,0,pi/2)
for r,m,x in [(.042,chrome,2.026),(.036,seam,2.028)]:
 line('Exhaust',[(1.699,-.39,.152),(x,-.39,.152)],r,m)
# Wheels in local coordinates (axle along Y)
for idx,X in enumerate(axles):
 for s in S:
  G=group('Wheel '+('R' if idx else 'F')+('L' if s<0 else 'R'),car)
  root=add('Axle',None);root.empty_display_size=.08
  def polar(a,r,y):return r*cos(a),y,r*sin(a)
  def lathe(n,A,m,N=80):
   return grid(n,[[polar(t,r,y) for t in seq(0,2*pi,N)[:-1]] for r,y in A],m,True,True)
  lathe('185 tyre',[(.182,-.071),(.193,-.084),(.225,-.094),(.249,-.092),(.274,-.085),(.286,-.074),(.29,-.063),(.29,.063),(.286,.074),(.274,.085),(.249,.092),(.225,.094),(.195,.088),(.182,.076)],rub)
  for y in [-.052,-.021,.021,.052]:
   lathe('Circumferential groove',[(.289,y-.003),(.291,y-.002),(.291,y+.002),(.289,y+.003)],dark)
  for r in (.207,.253,.259):
   lathe('Sidewall detail',[(r-.001,.09),(r,.094),(r+.001,.09)],rub)
  tread=add('Tread',D.curves.new('Tread','CURVE'))
  tread.data.dimensions='3D';tread.data.bevel_depth=.0013;tread.data.bevel_resolution=1;tread.data.materials.append(rub)
  for i in range(84):
   a=i*pi/42
   for f in S:
    sp=tread.data.splines.new('POLY');sp.points.add(3)
    for t,(r,y) in enumerate([(.291,.025),(.291,.06),(.286,.074),(.274,.085)]):sp.points[t].co=(*polar(a+t*.028,r,y*f),1)
  lathe('Steel rim',[(0,-.077),(.187,-.075),(.19,.084),(.177,.093),(.164,.084),(0,.075)],black)
  lathe('Polished edge',[(.167,.082),(.18,.087),(.19,.085),(.19,.092),(.183,.097),(.171,.094)],silver)
  lathe('Centre',[(0,.079),(.102,.079),(.115,.099),(.094,.108),(.076,.11),(.071,.107),(.068,.107),(.065,.112),(0,.112)],silver)
  for i in range(6):
   a=i*pi/3
   A=[(.088,.46,.104),(.11,.427,.105),(.131,.29,.102),(.161,.235,.098),(.172,.277,.096),(.18,.492,.093)]
   V=[[polar(a+t*w,r,y) for t in seq(-1,1,12)] for r,w,y in A]
   o=grid('Hubcap spoke',V,silver)
   mod=o.modifiers.new('Depth','SOLIDIFY');mod.thickness=.008;mod.offset=0
   mod=o.modifiers.new('Radius','BEVEL');mod.width=.003;mod.segments=3
  badge((0,.114,0),(-1,0,0),(0,1,0),.064)
  for i in range(4):oval('Lug',polar(i*pi/2+.785,.048,.112),(.006,.003,.006),chrome)
  for ob in G.objects:
   if ob!=root:ob.parent=root
  root.location=(X,s*.716,.291);root.rotation_euler.z=pi if s<0 else 0
G=inside
for s in S:
 y=s*.348
 for x,h in [(.17,.0),(1.095,-.068)]:
  box('Seat',(x,y,.489),(.48,.492,.145),cloth,.07)
  box('Seatback',(x+.197,y,.75+h),(.158,.485,.553),cloth,.077,(0,.22,0))
  box('Head restraint',(x+.262,y,1.077+h),(.148,.317,.193),cloth,.07,(0,.16,0))
  for f in S:box('Bolster',(x+.146,y+.188*f,.746+h),(.16,.104,.433),black,.05,(0,.22,0))
box('Dashboard',(-.597,0,.758),(.469,1.441,.225),black,.104)
oval('Instrument binnacle',(-.502,-.36,.84),(.202,.249,.097),black)
line('Steering wheel',[(-.245-.053*sin(t),-.362+.175*cos(t),.839+.167*sin(t)) for t in seq(0,2*pi,60)],.017,black,True)
box('Wheel hub',(-.245,-.362,.836),(.085,.292,.112),black,.038)
line('Column',[(-.249,-.362,.832),(-.514,-.362,.698)],.038,black)
box('Shelf',(1.555,0,.889),(.44,1.318,.066),black,.03)
box('Rear view',(-.04,0,1.179),(.047,.239,.074),black,.023)
# Presentation
G=studio
box('Studio ground',(0,0,-.021),(220,220,.04),floor)
def aim(o,P,at=(0,0,.62)):
 o.location=P;o.rotation_euler=(Vector(at)-Vector(P)).to_track_quat('-Z','Y').to_euler()
def soft(n,p,w,h,e):
 d=D.lights.new(n,'AREA');d.shape='RECTANGLE';d.energy=e;d.size=w;d.size_y=h
 o=add(n,d);aim(o,p);o.visible_glossy=(n!='Strip')
soft('Top strip',(0,1,6),4,.72,155)
soft('Key',(1,-3,6),4,2.1,390)
soft('Strip',(1,4,2.1),5,.58,250)
soft('Front',(-5,-1,3),1.2,2,150)
soft('Rim',(5,-1,3),2,3,215)
def cam(n,P,l):
 o=add(n,D.cameras.new(n));o.data.lens=l;aim(o,P);return o
# perimeter cyclorama
grid('Sweep',[[(r*cos(a),r*sin(a),z) for a in seq(0,2*pi,96)[:-1]] for r,z in [(10+4*sin(t),-.001+4*(1-cos(t))) for t in seq(0,pi/2,36)]+[(14,15)]],floor,False,True)
sc.camera=cam('Hero',(-6.45,-5.22,1.82),62)
cam('Hatch',(5.97,-5.6,1.95),61)
c=cam('Elevation',(0,-7,.69),65);c.data.type='ORTHO';c.data.ortho_scale=4.8
sc.world=D.worlds.get('EG studio') or D.worlds.new('EG studio');sc.world.use_nodes=True
sc.world.node_tree.nodes.get('Background').inputs[0].default_value=(.33,.35,.38,1)
if sc.objects.get('Light'):sc.objects['Light'].hide_render=True
sc.render.engine='CYCLES';sc.cycles.samples=12;sc.cycles.use_denoising=True
sc.render.resolution_x=960;sc.render.resolution_y=540;sc.render.resolution_percentage=100
sc.render.image_settings.file_format='PNG'
sc.view_settings.view_transform='AgX';sc.view_settings.look='AgX - Medium High Contrast'
for a in bpy.context.screen.areas:
 if a.type=='VIEW_3D':
  v=a.spaces.active;v.region_3d.view_perspective='CAMERA';v.overlay.show_overlays=False;v.shading.color_type='MATERIAL';v.shading.type='SOLID';v.shading.show_cavity=True
# Model origin between axles, on the ground
G=car
base=add('Honda Civic EG',None);base.empty_display_type='PLAIN_AXES';base.empty_display_size=.18
for o in car.all_objects:
 if o!=base and o.get('civic_eg_auto') and not o.parent:o.parent=base
bpy.ops.object.select_all(action='DESELECT')
base.select_set(True);bpy.context.view_layer.objects.active=base
sc.camera.data.passepartout_alpha=1
print(len(sc.objects))
