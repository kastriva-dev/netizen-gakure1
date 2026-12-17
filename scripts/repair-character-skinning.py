import bpy, math, os, traceback
from mathutils import Vector

ROOT = r'D:\Kastriva\Netizen gakure 2\app'
SRC = os.path.join(ROOT, 'Netizen-Gakure-Assets', 'Characters', 'Rigged-Output')
OUT = os.path.join(SRC, 'WeightFix-Temp')
FILES = ['Male-Young-Rigged.glb','Female-Rigged.glb','Female-Hijab-Rigged.glb','Male-Adult-Rigged.glb']

def clamp01(x): return max(0.0,min(1.0,x))
def smooth(a,b,x):
    t=clamp01((x-a)/max(1e-6,b-a)); return t*t*(3.0-2.0*t)
def point_segment_distance(p,a,b):
    ab=b-a; denom=ab.length_squared
    if denom<1e-12: return (p-a).length
    t=clamp01((p-a).dot(ab)/denom)
    return (p-(a+ab*t)).length

def blend_to(a,b,t): return {**{k:v*(1-t) for k,v in a.items()}, **{k:b.get(k,0)*t for k,v in a.items()}, **{k:v*t for k,v in b.items() if k not in a}}
def chain_weights(names,dists,sigma=.035):
    raw=[math.exp(-((d/sigma)**2)) for d in dists]
    total=sum(raw)
    return {name:value/total for name,value in zip(names,raw)} if total>1e-12 else {names[0]:1.0}

def body_weights(q):
    if q < .47: return {'Hips':1.0}
    if q < .55:
        t=smooth(.47,.55,q); return {'Hips':1-t,'Spine':t}
    if q < .69:
        t=smooth(.55,.69,q); return {'Spine':1-t,'Chest':t}
    if q < .80:
        t=smooth(.69,.80,q); return {'Chest':1-t,'Neck':t}
    if q < .88:
        t=smooth(.80,.88,q); return {'Neck':1-t,'Head':t}
    return {'Head':1.0}

