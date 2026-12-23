"""Generate an editable four-unit floor, fitted rooms, egress core and Cycles AO.
Run with blender -b --factory-startup --python-exit-code 1 -P design/build_interiors.py
"""
from pathlib import Path
import sys, json
import bpy
from math import pi, sin, cos, radians
from mathutils import Vector
sys.path.insert(0,str(Path(__file__).resolve().parent))
import build_estate as kit
from build_estate import Mesh, ASSETS, DESIGN, scene, spawn, perim, srgb

# Unique interior finishes. The realtime material shaders also read their indices.
finishes=[
 ('Wall • linen','e1dbcd',.59), ('Graphite plinth','3f444c',.43),
 ('White oak','c1834a',.44), ('Walnut','573a2c',.43),
 ('Linen • alabaster','fbf2df',.76),('Linen • moss','2e7771',.8),
 ('Cushion • cognac','c88747',.65),('Cushion • antique gold','e7bd75',.27),
 ('Tile • stone','aba9a3',.5),('Terrazzo','dfdfd9',.43),
 ('Joinery • charcoal','27333e',.42),('Nickel','999e9f',.3),
 ('Marble • ivory','f7e9d5',.32),('Paint • teal','1e5961',.6),
 ('Timber parquet','c19067',.4),('Glass • frost','87bec2',.25),
 ('Light • linen','ffd694',.4),('Light • halo','57ebff',.4),
 ('Brass','bf8945',.26),('Steel • smoked','677784',.34),
 ('Leaf','49875e',.75),('Leaf • sage','7b9d6a',.7),
 ('Floor • terrazzo','8d9aa5',.36),('Core • structure','384451',.58),
 ('Balcony • wood','8f6041',.54),('Screen','131b27',.14),
 ('Sandstone','c0b49d',.51),('Bath porcelain','f5f5f3',.28),
 ('Cut edge','edf1ed',.67),('Cotton • slate','557081',.7),
 ('Rug','cdbca1',.89),('Green velvet','437575',.79)]
kit.matlib.clear()
for index,(title,c,roughness) in enumerate(finishes):
    mat=bpy.data.materials.new(f'{index:02d} · {title}')
    mat.use_nodes=True
    mat.diffuse_color=srgb(c)
    bs=mat.node_tree.nodes.get('Principled BSDF')
    bs.inputs['Base Color'].default_value=srgb(c)
    bs.inputs['Roughness'].default_value=roughness
    if index in [7,11,18,19]:
        bs.inputs['Metallic'].default_value=.66
    if index in [16,17]:
        bs.inputs['Emission Strength'].default_value=2.4
        bs.inputs['Emission Color'].default_value=srgb(c)
    kit.matlib.append(mat)

