"""Build the Yunqi modular architecture kit, standalone GLB and editable Blender master.
Run in an isolated Blender process, never in a scene with existing user work:
blender --background --factory-startup --python-exit-code 1 --python design/build_estate.py
"""
import bpy
from math import sin, cos, pi, sqrt, atan2, hypot
from mathutils import Vector
from pathlib import Path
from random import Random
import sys, json

if not bpy.app.background or '--factory-startup' not in sys.argv:
    raise RuntimeError("Run from a separate factory-startup background process")

ROOT = Path(__file__).resolve().parent.parent
ASSETS = ROOT / "src" / "assets"
DESIGN = ROOT / "design"
H = 3.6
rng = Random(817)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.unit_settings.system = 'METRIC'
scene.render.fps = 24
bpy.context.preferences.filepaths.save_version = 0

# These material IDs are also carried in TEXCOORD_1 to batch the realtime asset.
PALETTE = [
    ('Pearl brushed aluminium', 'd5d6d5', .48, .27, 0),
    ('Graphite', '263040', .66, .39, 0),
    ('Champagne anodized', 'bf9465', .64, .24, 0),
    ('Acoustic fins', '5b6678', .6, .35, 0),
    ('Suite lightbox', 'bdac9a', .09, .31, 1.9),
    ('Architectural glass', '254465', .56, .13, 0),
    ('Aqua trace', '25dffc', .3, .18, 3.7),
    ('Warm strip', 'ffd499', .15, .23, 5.1),
    ('Pale line', 'dcfaff', .15, .25, 2.7),
    ('PV cells', '14253b', .56, .16, 0),
    ('Living roof', '547a4b', .05, .82, 0),
    ('Quartz panels', 'a7abaf', .16, .45, 0),
    ('Timber', 'b08454', .2, .47, 0),
    ('Photon rails', '65e9ff', .29, .19, 3.1),
    ('Tinted balustrade', '456684', .42, .12, 0),
    ('Aviation light', 'ff6142', .19, .18, 9),
    ('Ice fillet', '83faff', .22, .13, 7),
    ('Shopfront', 'daa667', .09, .31, 2.3),
    ('Porcelain', 'e5d6bc', .21, .53, 0),
    ('Pool', '49cbca', .26, .13, .64),
    ('Dark grooves', '0b1727', .25, .45, 0),
    ('Steel sculpture', 'bed4e2', .94, .12, 0),
    ('Headlight', 'e1f9ff', .02, .15, 12),
    ('Tail light', 'ff3511', .02, .15, 9),
]
def srgb(c):
    return [((int(c[i:i+2],16)/255.+.055)/1.055)**2.4 for i in (0,2,4)] + [1.]

matlib = []
interior = bpy.data.images.load(str(ASSETS/'suites.png'))
for i,(name,base,metal,rough,power) in enumerate(PALETTE):
    mat=bpy.data.materials.new(f'{i:02d} · {name}')
    mat.use_nodes=True
    mat.diffuse_color=srgb(base)
    nodes=mat.node_tree.nodes
    bs=nodes.get('Principled BSDF')
    bs.inputs['Metallic'].default_value=metal
    bs.inputs['Roughness'].default_value=rough
    bs.inputs['Base Color'].default_value=srgb(base)
    bs.inputs['Emission Color'].default_value=srgb(base)
    bs.inputs['Emission Strength'].default_value=power
    if i in (4,17):
        img=nodes.new('ShaderNodeTexImage')
        img.location=(-560,260)
        img.image=interior
        mat.node_tree.links.new(img.outputs['Color'],bs.inputs['Base Color'])
        mat.node_tree.links.new(img.outputs['Color'],bs.inputs['Emission Color'])
    matlib.append(mat)

def perim(w,d,r=0,steps=4):
    x=w/2
    y=d/2
    if not r:
        return [(-x,-y),(x,-y),(x,y),(-x,y)]
    path=[]
    for k,(a,b) in enumerate([(x-r,-y+r),(x-r,y-r),(-x+r,y-r),(-x+r,-y+r)]):
        for j in range(steps+1):
            t=(k-1+j/steps)*pi/2
            path.append((a+cos(t)*r,b+sin(t)*r))
    return path

