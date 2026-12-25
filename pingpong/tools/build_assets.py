# 把图图立绘的三层（身体 / 上臂 / 前臂）、像素调色板和音效打包成 assets.js（data URI，离线也能用）
# 用法：python3 tools/build_assets.py   需要 Pillow、numpy
import base64, io, json, os, sys
import numpy as np
from PIL import Image, ImageDraw
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(HERE)
sys.path.insert(0, HERE); import rig
Q = 0.6
layers = rig.build(os.path.join(ROOT, '..', 'portraits', 'tutu.png'))
W, H = layers[0].size; w, h = round(W * Q), round(H * Q)
sheet = Image.new('RGBA', (w * 3, h))
def shrink(im):                                  # 预乘 alpha 再缩，边缘不发黑
    a = np.asarray(im).astype(float); a[..., :3] *= a[..., 3:] / 255
    c = [np.asarray(Image.fromarray(a[..., i].astype(np.float32), 'F').resize((w, h), Image.BOX)) for i in range(4)]
    al = np.maximum(c[3], 1e-3); o = np.stack([c[0] * 255 / al, c[1] * 255 / al, c[2] * 255 / al, c[3]], -1)
    return Image.fromarray(np.clip(o, 0, 255).round().astype(np.uint8), 'RGBA')
for i, l in enumerate(layers): sheet.paste(shrink(l), (i * w, 0))
buf = io.BytesIO(); sheet.save(buf, 'PNG', optimize=True)
# 调色板：缩到游戏里的大小后做 k-means
src = Image.open(os.path.join(ROOT, '..', 'portraits', 'tutu.png')).convert('RGBA').resize((60, 151), Image.BOX)
px = np.asarray(src).astype(float).reshape(-1, 4); px = px[px[:, 3] > 160][:, :3]
g = px @ [.3, .59, .11]; px = np.clip((g[:, None] + (px - g[:, None]) * 1.25 - 128) * 1.12 + 124, 0, 255)
rng = np.random.default_rng(7); K = 26; c = [px[rng.integers(len(px))]]
for _ in range(K - 1):
    d = np.min([((px - q) ** 2).sum(1) for q in c], 0); c.append(px[np.argmax(d * rng.random(len(px)) ** .3)])
c = np.array(c)
for _ in range(40):
    lab = np.argmin(((px[:, None] - c[None]) ** 2).sum(2), 1)
    c = np.array([px[lab == i].mean(0) if (lab == i).any() else c[i] for i in range(K)])
pal = ['#%02x%02x%02x' % tuple(int(round(v)) for v in q) for q in sorted(c.tolist(), key=sum)]
snd = {f[:-4]: base64.b64encode(open(os.path.join(ROOT, 'sounds', f), 'rb').read()).decode() for f in sorted(os.listdir(os.path.join(ROOT, 'sounds'))) if f.endswith('.wav')}
with open(os.path.join(ROOT, 'assets.js'), 'w') as f:
    f.write('// 自动生成：python3 tools/build_assets.py。立绘来自 portraits/tutu.png；音效来自 Kenney（CC0，见 sounds/CREDITS.txt）。\n')
    f.write('const PP_ASSETS = ' + json.dumps({'w': w, 'h': h, 'q': Q, 'pal': pal, 'sheet': 'data:image/png;base64,' + base64.b64encode(buf.getvalue()).decode(), 'snd': snd}, indent=1) + ';\n')
print(w, h, len(buf.getvalue()), pal, os.path.getsize(os.path.join(ROOT, 'assets.js')))