class Fitout(Mesh):
    def cylinder(self,x,y,z,r,h,m,steps=12):
        ring=[(x+cos(i*2*pi/steps)*r,y+sin(i*2*pi/steps)*r) for i in range(steps)]
        self.prism(ring,z,h,m)
    def soft(self,x,y,z,w,d,h,m,r=.068):
        r=min(r,min(w,d,h)*.46)
        shape=[]
        for a,zz in zip([.45,0,.12,.47,.86],[0,.18,.65,.91,1.]):
            shape.append([(x+s,y+t,z+zz*h) for s,t in perim(w-r*a*2,d-r*a*2,max(.008,r*(1.-a)),3)])
        for j in range(len(shape)-1):
            p=shape[j]; q=shape[j+1]
            for i in range(len(p)):
                self.face([p[i-1],p[i],q[i],q[i-1]],m)
        self.face(shape[-1],m)
        self.face(shape[0][::-1],m)
    def plant(self,x,y,size,base=0.):
        self.cylinder(x,y,base,.17*size,.31*size,26)
        self.cylinder(x,y,base+.31*size,.15*size,.013,3)
        for i in range(9):
            a=i*2.4
            hh=(1.14-i*.057)*size
            k=(.12+i*.035)*size
            mid=Vector((x+cos(a)*k*.36,y+sin(a)*k*.36,base+hh*.83))
            tip=Vector((x+cos(a)*k,y+sin(a)*k,base+hh*(1.-i*.034)))
            root=Vector((x,y,base+.31*size))
            w=Vector((-sin(a),cos(a),0))*.088*size
            self.face([root,mid+w,tip,mid-w],20+i%2)
    def wall(self,x,y,w,d,h=2.87):
        self.box(x,y,0,w,d,h,0)
        self.box(x,y,0,w+.018,d+.018,.103,3)
        self.box(x,y,h,w+.003,d+.003,.046,28)
    def sidetable(self,x,y):
        self.box(x,y,.04,.61,.55,.38,3,r=.03)
        self.box(x,y,.42,.61,.55,.045,2)
        self.cylinder(x,y,.466,.084,.048,18)
        self.cylinder(x,y,.51,.018,.16,18)
        self.cylinder(x,y,.645,.128,.17,16)
    def bench(self,x,y):
        self.box(x,y,.136,.45,.47,.29,2,r=.06)
        self.soft(x,y,.419,.48,.48,.12,6)
        self.box(x,y+.208,.41,.485,.08,.42,3,r=.026)
    def book(self,x,y,z,m):
        self.box(x,y,z,.21,.16,.043,m)
        self.box(x+.014,y-.013,z+.042,.17,.11,.026,4)
    def closet(self,x,y,w,d,h,side=False):
        b=self.box
        b(x,y,0,w,d,h,3)
        count=max(2,round((d if side else w)/.49))
        span=(d if side else w)/count
        for i in range(count):
            delta=(i+.5-count*.5)*span
            if side:
                b(x-w/2-.014,y+delta,.11,.038,span-.026,h-.12,2)
                b(x-w/2-.045,y+delta+.1,.73,.024,.022,.55,18)
            else:
                b(x+delta,y+d/2+.013,.11,span-.027,.033,h-.12,2)
                b(x+delta+.106,y+d/2+.045,.73,.024,.02,.51,18)
        b(x,y,h,w,d,.045,26)
    def wc(self,x,y):
        self.box(x,y,.08,.43,.71,.32,27,r=.2)
        self.box(x,y+.046,.4,.46,.61,.064,27,r=.218)
        self.box(x,y-.255,.27,.45,.195,.46,27,r=.046)
    def basin(self,x,y,w=1.12):
        self.box(x,y,.18,w,.53,.61,3)
        self.box(x,y,.79,w+.055,.58,.062,12,r=.047)
        self.box(x,y,.85,.48,.366,.111,27,r=.126)
        self.box(x,y,.953,.41,.283,.009,8,r=.102)
        self.cylinder(x,y-.216,.85,.026,.236,11)
        self.box(x,y-.149,1.066,.05,.174,.048,11)