class Mesh:
    def __init__(self,name):
        self.name=name;self.points=[];self.faces=[];self.attrs=[]
    def face(self,pts,mat,uv=None,seed=None):
        if seed is None: seed=rng.random()
        if uv is None:
            if len(pts)==4:
                w=(Vector(pts[1])-Vector(pts[0])).length
                h=(Vector(pts[3])-Vector(pts[0])).length
                uv=[(0,0),(w,0),(w,h),(0,h)]
            else:
                uv=[(p[0],p[1]) for p in pts]
        i=len(self.points)
        self.points.extend(pts)
        self.faces.append(tuple(range(i,i+len(pts))))
        self.attrs.append((mat,uv,seed))
    def box(self,x,y,z,w,d,h,m,angle=0,r=0,steps=4,caps=True):
        ring=perim(w,d,r,steps)
        ring=[(x+a*cos(angle)-b*sin(angle),y+b*cos(angle)+a*sin(angle)) for a,b in ring]
        self.prism(ring,z,h,m,caps)
    def prism(self,ring,z,h,m,caps=True):
        top=[(a,b,z+h) for a,b in ring]
        bottom=[(a,b,z) for a,b in ring]
        if caps:
            self.face(top,m,ring)
            self.face(bottom[::-1],m,ring[::-1])
        for i in range(len(ring)):
            self.face([bottom[i-1],bottom[i],top[i],top[i-1]],m)
    def ring(self,x,y,z,w,d,h,r,thick,m,steps=4):
        a=perim(w,d,r,steps)
        b=perim(w-2*thick,d-2*thick,max(.001,r-thick),steps)
        for j in range(len(a)):
            p=[(x+v[0],y+v[1],z) for v in [a[j-1],a[j],b[j],b[j-1]]]
            t=[(u,v,z+h) for u,v,_ in p]
            self.face([p[0],p[1],t[1],t[0]],m)
            self.face([p[2],p[3],t[3],t[2]],m)
            self.face(t,m)
            self.face(p[::-1],m)
    def bar(self,p,q,w,h,m):
        x,y,z=p;xx,yy,zz=q
        if abs(zz-z)<.0001:
            self.box((x+xx)/2,(y+yy)/2,z,hypot(xx-x,yy-y),w,h,m,atan2(yy-y,xx-x))
        else:
            direction=(Vector(q)-Vector(p)).normalized()
            a=direction.orthogonal().normalized()*w*.5
            b=direction.cross(a).normalized()*h*.5
            ring=[a+b,-a+b,-a-b,a-b]
            for j in range(4):
                self.face([Vector(p)+ring[j-1],Vector(p)+ring[j],Vector(q)+ring[j],Vector(q)+ring[j-1]],m)
    def glazing(self,p,q,z,h,count,material=4):
        v0=Vector(p);v1=Vector(q);v=(v1-v0)/count
        for j in range(count):
            a=v0+v*j;b=a+v
            self.box(a.x,a.y,z,.12,.12,h,1)
            mid=(a+b)*.5
            self.box(mid.x,mid.y,z,.055,.055,h,1)
            tile=rng.randrange(16)
            u=tile%4;vv=tile//4
            uv=[((u+s)*.25,(vv+t)*.25) for s,t in [(.025,.025),(.975,.025),(.975,.975),(.025,.975)]]
            self.face([(a.x,a.y,z),(b.x,b.y,z),(b.x,b.y,z+h),(a.x,a.y,z+h)],material,uv)
        self.box(q[0],q[1],z,.14,.14,h,1)
    def finish(self):
        geo=bpy.data.meshes.new(self.name)
        geo.from_pydata(self.points,[],self.faces)
        ids=sorted(set(attr[0] for attr in self.attrs))
        for m in ids:geo.materials.append(matlib[m])
        main=geo.uv_layers.new(name='Architectural')
        tags=geo.uv_layers.new(name='MaterialID')
        for p,(m,coords,seed) in zip(geo.polygons,self.attrs):
            p.material_index=ids.index(m)
            for i,coord in zip(p.loop_indices,coords):
                main.data[i].uv=coord
                tags.data[i].uv=((m+.5)/32,1.-seed)
        geo.uv_layers.active_index=0
        geo.uv_layers[0].active_render=True
        geo.update()
        assert not geo.validate(verbose=False), 'invalid topology: '+self.name
        return geo

