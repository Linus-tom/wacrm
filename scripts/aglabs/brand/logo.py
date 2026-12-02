import io, json, math, sys
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.boundsPen import BoundsPen
from fontTools.pens.recordingPen import RecordingPen
import uharfbuzz as hb

def load(path, wght):
    f = TTFont(path)
    f = instantiateVariableFont(f, {"wght": wght})
    buf = io.BytesIO(); f.save(buf)
    return f, buf.getvalue()

def contour_bounds(gs, g, dx):
    rp = RecordingPen(); gs[g].draw(TransformPen(rp, (1, 0, 0, -1, dx, 0)))
    contours, cur = [], []
    for op, args in rp.value:
        if op == "moveTo": cur = [args[0]]
        elif op in ("lineTo",): cur.append(args[0])
        elif op in ("qCurveTo", "curveTo"): cur.extend([a for a in args if a is not None])
        elif op in ("closePath", "endPath"): contours.append(cur); cur = []
    bs = []
    for c in contours:
        xs = [p[0] for p in c]; ys = [p[1] for p in c]
        bs.append((min(xs), min(ys), max(xs), max(ys)))
    return bs

def build(path, wght, text, tracking, bubble_index=None, dot_index=None):
    f, data = load(path, wght)
    upm = f["head"].unitsPerEm
    face = hb.Face(data); font = hb.Font(face)
    b = hb.Buffer(); b.add_str(text); b.guess_segment_properties(); hb.shape(font, b, {"kern": True})
    gs = f.getGlyphSet(); order = f.getGlyphOrder()
    x = 0; main = []; accent = []; boxes = []
    for i, (info, pos) in enumerate(zip(b.glyph_infos, b.glyph_positions)):
        g = order[info.codepoint]
        pen = SVGPathPen(gs); gs[g].draw(TransformPen(pen, (1, 0, 0, -1, x + pos.x_offset, 0)))
        bp = BoundsPen(gs); gs[g].draw(TransformPen(bp, (1, 0, 0, -1, x + pos.x_offset, 0)))
        boxes.append(bp.bounds)
        if i == dot_index:
            rp = RecordingPen(); gs[g].draw(TransformPen(rp, (1, 0, 0, -1, x + pos.x_offset, 0)))
            cons, cur = [], []
            for op, args in rp.value:
                cur.append((op, args))
                if op in ("closePath", "endPath"): cons.append(cur); cur = []
            def area(c):
                pts = [a for op, args in c for a in args if a is not None]
                xs = [p[0] for p in pts]; ys = [p[1] for p in pts]
                return (max(xs)-min(xs))*(max(ys)-min(ys)), (min(xs), min(ys), max(xs), max(ys))
            dot = min(cons, key=lambda c: area(c)[0])
            for c in cons:
                pen = SVGPathPen(gs)
                for op, args in c: getattr(pen, op)(*args)
                (accent if c is dot else main).append(pen.getCommands())
            _, (dx0, dy0, dx1, dy1) = area(dot)
            cx = (dx0+dx1)/2; cy = (dy0+dy1)/2; R = (dx1-dx0)/2
            p1 = (cx - R*0.15, cy + R*0.80); p2 = (cx - R*0.85, cy + R*0.30)
            tip = (cx - R*1.05, cy + R*1.20)
            accent.append(f"M{p1[0]:.1f} {p1[1]:.1f}Q{cx - R*0.6:.1f} {cy + R*1.15:.1f} {tip[0]:.1f} {tip[1]:.1f}Q{cx - R*0.95:.1f} {cy + R*0.75:.1f} {p2[0]:.1f} {p2[1]:.1f}Z")
            x += pos.x_advance + tracking * upm
            bp = BoundsPen(gs); gs[g].draw(TransformPen(bp, (1, 0, 0, -1, x - pos.x_advance - tracking*upm + pos.x_offset, 0))); boxes.append(bp.bounds)
            continue
        if i == bubble_index:
            accent.append(pen.getCommands())
            cb = contour_bounds(gs, g, x + pos.x_offset)
            outer = max(cb, key=lambda r: (r[2]-r[0])*(r[3]-r[1])); inner = min(cb, key=lambda r: (r[2]-r[0])*(r[3]-r[1]))
            cx = (outer[0]+outer[2])/2; cy = (outer[1]+outer[3])/2
            R = (outer[2]-outer[0])/2; Ry = (outer[3]-outer[1])/2
            r = (inner[2]-inner[0])/2; ry = (inner[3]-inner[1])/2
            mid = lambda th, k=0.5: (cx + (r + (R-r)*k)*math.cos(th), cy + (ry + (Ry-ry)*k)*math.sin(th))
            th1, th2, tht = math.radians(100), math.radians(165), math.radians(128)
            p1 = mid(th1, 0.55); p2 = mid(th2, 0.55)
            tip = (cx + R*1.30*math.cos(tht) - R*0.10, cy + Ry*1.30*math.sin(tht) + Ry*0.06)
            c1 = (cx + R*1.06*math.cos(math.radians(118)), cy + Ry*1.06*math.sin(math.radians(118)))
            c2 = (cx + R*1.04*math.cos(math.radians(148)), cy + Ry*1.04*math.sin(math.radians(148)))
            accent.append(f"M{p1[0]:.1f} {p1[1]:.1f}Q{c1[0]:.1f} {c1[1]:.1f} {tip[0]:.1f} {tip[1]:.1f}Q{c2[0]:.1f} {c2[1]:.1f} {p2[0]:.1f} {p2[1]:.1f}Z")
        else:
            main.append(pen.getCommands())
        x += pos.x_advance + tracking * upm
    xs = [bx for bx in boxes if bx]
    x0 = min(bx[0] for bx in xs); y0 = min(bx[1] for bx in xs); x1 = max(bx[2] for bx in xs); y1 = max(bx[3] for bx in xs)
    if accent:
        # include the tail tip in the box
        import re
        nums = [float(n) for n in re.findall(r"-?\d+\.?\d*", accent[-1])]
        pts = list(zip(nums[0::2], nums[1::2]))
        x0 = min(x0, *[p[0] for p in pts]); y1 = max(y1, *[p[1] for p in pts])
    return {"main": " ".join(main), "accent": " ".join(accent), "box": [x0, y0, x1, y1]}

if __name__ == "__main__":
    print(json.dumps(build(sys.argv[1], float(sys.argv[2]), sys.argv[3], float(sys.argv[4]), int(sys.argv[5]) if len(sys.argv) > 5 else None)))