def apartment():
    f=Fitout('Apartment')
    b=f.box
    # x 3.1–16.1, y 0–7.1. Offset assembled at object level.
    b(6.52,3.54,-.255,13.04,7.08,.255,14)
    b(6.52,7.78,-.245,13.04,1.43,.255,24)
    b(13.52,4.245,-.245,1,8.49,.255,24)
    b(7,8.48,-.246,14.04,.1,.2,17)
    b(13.99,4.23,-.246,.1,8.48,.2,17)
    b(7.,8.43,.006,14.,.054,.66,15)
    b(13.96,4.21,.006,.06,8.43,.66,15)
    b(7,8.43,.662,14,.069,.046,1)
    b(13.96,4.21,.662,.073,8.43,.046,1)
    # Perimeter walls, apartment entrance and panorama window sills.
    f.wall(6.52,.049,13.04,.092)
    f.wall(.088,.398,.17,.79)
    f.wall(.09,4.51,.17,5.12)
    f.wall(.95,7.,1.9,.16,.74)
    f.wall(4.52,7.,1.64,.16,.74)
    f.wall(7.54,7.,3.63,.16,.74)
    f.wall(11.18,7.,3.55,.16,.74)
    f.wall(12.94,3.52,.16,7.01,.74)
    for x in [.08,1.91,3.68,5.85,7.59,9.36,11.08,12.94]:
        b(x,7.,.78,.095,.128,2.14,10)
    for y in [.16,2.21,4.63,6.9]: b(12.94,y,.78,.13,.11,2.15,10)
    for x,w in [(2.89,5.48),(7.59,3.48),(11.15,3.49)]:
        b(x,7.,2.89,w,.12,.08,1)
    # Entry door swung open, with matching walnut frames.
    for y in [.79,1.95]:b(.093,y,0,.18,.081,2.35,3)
    b(.59,.825,0,1.09,.068,2.2,3)
    b(.94,.754,.98,.22,.033,.047,7)
    # Spines, bathroom, private corridor and secondary bedroom.
    for y,d in [(.558,1.1),(2.494,.53),(5.51,3.14)]: f.wall(5.82,y,.14,d)
    f.wall(7.53,2.63,3.41,.137)
    for x,w in [(6.127,.66),(8.37,1.97)]: f.wall(x,3.989,w,.14)
    f.wall(9.36,1.288,.16,2.57)
    f.wall(9.36,5.354,.16,3.29)
    f.wall(9.62,2.21,.48,.15)
    f.wall(11.995,2.21,2.08,.15)
    # Master bath, guest lavatory and wet areas.
    for x,y,w,d in [(7.59,1.36,3.38,2.4),(11.15,1.13,3.38,2.)]:
        b(x,y,.002,w,d,.02,8)
    for x in (8.66,12.3):
        b(x,1.1,.025,.986,1.79,.08,9,r=.076)
        b(x-.49,.83,.1,.037,1.31,1.77,15)
        b(x-.49,.83,1.87,.042,1.31,.042,11)
        b(x+.28,.253,.1,.035,.035,1.86,19)
        b(x+.28,.45,1.94,.026,.426,.035,11)
        f.cylinder(x+.28,.63,1.925,.136,.03,19)
    for x in (7.64,11.31):f.wc(x,.61)
    for x in (6.56,10.174):f.basin(x,.433)
    # Kitchen, induction hob, sink, linear lighting and peninsula.
    b(3.51,.457,0,4.11,.69,.87,2)
    b(3.51,.458,.87,4.16,.74,.077,12,r=.05)
    for i in range(7):b(1.824+i*.53,.818,.13,.48,.035,.71,3)
    b(2.49,.475,.948,.67,.427,.022,11,r=.08)
    b(2.49,.475,.97,.55,.33,.014,19,r=.046)
    f.cylinder(2.45,.23,.934,.023,.34,11)
    b(2.45,.301,1.255,.052,.175,.038,11)
    b(4.17,.476,.954,.83,.485,.023,25,r=.056)
    for x in [3.99,4.39]:f.cylinder(x,.48,.979,.14,.012,19)
    b(5.126,.461,.03,.82,.736,2.17,19,r=.04)
    b(5.14,.848,.85,.61,.03,.05,11)
    # Dining table and four chairs.
    b(3.93,2.162,0,1.27,.32,.728,3,r=.08)
    b(3.93,2.162,.728,1.88,.9,.087,12,r=.261)
    for x in [3.46,4.396]:
        for s in [-1,1]:
            y=2.162+s*.686
            b(x,y,.066,.395,.419,.342,2,r=.084)
            f.soft(x,y,.384,.49,.46,.1,6)
            b(x,y+s*.215,.4,.49,.066,.47,2,r=.03)
            f.cylinder(x,2.162+s*.23,.818,.136,.018,27)
    f.plant(3.92,2.18,.4,.825)
    # Living room: textured rug, modular L sofa, stone tables and media wall.
    b(2.51,4.967,.006,3.01,2.92,.029,30,r=.13)
    b(3.792,4.85,.09,1.09,2.91,.245,5,r=.11)
    for j in range(3):
        f.soft(3.736,3.93+j*.927,.32,1.,.913,.202,5)
        f.soft(4.198,3.931+j*.926,.472,.269,.923,.46,5)
    for y in [3.46,6.22]: f.soft(3.79,y,.323,1.17,.151,.354,5)
    f.soft(2.944,5.767,.088,.75,.91,.396,5)
    f.soft(3.83,5.737,.512,.366,.478,.294,7)
    f.soft(3.86,4.134,.522,.297,.46,.342,4)
    for x,y,r,t in [(2.27,4.734,.53,.408),(1.995,5.39,.36,.34)]:
        f.cylinder(x,y,.043,r*.68,t-.043,3,18)
        f.cylinder(x,y,t,r,.055,12,22)
    f.book(2.215,4.666,.464,6)
    b(.367,4.738,.12,.411,2.716,.266,2)
    b(.4,4.738,.38,.496,2.72,.056,12)
    b(.205,4.755,.723,.078,2.143,1.179,1)
    b(.257,4.755,.764,.029,2.053,1.089,25)
    f.plant(.741,6.353,1.39)
    f.plant(5.32,3.66,1.18)
    f.plant(4.49,7.86,1.21)
    # Master bedroom, upholstered bed, duvet, reading lights, dressing table.
    b(11.27,4.73,.009,2.66,2.911,.041,30,r=.193)
    b(12.8,4.743,.025,.173,3.66,1.08,3)
    b(11.611,4.743,.161,2.241,2.032,.203,3,r=.083)
    f.soft(11.61,4.743,.357,2.193,1.946,.27,4,.114)
    f.soft(11.312,4.743,.573,1.73,1.996,.204,4,.091)
    f.soft(10.843,4.743,.751,.581,2.004,.085,29,.039)
    for sign in (-1,1):
        f.soft(12.384,4.743+sign*.473,.629,.461,.833,.203,4)
        f.sidetable(12.37,4.74+sign*1.468)
    f.closet(9.738,5.46,.552,2.61,2.044,True)
    b(11.12,2.564,0,1.27,.4,.716,3)
    b(11.12,2.564,.716,1.34,.458,.046,12)
    f.plant(11.46,2.57,.38,.761)
    # Guest room with single bed, desk, chair.
    b(8.565,5.55,.122,1.225,2.16,.293,2)
    f.soft(8.565,5.55,.405,1.24,2.134,.25,4)
    f.soft(8.565,4.929,.568,1.253,.97,.133,31)
    f.soft(8.557,6.298,.656,.883,.411,.19,4)
    b(6.301,5.653,.665,.661,2.07,.136,2)
    for y in [4.697,6.601]:b(6.295,y,0,.598,.065,.668,3)
    f.bench(7.177,5.671)
    f.book(6.34,5.94,.808,5)
    f.plant(6.233,6.41,.349,.802)
    return f.finish()