def suite(variant):
    # Round, splayed and stepped terrace typologies share an identical 3.6 m structural datum.
    m=Mesh('Suite'+str(variant))
    b=m.box
    w=[35.4,36.8,34.4][variant]
    d=[17.1,18.2,17.9][variant]
    r=[2.9,3.6,1.55][variant]
    res=[5,6,2][variant]
    b(0,0,0,w,d,.23,0,r=r,steps=res)
    b(0,0,.23,w-.27,d-.27,.067,1,r=r-.14,steps=res)
    b(0,0,.297,w-.54,d-.54,.033,11,r=r-.27,steps=res)
    # Architectural glass: 16 apartment interior UV allocations, two panes per bay.
    x=w/2-1.55; y=d/2-2.05
    for s in [-1,1]:
        # Front/back window ribbons with a recessed elevator spine.
        m.glazing((-s*(x-.52),-s*y),(-s*2.1,-s*y),.33,3.25,4)
        m.glazing((s*2.1,-s*y),(s*(x-.52),-s*y),.33,3.25,4)
        m.glazing((s*x,-s*(y-.52)),(s*x,s*(y-.52)),.33,3.25,3)
        b(0,s*y,.31,4.3,.72,H-.31,5)
        for k in range(-3,4):
            b(k*.49,s*(y+.5),.31,.105,.28,H-.31,2 if variant!=2 else 0)
        for a in (-1,1):
            b(a*(x-.26),s*(y-.26),.3,.82,.83,H-.3,1)
            b(a*2.14,s*(y+.22),.33,.4,1,H-.33,2)
            b(a*9.2,s*(y+.38),.34,.38,1,H-.34,0)
            b(a*(w/2-1.25),s*1.84,.32,.94,.23,H-.32,0)
            # Linear wall washers along the soffit and a thin cove.
            b(a*8.3,s*(y+.41),H-.19,11.8,.12,.065,7)
            b(a*8.3,s*(y+.41),H-.13,12.4,.45,.13,1)
            b(a*(w*.5-.94),s*2.6,H-.16,.095,4.8,.074,8)
        # Pearl spandrels, brushed ribs, programmable luminous porcelain strips.
        for a in (-1,1):
            x1=a*(w/2-r-.28)
            b(x1,s*(d/2-.15),0,.53,.49,H,0 if variant!=2 else 2)
            b(x1,s*(d/2+.112),0,.092,.045,H,13)
            b(a*(w/2-.1),s*(d/2-r-.25),0,.4,.53,H,1)
            b(a*(w/2+.108),s*(d/2-r-.25),0,.037,.095,H,13)
        # Architectural core; slim glow reveals the cut between the paired wings.
        b(s*1.93,0,0,.28,d+.18,H,0)
        b(s*1.93,0,0,.09,d+.204,H,13)
        b(s*(w/2-.24),0,0,.5,2.5,H,3)
        for k in (-1,0,1):
            b(s*(w/2+.08),k*.58,0,.22,.135,H,2)
        b(s*(w/2+.208),0,0,.045,.055,H,13)
    # Individual floor membranes for the exploded view.
    b(0,0,H-.075,w-.72,d-.72,.075,11,r=r-.36,steps=res)
    m.prism(perim(w-.38,d-.38,r-.19,res),.34,.72,14,caps=False)
    m.prism(perim(w-.34,d-.34,r-.17,res),1.06,.062,2,caps=False)
    m.prism(perim(w+.026,d+.026,r+.013,res),.115,.057,6,caps=False)
    return m.finish()

