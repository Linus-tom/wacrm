"""AG LABS: the product wordmark as SVG paths (src/aglabs/brand.ts).

Nunito ExtraBold (OFL), lowercase, tight tracking, and one letter as an
indigo speech bubble, the mascot's shape. Paths instead of a web font: no
font request and no flash. Run:

  curl -sLo /tmp/Nunito.ttf "https://github.com/google/fonts/raw/main/ofl/nunito/Nunito%5Bwght%5D.ttf"
  uv run --with fonttools --with uharfbuzz python3 scripts/aglabs/brand/wordmark.py tom 1 -

Arguments: the word, the index of the "o" that becomes the bubble (or -),
the index of the "i" whose dot becomes the bubble (or -).
"""
import json
import re
import sys

sys.path.insert(0, __file__.rsplit("/", 1)[0])
from logo import build  # noqa: E402

text = sys.argv[1]
bubble = None if sys.argv[2] == "-" else int(sys.argv[2])
dot = None if sys.argv[3] == "-" else int(sys.argv[3])
r = build("/tmp/Nunito.ttf", 800, text, -0.035, bubble, dot)


def rounded(d: str) -> str:
    return re.sub(r"-?\d+\.\d+", lambda m: f"{float(m.group()):.0f}", d)


x0, y0, x1, y1 = r["box"]
pad = 6
print(json.dumps({
    "viewBox": f"{x0 - pad:.0f} {y0 - pad:.0f} {x1 - x0 + 2 * pad:.0f} {y1 - y0 + 2 * pad:.0f}",
    "main": rounded(r["main"]),
    "accent": rounded(r["accent"]),
}, indent=2))