def vertical_core():
    m=Fitout('Circulation')
    b=m.box
    b(0,0,-.267,6.198,16.99,.267,22)
    b(0,0,-.465,34.2,17.05,.18,10,r=.42)
    b(0,0,-.287,34.22,17.06,.035,17,r=.4)
    # Two lift cabins, doors, control panels and a mechanical riser behind.
    for s in [-1,1]:
        x=1.422*s
        b(x,4.489,.004,2.463,2.615,.118,19)
        m.wall(s*2.772,4.428,.228,3.023)
        b(x,5.79,0,2.571,.185,2.866,19)
        b(x,5.672,.9,2.274,.035,.058,17)
        b(x,5.673,.986,2.263,.036,.082,11)
        b(x,4.311,.127,2.195,2.05,.046,9)
        for sign in (-1,1):
            b(x+sign*.966,2.976,0,.527,.28,2.91,1)
            b(x+sign*.342,2.952,0,.678,.11,2.37,19)
            b(x+sign*.689,2.791,0,.038,.095,2.38,17)
            b(x+sign*.983,2.797,1.1,.074,.04,.178,16)
        b(x,2.98,2.366,1.456,.23,.537,1)
        b(x,2.853,2.483,.538,.048,.16,17)
        m.plant(2.551*s,2.371,.981)
    m.wall(0,4.41,.35,3.093)
    b(0,6.447,.01,5.6,1.046,1.109,23)
    for j in range(8):b(-2.28+j*.645,6.447,1.129,.344,.8,.19,19)
    # Return stair with two runs and a half landing, ten risers per flight.
    for side in [-1,1]:
        m.wall(side*1.709,-4.597,.237,5.13)
        b(2.317*side,-4.96,.017,1.038,4.288,1.71,23)
        for j in range(4):b(2.32*side,-6.68+j*.945,1.731,.81,.69,.11,19)
        for j in range(10):
            t=j if side<0 else 9-j
            z=(10 if side>0 else 0)*.18+j*.18
            y=-2.337-.312*t
            b(.809*side,y,.04+z,1.4,.323,.143,8)
            b(.809*side,y+.143*(-side),z+.18,1.401,.031,.02,16)
            b(.123*side,y,.12+z,.032,.036,.847,11)
        a=.941 if side<0 else 4.38
        e=2.64
        m.bar((.119*side,-2.337,a),(.119*side,-5.208,e),.055,.055,18)
    b(0,-5.939,1.629,3.15,1.317,.199,8)
    m.wall(0,-6.93,3.19,.2)
    b(0,-8.126,-.179,6.21,.26,.88,15)
    b(0,8.126,-.179,6.21,.26,.88,15)
    b(0,.453,.016,3.992,2.76,.04,1,r=.17)
    b(0,.453,.058,3.915,2.697,.022,9,r=.147)
    return m.finish()