def podium(variant):
    m=Mesh('Lobby'+str(variant));b=m.box
    w=[35.4,36.8,34.4][variant]
    b(0,0,0,w+1.4,19,.22,11,r=3)
    b(0,0,H-.21,w+1.5,19,.21,1,r=3)
    b(0,0,H-.225,w+1.56,19.06,.048,7,r=3)
    for s in (-1,1):
        m.glazing((-s*15,-s*7.35),(s*15,-s*7.35),.22,H-.45,9,17)
        m.glazing((15*s,-7.35*s),(15*s,7.35*s),.22,H-.45,5,17)
        for a in (-1,1):
            b(15.55*a,7.35*s,0,1.18,1.22,H,2)
            b(4.8*a,7.58*s,.22,.69,.95,3.3,2)
            b(4.8*a,7.58*s,.3,.09,1,3.1,8)
            for i in range(8):
                b((10.5+i*.49)*a,7.7*s,.22,.16,.55,3.3,2)
        b(0,9.23*s,3.13,12.38,5.1,.24,1,r=.58)
        b(0,9.23*s,3.08,12.29,5.04,.063,7,r=.53)
        for a in (-1,1):b(a*5.3,s*10.83,.21,.21,.21,3.02,2)
        for j in range(3):b(0,s*(9.73+j*.79),0,8.8+j*.4,2.1,.23-j*.065,18)
    return m.finish()

def roof(variant):
    m=Mesh('Crown'+str(variant));b=m.box
    w=[35.4,36.8,34.4][variant]+.8
    d=[17.1,18.2,17.9][variant]+.6
    r=[3.1,3.9,1.85][variant]
    b(0,0,0,w,d,.3,1,r=r)
    b(0,0,.3,w+.22,d+.22,.1,16,r=r+.11)
    b(0,0,.4,w+.28,d+.28,.29,0,r=r+.14)
    b(0,0,.69,w-.28,d-.28,.07,12,r=r-.14)
    m.ring(0,0,.76,w-.37,d-.37,.68,r-.185,.2,14)
    m.ring(0,0,1.44,w-.31,d-.31,.085,r-.155,.24,8)
    # Cantilevered sky lounge and a floating illuminated halo.
    deck=[3.25,5.2,3.9][variant]
    b(0,0,.76,13.5,7.1,deck,5,r=1.2)
    b(0,0,deck+.76,15.1,8.6,.36,1,r=1.5)
    b(0,0,deck+1.12,15.2,8.7,.17,6,r=1.57)
    b(0,0,deck+1.29,14.98,8.48,.31,0,r=1.46)
    b(0,0,deck+1.61,11.5,6.7,.16,3,r=1.14)
    for s in (-1,1):
        for i in range(8):
            b(-4.8+i*1.37,s*3.64,.77,.115,.4,deck,2)
        for i in range(6):
            b(s*3, -2.3+i*.88,deck+1.77,5.6,.57,.24,1)
        for a in (-1,1):
            for k in range(5):
                h=deck+2.1-k*.53
                b((7.56+k*.49)*a,s*3.22,.76,.18,.29,h,0 if k%2==0 else 2)
                b((7.56+k*.49)*a,s*3.42,.76,.085,.04,h,13)
            b(a*7.65,s*6.65,.78,13.2,.94,.68,10,r=.41)
            b(a*7.65,s*6.08,.76,13.6,.12,.33,7)
        # PV racks / sky pools alternate by residential tower.
        b(s*12.94,0,.76,5.82,9.4,.46,1,r=.8)
        if s>0 or variant==2:
            for j in range(6):
                b(s*12.94,-3.85+1.54*j,1.22,5.6,1.46,.11,9)
        else:
            b(s*12.94,0,1.22,5.53,9.04,.1,19,r=.67)
            m.ring(s*12.94,0,1.31,5.57,9.13,.055,.71,.09,6)
        b(s*7.57,3.22,deck+2.89,.16,.16,.16,15)
    if variant==1:
        m.ring(0,0,deck+2.38,22,12,.25,4,.59,8,8)
        m.ring(0,0,deck+2.64,22.02,12.02,.1,4,.58,6,8)
        for s in [-1,1]:
            b(s*6.3,0,deck+1.6,.34,11.68,.8,0)
            b(s*6.3,0,deck+1.6,.1,.1,2.8,2)
            b(s*6.3,0,deck+4.4,.14,.14,.27,15)
    return m.finish()

