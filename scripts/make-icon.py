from PIL import Image, ImageDraw
import math, os

SIZE = 512
img = Image.new('RGBA', (SIZE, SIZE), (0, 0, 0, 0))

# gradient background
grad = Image.new('RGBA', (SIZE, SIZE))
gp = grad.load()
c1 = (91, 124, 250)
c2 = (124, 92, 245)
for y in range(SIZE):
    for x in range(SIZE):
        t = (x + y) / (2 * SIZE - 2)
        gp[x, y] = (
            int(c1[0] + (c2[0] - c1[0]) * t),
            int(c1[1] + (c2[1] - c1[1]) * t),
            int(c1[2] + (c2[2] - c1[2]) * t),
            255,
        )

mask = Image.new('L', (SIZE, SIZE), 0)
md = ImageDraw.Draw(mask)
radius = int(SIZE * 0.23)
md.rounded_rectangle([0, 0, SIZE - 1, SIZE - 1], radius=radius, fill=255)
img.paste(grad, (0, 0), mask)

d = ImageDraw.Draw(img)

# subtle top highlight
hl = Image.new('RGBA', (SIZE, SIZE), (0, 0, 0, 0))
hd = ImageDraw.Draw(hl)
hd.ellipse([-SIZE * 0.35, -SIZE * 0.75, SIZE * 1.35, SIZE * 0.42], fill=(255, 255, 255, 26))
img.alpha_composite(Image.composite(hl, Image.new('RGBA', (SIZE, SIZE), (0, 0, 0, 0)), mask))

# shield
cx, cy = SIZE / 2, SIZE / 2 + 6
w = SIZE * 0.46
h = SIZE * 0.54
top = cy - h * 0.52
pts = [
    (cx, top),
    (cx + w / 2, top + h * 0.13),
    (cx + w / 2, top + h * 0.50),
    (cx + w * 0.36, top + h * 0.78),
    (cx, top + h),
    (cx - w * 0.36, top + h * 0.78),
    (cx - w / 2, top + h * 0.50),
    (cx - w / 2, top + h * 0.13),
]
d.polygon(pts, fill=(255, 255, 255, 255))

# inner shield cut (gradient-ish translucent)
inner_scale = 0.80
ipts = [(cx + (x - cx) * inner_scale, cy + (y - cy) * inner_scale) for (x, y) in pts]
d.polygon(ipts, fill=(104, 108, 248, 255))

# check mark
lw = int(SIZE * 0.075)
p1 = (cx - w * 0.22, cy + h * 0.02)
p2 = (cx - w * 0.03, cy + h * 0.20)
p3 = (cx + w * 0.26, cy - h * 0.14)
d.line([p1, p2], fill=(255, 255, 255, 255), width=lw)
d.line([p2, p3], fill=(255, 255, 255, 255), width=lw)
for p in (p1, p2, p3):
    r = lw / 2
    d.ellipse([p[0] - r, p[1] - r, p[0] + r, p[1] + r], fill=(255, 255, 255, 255))

out_dir = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'assets')
os.makedirs(out_dir, exist_ok=True)
img.resize((256, 256), Image.LANCZOS).save(os.path.join(out_dir, 'icon.png'))
img.save(os.path.join(out_dir, 'icon.ico'), sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)])
print('icon written to', out_dir)