def lightmap_unwrap(mesh, size):
    # Project each face in its own longest-edge tangent basis. Unlike the material
    # coordinates, this UV set must have no overlap. Pack into padded shelves.
    islands=[]
    for poly in mesh.polygons:
        vv=[mesh.vertices[i].co.copy() for i in poly.vertices]
        edges=[p-vv[i-1] for i,p in enumerate(vv)]
        axis=max(edges,key=lambda x:x.length_squared).normalized()
        tangent=poly.normal.cross(axis).normalized()
        u=[p.dot(axis) for p in vv]
        v=[p.dot(tangent) for p in vv]
        w=max(u)-min(u); h=max(v)-min(v)
        u0=min(u);v0=min(v)
        points=[(s-u0,t-v0) for s,t in zip(u,v)]
        if h>w: w,h=h,w;points=[(t,s) for s,t in points]
        islands.append((w,h,list(poly.loop_indices),points))
    islands.sort(key=lambda rect:(-rect[1],-rect[0]))
    def place(scale):
        x=y=line=0;layout=[]
        for w,h,idx,uv in islands:
            width=max(2.,w*scale)
            height=max(2.,h*scale)
            W=int(width)+8;H=int(height)+8
            if W>size:return None
            if x+W>size:
                x=0;y+=line;line=0
            if y+H>size:return None
            layout.append((x+3.5,y+3.5,width/max(w,.00001),height/max(h,.00001)))
            x+=W
            line=max(line,H)
        return layout
    lo=0.;hi=300.
    for _ in range(16):
        test=(lo+hi)*.5
        if place(test):lo=test
        else:hi=test
    positions=place(lo)
    if not positions:raise RuntimeError('Atlas too small for UV islands')
    layer=mesh.uv_layers.new(name='Lightmap')
    for (x,y,a,b),(_,__,indices,uv) in zip(positions,islands):
        for i,(u,v) in zip(indices,uv):
            layer.data[i].uv=((x+u*a)/size,(y+v*b)/size)
    print('UV2',mesh.name,len(positions),'islands',round(lo,2),'texels / metre', flush=True)
    mesh.uv_layers.active_index=2
    layer.active_render=True