def portal():
    m=Mesh("Gate"); b=m.box
    # Stacked wing roofs, bronze lamellae and carved stone plinth.
    for side in [-1,1]:
        b(side*10.93,0,.04,10.5,4.2,.44,11,r=.5)
        b(side*10.93,0,.48,10.26,3.86,3.93,1,r=.35)
        b(side*10.93,0,.52,10.23,3.96,.18,7)
        for j in range(22):
            b((6.29+.43*j)*side,0,.67,.124,4.14,3.74,2)
        b(5.94*side,0,0,.56,5,5.03,11)
        b(5.94*side,0,0,.088,5.1,4.89,13)
        b(12*side,0,4.34,14.3,5.5,.45,3,r=.58)
        b(12*side,0,4.79,14.34,5.53,.124,6,r=.61)
    b(0,0,4.67,25.67,7.54,.26,12,r=.79)
    b(0,0,4.93,26,7.84,.12,7,r=.8)
    b(0,0,5.05,26.17,8,.57,1,r=.96)
    b(0,0,5.62,25.68,7.51,.136,2,r=.89)
    for j in range(-12,13):
        b(j*.9,0,4.56,.12,7.43,.17,2)
    b(0,-4,4.83,9.74,.27,1.26,1,r=.11)
    b(0,-4,6.09,9.74,.27,.062,8,r=.11)
    return m.finish()

def loop():
    # A continuous double-twist ribbon with inset light inlays.
    m=Mesh('Orbit')
    def v(a,b,s):
        offset=b*cos(1.5*a)+s*sin(1.5*a)
        return (5.05*cos(a)+offset*cos(a),2.55*sin(2*a)+b*sin(1.5*a)-s*cos(1.5*a),4.6+4.33*sin(a)+offset*sin(a))
    segments=146
    for j in range(segments):
        a=2*pi*j/segments;t=2*pi*(j+1)/segments
        for sign in [-1,1]:
            def ribbon(p,q,idx,rev=False):
                points=[v(a,*p),v(t,*p),v(t,*q),v(a,*q)]
                m.face(points[::-1] if rev else points,idx)
            ribbon((-.52,sign*.15),(.52,sign*.15),21,sign<0)
            ribbon((sign*.52,-.15),(sign*.52,.15),6,sign>0)
            ribbon((-.037,sign*.152),(.037,sign*.152),7,sign<0)
    return m.finish()

def car():
    m=Mesh("Sedan");b=m.box
    b(0,0,.19,4.55,1.95,.57,1,r=.43)
    b(0,0,.76,4.51,1.9,.16,0,r=.41)
    base=perim(3.12,1.83,.36)
    top=perim(2.03,1.62,.28)
    for j in range(len(base)):
        m.face([(base[k][0]-.06,base[k][1],.92) for k in (j-1,j)]+[(top[k][0]-.15,top[k][1],1.48) for k in (j,j-1)],5)
    b(-.15,0,1.48,2.05,1.64,.067,0,r=.28)
    for s in [-1,1]:
        b(2.281,.55*s,.69,.036,.52,.105,22)
        b(-2.283,.49*s,.67,.038,.61,.095,23)
        b(0,.99*s,.345,3.75,.027,.048,8)
        for x in (-1.5,1.5):
            for j in range(12):
                a=pi*j/6; t=a+pi/6
                r=.35; r2=.22
                def xy(theta,y,radius):return (x+cos(theta)*radius,s*y,.36+sin(theta)*radius)
                m.face([xy(a,.79,r),xy(t,.79,r),xy(t,1,r),xy(a,1,r)],20)
                m.face([xy(a,1,r),xy(t,1,r),xy(t,1,r2),xy(a,1,r2)],20)
                m.face([xy(a,1,r2),xy(t,1,r2),(x,s,.36)],3)
    return m.finish()

def lantern():
    m=Mesh('Lantern');b=m.box
    b(0,0,0,.38,.38,.31,3)
    b(0,0,.31,.16,.16,3.62,1)
    b(0,-.087,.38,.034,.03,3.47,6)
    b(0,-.46,3.89,.32,1.46,.11,2)
    b(0,-.58,3.81,.26,1.12,.094,7)
    return m.finish()

def spawn(name,mesh,pos=(0,0,0),container=None,parent=None):
    ob=bpy.data.objects.new(name,mesh)
    (container or scene.collection).objects.link(ob)
    ob.parent=parent
    ob.location=pos
    return ob


