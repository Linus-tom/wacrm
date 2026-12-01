# Turns the JSON printed by export-bloub.ts into src/aglabs/assistant/avatar-data.ts.
#   python3 scripts/aglabs/avatar/avatar_data.py bloub.json src/aglabs/assistant/avatar-data.ts
import json,math,re,sys
d=json.load(open(sys.argv[1]))
# Half-closed rest faces (sleepy) come squashed in the matrix; bake that into a
# shorter capsule so the felt pad is laid on its real size, never squashed
# (bloub restCapsule + unsquash).
for faces in d['faces'].values():
    for eyes in faces.values():
        for e in eyes:
            o=e['open']
            if o<1:
                a,b,c,dd=e['m'][:4]
                e['w']*=math.hypot(a,b)/math.hypot(a,b/o); e['h']*=math.hypot(c,dd)/math.hypot(c,dd/o)
                e['m'][1]=b/o; e['m'][3]=dd/o
SH=[('squircle','squircle'),('circle','cercle'),('pebble','galet'),('capsule','capsule'),('triangle','triangle'),('hexagon','hexagone'),('cloud','nuage'),('square','carre'),('diamond','losange'),('pentagon','pentagone'),('ghost','fantome'),('jellyfish','meduse'),('octopus','poulpe')]
EY=[('oval','attentif'),('neutral','neutre'),('round','surpris'),('wide','excite'),('happy','heureux'),('laugh','hilare'),('angry','colere'),('sad','triste'),('scared','effraye'),('suspicious','mefiant'),('confused','confus'),('curious','curieux'),('proud','fier'),('shy','timide'),('bored','blase'),('sleepy','somnolent')]
def rp(p): return re.sub(r'(-?\d+)\.(\d)\d*',lambda m: m.group(1) if m.group(2)=='0' else f'{m.group(1)}.{m.group(2)}',p)
L=['// AG LABS: avatar geometry, generated from bloub (MIT, github.com/NorbertBodziony/bloub;',
'// see docs/aglabs/avatar.md). Each shape is the engine outline at rest (radius 100,',
'// centred at 0). Each face is the two eyes at rest with the gaze centred: a capsule',
'// w x h centred at 0, placed by matrix(a b c d e f). Generated: do not edit by hand.','',
'export type Eye = readonly [w: number, h: number, a: number, b: number, c: number, d: number, e: number, f: number];','',
'export const SHAPE_PATHS = {']
for o,t in SH: L.append(f'  {o}: "{rp(d["shapes"][t])}",')
L+=['} as const;','','export type ShapeId = keyof typeof SHAPE_PATHS;','',
'/** Grey plush body of each shape: public/aglabs/plush/<file>.webp */','export const PLUSH_FILES: Record<ShapeId, string> = {']
for o,t in SH: L.append(f'  {o}: "{t}",')
L+=['};','','export const EYE_IDS = ['+', '.join(f'"{o}"' for o,_ in EY)+'] as const;','export type EyesId = (typeof EYE_IDS)[number];','',
'export const FACES: Record<ShapeId, Record<EyesId, readonly [Eye, Eye]>> = {']
for o,t in SH:
    L.append(f'  {o}: {{')
    for eo,et in EY:
        arr=', '.join('['+', '.join(str(round(v,2)) for v in [e['w'],e['h'],*e['m']])+']' for e in d['faces'][t][et])
        L.append(f'    {eo}: [{arr}],')
    L.append('  },')
L+=['};','',"/** The felt pad image is this many times the eye's short side (bloub's GENERIC_PAD). */",
f'export const PAD_K = {{ w: {round(d["pad"]["kw"],4)}, h: {round(d["pad"]["kh"],4)} }} as const;']
open(sys.argv[2],'w').write('\n'.join(L)+'\n')