def bake(ob,size,path):
    for other in scene.objects:
        other.hide_render=other!=ob
        other.select_set(other==ob)
    bpy.context.view_layer.objects.active=ob
    image=bpy.data.images.new(path.stem,width=size,height=size,alpha=False,float_buffer=False)
    image.colorspace_settings.name='Non-Color'
    for mat in ob.data.materials:
        nodes=mat.node_tree.nodes
        img=nodes.new('ShaderNodeTexImage')
        img.image=image
        img.location=(-500,-400)
        img.select=True;nodes.active=img
    scene.cycles.samples=48
    scene.render.bake.use_clear=True
    bpy.ops.object.bake(type='AO',target='IMAGE_TEXTURES',margin=3,margin_type='EXTEND',uv_layer='Lightmap')
    image.filepath_raw=str(path)
    image.file_format='PNG'
    image.save()
    print('BAKED',path,path.stat().st_size,flush=True)
    for mat in ob.data.materials:
        mat.node_tree.nodes.remove(mat.node_tree.nodes.active)
    ob.data.uv_layers.active_index=0
    ob.data.uv_layers[0].active_render=True

def make():
    scene.render.engine='CYCLES'
    prefs=bpy.context.preferences.addons['cycles'].preferences
    try:
        prefs.compute_device_type='OPTIX'
        prefs.refresh_devices()
        for device in prefs.devices:device.use=device.type=='OPTIX'
        if any(d.use for d in prefs.devices):scene.cycles.device='GPU'
    except Exception as e:
        print('Cycles CPU fallback',str(e))
    print('Cycles device:',scene.cycles.device,flush=True)
    apt=apartment()
    core=vertical_core()
    unit=spawn('Apartment',apt)
    hub=spawn('Circulation',core)
    for ob,n in [(unit,2048),(hub,1024)]:
        lightmap_unwrap(ob.data,n)
        bake(ob,n,ASSETS/(ob.name.lower()+'_ao.png'))
    for ob in scene.objects:ob.hide_render=False
    bpy.ops.export_scene.gltf(filepath=str(ASSETS/'plans.glb'),export_format='GLB',export_materials='NONE',
        export_texcoords=True,export_normals=True,export_animations=False,export_yup=True)
    unit.location=(3.1,0,0)
    unit.name='Suite A'
    for suffix,x,y in [('B',-1,1),('C',-1,-1),('D',1,-1)]:
        other=spawn('Suite '+suffix,apt,(3.1*x,0,0))
        other.scale=(x,y,1)
    bpy.ops.export_scene.gltf(filepath=str(DESIGN/'Floorplan.glb'),export_format='GLB',export_materials='EXPORT',
        export_texcoords=True,export_normals=True,export_animations=False,export_yup=True)
    camera=bpy.data.cameras.new('Orthographic plan')
    cam=spawn('Section',camera,(8,-27,49))
    camera.type='ORTHO'
    camera.ortho_scale=42.8
    camera.clip_end=800
    cam.rotation_euler=(Vector((0,0,.7))-cam.location).to_track_quat('-Z','Y').to_euler()
    scene.camera=cam
    scene.world=bpy.data.worlds.new('Soft daylight')
    scene.world.color=(.44,.56,.7)
    for x,y,z,energy,color,size in [(-6,-8,16,4800,(1.,.87,.72),16),(11,5,14,3600,(.94,.96,1.),13)]:
        source=bpy.data.lights.new('Lightbox','AREA')
        source.energy=energy;source.size=size;source.color=color
        lamp=spawn('Lightbox',source,(x,y,z))
        lamp.rotation_euler=(Vector((0,0,0))-lamp.location).to_track_quat('-Z','Y').to_euler()
    scene.render.resolution_x=2560;scene.render.resolution_y=1560
    scene.render.resolution_percentage=100
    scene.cycles.samples=48
    scene.cycles.use_denoising=True
    for s in bpy.data.screens:
        for a in s.areas:
            if a.type=='VIEW_3D':
                a.spaces.active.region_3d.view_perspective='CAMERA'
                a.spaces.active.overlay.show_overlays=False
                a.spaces.active.shading.color_type='MATERIAL'
    bpy.ops.wm.save_as_mainfile(filepath=str(DESIGN/'Floorplan.blend'),compress=True)
    if '--proof' in sys.argv:
        scene.render.filepath=str(ROOT/'../../work/interior-cycles.png')
        bpy.ops.render.render(write_still=True)
    print('FINISHED',len(apt.polygons),len(core.polygons),flush=True)
ROOT=kit.ROOT
make()