def export_estate():
    parts=[fn(i) for i in range(3) for fn in (suite,podium,roof)]
    parts.extend([portal(),loop(),car(),lantern()])
    modules={p.name:p for p in parts}
    # One copy of each kit module; the web renderer instances these across the estate.
    temp=[spawn(geo.name,geo) for geo in parts]
    bpy.ops.export_scene.gltf(filepath=str(ASSETS/'kit.glb'),export_format='GLB',export_normals=True,
                             export_texcoords=True,export_materials='NONE',export_animations=False,
                             export_yup=True,export_extras=False)
    for ob in temp:bpy.data.objects.remove(ob,do_unlink=True)
    
    specs=json.loads((ROOT/'src'/'sample.json').read_text(encoding='utf-8-sig'))
    cluster=bpy.data.collections.new('01 · Residences')
    scene.collection.children.link(cluster)
    for i,spec in enumerate(specs):
        name='B'+spec['id']
        n=spec['floors']
        parent=spawn(name,None,((i%3-1)*66,38 if i<3 else -38,.25),cluster)
        parent['floorHeight']=H
        parent['floors']=n
        parent.empty_display_type='CIRCLE'
        parent.empty_display_size=1.2
        v=[0,1,2,2,0,1][i]
        for f in range(n):
            prefix="Lobby" if f==0 else "Suite"
            ob=spawn(name+f'_F{f+1:02d}',modules[prefix+str(v)],(0,0,H*f),cluster,parent)
            ob['floor']=f+1
        spawn(name+'_Roof',modules['Crown'+str(v)],(0,0,H*n),cluster,parent)
    bpy.ops.export_scene.gltf(filepath=str(DESIGN/'Residences.glb'),export_format='GLB',export_materials='EXPORT',
                             export_texcoords=True,export_extras=True,export_animations=False,export_yup=True)
    garden=bpy.data.collections.new('02 · Thresholds')
    scene.collection.children.link(garden)
    spawn('East gate',modules['Gate'],(0,-65,.13),garden)
    spawn('Water garden | Helix',modules['Orbit'],(-5,0,.43),garden)
    for j in range(12):
        spawn('Path light',modules['Lantern'],((j-5.5)*16,68,.14),garden)
    spawn('Prototype EV',modules['Sedan'],(30,-76,-.36),garden)
    site=Mesh('Demonstration plinth')
    site.box(0,0,-.75,211,143,.89,1,r=6)
    for i in range(6):site.box((i%3-1)*66,38 if i<3 else -38,.14,44,24,.11,11,r=4)
    spawn('Building foundations',site.finish(),container=garden)
    camdata=bpy.data.cameras.new('75 mm')
    cam=spawn('Overview',camdata,(184,-311,247))
    cam.rotation_euler=(Vector((0,0,18))-cam.location).to_track_quat('-Z','Y').to_euler()
    camdata.lens=48
    scene.camera=cam
    sun=bpy.data.lights.new('Sunset','SUN')
    sun.energy=1.45;sun.angle=.19;sun.color=(1.,.74,.53)
    light=spawn('Sunset',sun)
    light.rotation_euler=(.67,-.49,-.54)
    world=bpy.data.worlds.new('Twilight')
    world.use_nodes=True
    sky=world.node_tree.nodes.new('ShaderNodeTexEnvironment')
    sky.image=bpy.data.images.load(str(ASSETS/'twilight.png'))
    world.node_tree.links.new(sky.outputs['Color'],world.node_tree.nodes.get('Background').inputs['Color'])
    world.node_tree.nodes.get('Background').inputs['Strength'].default_value=1.3
    scene.world=world
    scene.render.engine='CYCLES'
    scene.cycles.samples=64
    scene.render.resolution_x=2560
    scene.render.resolution_y=1440
    scene.render.resolution_percentage=100
    for s in bpy.data.screens:
        for a in s.areas:
            if a.type=='VIEW_3D':
                a.spaces.active.region_3d.view_perspective='CAMERA'
                a.spaces.active.overlay.show_overlays=False
                a.spaces.active.shading.color_type='MATERIAL'
                a.spaces.active.clip_end=4000
    bpy.ops.file.pack_all()
    bpy.ops.wm.save_as_mainfile(filepath=str(DESIGN/'Yunqi.blend'),compress=True)
    print('KIT_GENERATED', [(p.name,len(p.polygons)) for p in parts])

if __name__=='__main__':
    export_estate()
