# Builds public/aglabs/plush/<file>.webp (384 px, grey) for the Pelúcia finish.
#   uv run --with numpy --with pillow --with scipy python scripts/aglabs/avatar/bodies.py \
#     <bloub>/src/plush/assets <bubble.png> <bubble.json> public/aglabs/plush
# bloub's grey bodies are cleaned at the rim: fibres that stray from the body are
# dropped and the fringe takes the body's local tone, so tinted avatars keep a soft
# edge with no pale halo. The speech bubble is open-bot-avatar's "chat" rendered
# with its fluffy material (front view, no eyes, grey), brought to bloub's grey.
import json, os, sys
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter

SRC, BUBBLE_PNG, BUBBLE_JSON, OUT = sys.argv[1:5]
FILES = ['squircle', 'cercle', 'galet', 'capsule', 'triangle', 'hexagone', 'nuage', 'carre',
         'losange', 'pentagone', 'fantome', 'meduse', 'poulpe']
GREY = 0.553  # bloub's median grey (GRIS): the tint lands the chosen color on it
# Must match avatar_data.py: our units = (oba - O) * S; bodies are framed on [-158, 158].
S, O, HALF = 2.37, (50.0, 50.3), 158.0


def smoothstep(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0, 1)
    return t * t * (3 - 2 * t)


def clean(g, a):
    env = gaussian_filter(a, 4.0)
    a1 = a * smoothstep(0.22, 0.55, env)
    w = gaussian_filter(a1 * a1, 6.0)
    local = gaussian_filter(g * a1 * a1, 6.0) / np.maximum(w, 1e-6)
    return local + (g - local) * np.clip(a1, 0, 1) ** 1.5, a1


def save(g, a, name):
    # premultiplied 2x2 box: exact half size, no ringing at the rim
    h, w = a.shape
    r = np.dstack([g * a, g * a, g * a, a]).reshape(h // 2, 2, w // 2, 2, 4).mean(axis=(1, 3))
    al = r[..., 3]
    col = np.where(al > 1e-4, r[..., 0] / np.maximum(al, 1e-4), 0)
    rgba = np.round(np.clip(np.dstack([col, col, col, al]), 0, 1) * 255).astype(np.uint8)
    Image.fromarray(rgba, 'RGBA').save(f'{OUT}/{name}.webp', 'WEBP', quality=86, method=6, exact=True)


def grey(path):
    im = np.array(Image.open(path).convert('RGBA')).astype(np.float64) / 255
    return im[..., 0], im[..., 3]


os.makedirs(OUT, exist_ok=True)
for f in FILES:
    save(*clean(*grey(f'{SRC}/forme-{f}.webp')), f)

meta = json.load(open(BUBBLE_JSON))
src = np.array(Image.open(BUBBLE_PNG).convert('RGBA')).astype(np.float64) / 255
src[..., :3] *= src[..., 3:4]
n = src.shape[0]
T = 768
px = n / (2 * meta['radius'])
k = px * (2 * HALF) / (T * S)
cx = (-HALF / S + O[0] - (meta['cx'] - meta['radius'])) * px
cy = (-HALF / S + O[1] - (meta['cy'] - meta['radius'])) * px
ch = [np.array(Image.fromarray(src[..., i].astype(np.float32), 'F').transform(
    (T, T), Image.AFFINE, (k, 0, cx, 0, k, cy), resample=Image.BICUBIC, fillcolor=0)) for i in range(4)]
a = np.clip(ch[3], 0, 1)
g = np.where(a > 1e-4, ch[0] / np.maximum(a, 1e-4), 0)
core = a > 0.98
m = np.median(g[core])
# its pile is lit more evenly than bloub's: same median, a little more relief
g = np.clip(GREY + (g - m) * 1.3, 0, 1)
save(*clean(g, a), 'balao')
print('ok')
