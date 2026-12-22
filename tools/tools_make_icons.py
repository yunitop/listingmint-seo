"""ListingMint — generate PWA icons (192 / 512 / maskable 512 / apple-touch 180)."""
from PIL import Image, ImageDraw
import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'icons')
os.makedirs(OUT, exist_ok=True)

C_TOP = (16, 185, 129)      # emerald-500
C_BOTTOM = (4, 120, 87)     # emerald-700
EMERALD = (4, 120, 87, 255)
WHITE = (255, 255, 255, 255)


def bezier(p0, p1, p2, p3, n=44):
    pts = []
    for i in range(n + 1):
        t = i / n
        mt = 1 - t
        x = mt ** 3 * p0[0] + 3 * mt ** 2 * t * p1[0] + 3 * mt * t ** 2 * p2[0] + t ** 3 * p3[0]
        y = mt ** 3 * p0[1] + 3 * mt ** 2 * t * p1[1] + 3 * mt * t ** 2 * p2[1] + t ** 3 * p3[1]
        pts.append((x, y))
    return pts


def leaf_polygon(x0, y0, size):
    """Leaf inside a size×size box at (x0, y0). Two cubic beziers meet at the tips."""
    def P(u, v):
        return (x0 + u * size, y0 + v * size)

    c1 = bezier(P(0.15, 0.85), P(0.13, 0.42), P(0.42, 0.17), P(0.85, 0.16))
    c2 = bezier(P(0.85, 0.16), P(0.82, 0.60), P(0.58, 0.86), P(0.15, 0.85))
    return c1 + c2


def gradient(n):
    img = Image.new('RGB', (n, n))
    px = img.load()
    for y in range(n):
        for x in range(n):
            t = (x + y) / (2 * (n - 1))
            px[x, y] = (
                int(C_TOP[0] + (C_BOTTOM[0] - C_TOP[0]) * t),
                int(C_TOP[1] + (C_BOTTOM[1] - C_TOP[1]) * t),
                int(C_TOP[2] + (C_BOTTOM[2] - C_TOP[2]) * t),
            )
    return img


def draw_mark(draw, n, scale=1.0, ox=0.0, oy=0.0):
    box = n * 0.7 * scale
    x0 = (n - box) / 2 + ox * n
    y0 = (n - box) / 2 + oy * n
    draw.polygon(leaf_polygon(x0, y0, box), fill=WHITE)
    w = max(2, int(box * 0.055))
    a = (x0 + 0.19 * box, y0 + 0.81 * box)
    b = (x0 + 0.64 * box, y0 + 0.36 * box)
    draw.line([a, b], fill=EMERALD, width=w)
    r = w / 2
    for (px, py) in (a, b):
        draw.ellipse([px - r, py - r, px + r, py + r], fill=EMERALD)
    # little stem
    s0 = (x0 + 0.15 * box, y0 + 0.85 * box)
    s1 = (x0 + 0.08 * box, y0 + 0.93 * box)
    draw.line([s0, s1], fill=EMERALD, width=w)
    for (px, py) in (s0, s1):
        draw.ellipse([px - r, py - r, px + r, py + r], fill=EMERALD)


def make_icon(n, path, maskable=False):
    grad = gradient(n).convert('RGBA')
    if maskable:
        img = grad
        d = ImageDraw.Draw(img)
        draw_mark(d, n, scale=0.66)
    else:
        img = Image.new('RGBA', (n, n), (0, 0, 0, 0))
        mask = Image.new('L', (n, n), 0)
        md = ImageDraw.Draw(mask)
        md.rounded_rectangle([0, 0, n - 1, n - 1], radius=int(n * 0.225), fill=255)
        img.paste(grad, (0, 0), mask)
        d = ImageDraw.Draw(img)
        draw_mark(d, n, scale=0.72)
    img.save(path, optimize=True)
    print('wrote', path, n)


def make_apple(n, path):
    grad = gradient(n).convert('RGBA')
    d = ImageDraw.Draw(grad)
    draw_mark(d, n, scale=0.70)
    grad.convert('RGB').save(path, optimize=True)
    print('wrote', path, n)


make_icon(192, os.path.join(OUT, 'icon-192.png'))
make_icon(512, os.path.join(OUT, 'icon-512.png'))
make_icon(512, os.path.join(OUT, 'icon-maskable-512.png'), maskable=True)
make_apple(180, os.path.join(OUT, 'apple-touch-icon.png'))