def retarget_weights(mesh, armature, character_name):
    groups={g.name:g for g in mesh.vertex_groups}
    required=['Hips','Spine','Chest','Neck','Head','Shoulder_L','UpperArm_L','LowerArm_L','Hand_L','Shoulder_R','UpperArm_R','LowerArm_R','Hand_R','UpperLeg_L','LowerLeg_L','Foot_L','UpperLeg_R','LowerLeg_R','Foot_R']
    missing=[n for n in required if n not in groups]
    if missing: raise RuntimeError(f'{character_name}: missing groups {missing}')
    boneData={b.name:(b.head_local.copy(),b.tail_local.copy()) for b in armature.data.bones}
    armChains={s:['Shoulder_'+s,'UpperArm_'+s,'LowerArm_'+s,'Hand_'+s] for s in ['L','R']}
    legChains={s:['UpperLeg_'+s,'LowerLeg_'+s,'Foot_'+s] for s in ['L','R']}
    vertices=mesh.data.vertices
    inverseArm=armature.matrix_world.inverted()
    pts=[inverseArm @ (mesh.matrix_world @ v.co) for v in vertices]
    zmin=min(p.z for p in pts); zmax=max(p.z for p in pts); height=zmax-zmin
    if height<1e-6: raise RuntimeError(f'{character_name}: degenerate character bounds')
    yCenter=(min(p.y for p in pts)+max(p.y for p in pts))/2
    sigma=.036
    indexList=list(range(len(vertices)))
    # Clear the source groups; reuse identical names to preserve the skin binding.
    for v in vertices:
        for membership in list(v.groups):
            mesh.vertex_groups[membership.group].remove([v.index])
    arm_masks=[]; leg_masks=[]; foot_counts={'L':0,'R':0}; hand_counts={'L':0,'R':0}
    for vertex,p in zip(vertices,pts):
        q=clamp01((p.z-zmin)/height)
        base=body_weights(q)
        masks={}; distances={}
        for side in ['L','R']:
            for kind,chain in [('arm',armChains[side]),('leg',legChains[side])]:
                dists=[point_segment_distance(p,*boneData[n]) for n in chain]
                d=min(dists); distances[(kind,side)]=d
                # Full limb influence close to its joint line, blend cleanly to torso.
                masks[(kind,side)]=1.0-smooth(.018,.064,d)
        total=sum(masks.values())
        if total>.96:
            factor=.96/total
            masks={k:v*factor for k,v in masks.items()}; total=.96
        weights={name:value*(1-total) for name,value in base.items()}
        for side in ['L','R']:
            arm_names=armChains[side]; arm_dist=[point_segment_distance(p,*boneData[n]) for n in arm_names]
            arm_mix=chain_weights(arm_names,arm_dist,sigma)
            am=masks[('arm',side)]
            for name,value in arm_mix.items(): weights[name]=weights.get(name,0)+am*value
            leg_names=legChains[side]; leg_dist=[point_segment_distance(p,*boneData[n]) for n in leg_names]
            leg_mix=chain_weights(leg_names,leg_dist,sigma)
            lm=masks[('leg',side)]
            for name,value in leg_mix.items(): weights[name]=weights.get(name,0)+lm*value
        # The imported GLBs are Z-up in Blender, with the feet at the low end
        # of Z and left/right separated along Y. The foot bones point forward,
        # so a distance-only skinning pass misses much of the shoe geometry.
        # Bind the shoe sole/toe region directly to its side's foot bone.
        if q < .105:
            side='L' if p.y >= yCenter else 'R'
            weights={'Foot_'+side:1.0}
        # Preserve the distal hand mass on the matching hand bone even where
        # the imported arm's centerline bends away from the palm geometry.
        hand_distances={s:point_segment_distance(p,*boneData['Hand_'+s]) for s in ['L','R']}
        hand_side=min(hand_distances,key=hand_distances.get)
        if hand_distances[hand_side] < .055 and q >= .16:
            hand_weight=max(.82,weights.get('Hand_'+hand_side,0.0))
            weights['Hand_'+hand_side]=hand_weight
            weights['LowerArm_'+hand_side]=max(weights.get('LowerArm_'+hand_side,0.0),1.0-hand_weight)
        # Four influences is the glTF limit; discard tiny residuals and normalize.
        weights={n:w for n,w in weights.items() if w>1e-5}
        weights=dict(sorted(weights.items(),key=lambda item:item[1],reverse=True)[:4])
        for side in ['L','R']:
            if weights.get('Foot_'+side,0)>.15: foot_counts[side]+=1
            if weights.get('Hand_'+side,0)>.15: hand_counts[side]+=1
        total=sum(weights.values()) or 1.0
        for name,value in weights.items(): groups[name].add([vertex.index],value/total,'REPLACE')
    # Verify all current vertex weights are normalized and limb extremities received influence.
    sums=[]; maxInfluences=0
    for vertex in vertices:
        total=0; count=0
        for membership in vertex.groups:
            total+=membership.weight; count+=1
        sums.append(total); maxInfluences=max(maxInfluences,count)
    if min(sums)<.999 or max(sums)>1.001: raise RuntimeError(f'{character_name}: invalid normalized weights {min(sums)}..{max(sums)}')
    if min(foot_counts.values())<30 or min(hand_counts.values())<20:
        raise RuntimeError(f'{character_name}: insufficient foot/hand weights {foot_counts} / {hand_counts}')
    print('WEIGHTS',character_name,'vertices',len(vertices),'height',round(height,4),'foot',foot_counts,'hand',hand_counts,'max influences',maxInfluences)

os.makedirs(OUT,exist_ok=True)
for filename in FILES:
    try:
        bpy.ops.wm.read_factory_settings(use_empty=True)
        source=os.path.join(SRC,filename)
        bpy.ops.import_scene.gltf(filepath=source)
        armature=next(o for o in bpy.context.scene.objects if o.type=='ARMATURE')
        meshes=[o for o in bpy.context.scene.objects if o.type=='MESH' and len(o.data.vertices)>1000]
        if len(meshes)!=1: raise RuntimeError(f'{filename}: expected one character mesh, found {len(meshes)}')
        mesh=meshes[0]
        character_name=filename.replace('-Rigged.glb','')
        retarget_weights(mesh,armature,character_name)
        # Keep the source armature and mesh only. The imported Icosphere is a helper object.
        bpy.ops.object.select_all(action='DESELECT')
        mesh.select_set(True); armature.select_set(True); bpy.context.view_layer.objects.active=armature
        output=os.path.join(OUT,filename)
        bpy.ops.export_scene.gltf(filepath=output,export_format='GLB',use_selection=True,export_animations=True,export_nla_strips=True,export_force_sampling=True,export_apply=False,export_skins=True,export_yup=True,export_image_format='AUTO',export_materials='EXPORT')
        print('EXPORTED',output,os.path.getsize(output))
    except Exception:
        traceback.print_exc(); raise
