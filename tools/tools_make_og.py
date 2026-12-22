"""ListingMint — generate the 1200×630 Open Graph image."""
from PIL import Image, ImageDraw, ImageFont, ImageFilter
import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FONT_BOLD = '/workspace/.fonts/Pretendard-Bold.otf'
FONT_SEMI = '/workspace/.fonts/Pretendard-SemiBold.otf'

INK = (15, 23, 42)
INK_2 = (51, 65, 85)
MUTED = (100, 116, 139)
EMERALD = (5, 150, 105)
EMERALD_DARK = (4, 120, 87)
WHITE = (255, 255, 255)

W, H = 1200, 630
img = Image.new('RGB', (W, H), (255, 255, 255))
d = ImageDraw.Draw(img)

# soft mint wash (right/bottom) + amber corner hint
wash = Image.new('RGBA', (W, H), (0, 0, 0, 0))
wd = ImageDraw.Draw(wash)
wd.ellipse([W * 0.55, -H * 0.55, W * 1.25, H * 1.15], fill=(5, 150, 105, 26))
wd.ellipse([-W * 0.25, H * 0.55, W * 0.45, H * 1.5], fill=(234, 88, 12, 18))
wd.ellipse([W * 0.78, -H * 0.25, W * 1.1, H * 0.35], fill=(16, 185, 129, 40))
wash = wash.filter(ImageFilter.GaussianBlur(70))
img = Image.alpha_composite(img.convert('RGBA'), wash).convert('RGB')
d = ImageDraw.Draw(img)


def draw_emblem(cx, cy, s):
    """Emerald rounded square with white mint leaf (same mark as the app icon)."""
    x0, y0 = cx - s / 2, cy - s / 2
    # gradient-ish: two stacked rounded rects
    d.rounded_rectangle([x0, y0, x0 + s, y0 + s], radius=int(s * 0.225), fill=EMERALD)
    d.rounded_rectangle([x0, y0, x0 + s, y0 + s * 0.48], radius=int(s * 0.225), fill=(16, 185, 129))
    d.rounded_rectangle([x0, y0 + s * 0.25, x0 + s, y0 + s * 0.5], radius=4, fill=(16, 185, 129))

    def P(u, v):
        return (x0 + u * s, y0 + v * s)

    def bez(p0, p1, p2, p3, n=36):
        pts = []
        for i in range(n + 1):
            t = i / n
            mt = 1 - t
            pts.append((
                mt ** 3 * p0[0] + 3 * mt ** 2 * t * p1[0] + 3 * mt * t ** 2 * p2[0] + t ** 3 * p3[0],
                mt ** 3 * p0[1] + 3 * mt ** 2 * t * p1[1] + 3 * mt * t ** 2 * p2[1] + t ** 3 * p3[1],
            ))
        return pts

    box = s * 0.76
    ox = (s - box) / 2
    oy = (s - box) / 2

    def Q(u, v):
        return (x0 + ox + u * box, y0 + oy + v * box)

    poly = bez(Q(0.15, 0.85), Q(0.13, 0.42), Q(0.42, 0.17), Q(0.85, 0.16)) + bez(Q(0.85, 0.16), Q(0.82, 0.60), Q(0.58, 0.86), Q(0.15, 0.85))
    d.polygon(poly, fill=WHITE)
    w = max(2, int(box * 0.055))
    a = Q(0.19, 0.81)
    b = Q(0.64, 0.36)
    d.line([a, b], fill=EMERALD_DARK, width=w)
    r = w / 2
    for (px, py) in (a, b):
        d.ellipse([px - r, py - r, px + r, py + r], fill=EMERALD_DARK)


f_brand = ImageFont.truetype(FONT_BOLD, 40)
f_title = ImageFont.truetype(FONT_BOLD, 66)
f_sub = ImageFont.truetype(FONT_SEMI, 25)
f_chip = ImageFont.truetype(FONT_BOLD, 21)
f_label = ImageFont.truetype(FONT_BOLD, 15)
f_card_title = ImageFont.truetype(FONT_SEMI, 19)
f_tag = ImageFont.truetype(FONT_SEMI, 15)
f_score = ImageFont.truetype(FONT_BOLD, 30)

# ── left: brand + headline ──
draw_emblem(112, 92, 76)
d.text((166, 70), 'ListingMint', font=f_brand, fill=INK)

d.text((66, 176), 'Listings that sell,', font=f_title, fill=INK)
d.text((66, 254), 'in one second.', font=f_title, fill=EMERALD)

d.text((70, 356), 'SEO title · 13 Etsy tags · Full description · Profit calc', font=f_sub, fill=INK_2)
d.text((70, 396), 'Free, private, 100% in your browser — no sign-up.', font=f_sub, fill=MUTED)

chips = ['Etsy', 'Shopify', 'Amazon', 'Tag Auditor', 'Profit Calc']
x = 70
for i, c in enumerate(chips):
    tw = d.textlength(c, font=f_chip)
    fill = (236, 253, 245) if i < 3 else (255, 247, 237)
    outline = (5, 150, 105) if i < 3 else (234, 88, 12)
    txt = (6, 95, 70) if i < 3 else (154, 52, 18)
    d.rounded_rectangle([x, 462, x + tw + 32, 510], radius=24, fill=fill, outline=outline, width=2)
    d.text((x + 16, 472), c, font=f_chip, fill=txt)
    x += tw + 44

d.text((70, 566), 'listingmint-seo.vercel.app', font=f_label, fill=MUTED)

# ── right: mini result card ──
cx0, cy0, cx1, cy1 = 800, 76, 1140, 590
shadow = Image.new('RGBA', (W, H), (0, 0, 0, 0))
sd = ImageDraw.Draw(shadow)
sd.rounded_rectangle([cx0, cy0 + 16, cx1, cy1 + 16], radius=30, fill=(15, 23, 42, 46))
shadow = shadow.filter(ImageFilter.GaussianBlur(22))
img = Image.alpha_composite(img.convert('RGBA'), shadow).convert('RGB')
d = ImageDraw.Draw(img)

d.rounded_rectangle([cx0, cy0, cx1, cy1], radius=30, fill=WHITE, outline=(226, 232, 240), width=2)

# card header
d.text((cx0 + 26, cy0 + 26), 'LIVE PREVIEW · ETSY', font=f_label, fill=MUTED)

# score ring
rcx, rcy, rr = cx1 - 58, cy0 + 62, 32
d.ellipse([rcx - rr, rcy - rr, rcx + rr, rcy + rr], fill=(236, 253, 245), outline=EMERALD, width=7)
sw = d.textlength('100', font=f_score)
d.text((rcx - sw / 2, rcy - 20), '100', font=f_score, fill=EMERALD_DARK)

# SEO title block
d.text((cx0 + 26, cy0 + 104), 'SEO TITLE', font=f_label, fill=MUTED)
d.text((cx0 + 26, cy0 + 128), 'Birth Flower Necklace, Gift', font=f_card_title, fill=INK)
d.text((cx0 + 26, cy0 + 154), 'for Mom, Gold Necklace,', font=f_card_title, fill=INK)
d.text((cx0 + 26, cy0 + 180), 'Handmade Jewelry Gift for Her', font=f_card_title, fill=INK)
# "within limit" pill
pw = d.textlength('92 / 140 · Within limit', font=f_tag)
d.rounded_rectangle([cx0 + 26, cy0 + 220, cx0 + 26 + pw + 22, cy0 + 250], radius=15, fill=(240, 253, 244), outline=(187, 247, 208), width=1)
d.text((cx0 + 37, cy0 + 227), '92 / 140 · Within limit', font=f_tag, fill=(21, 128, 61))

# tags
d.text((cx0 + 26, cy0 + 274), '13 ETSY TAGS', font=f_label, fill=MUTED)
tags = [('flower necklace', 14), ('gift for mom', 12), ('gold necklace', 13), ('gift for her', 12)]
tx, ty = cx0 + 26, cy0 + 300
for (t, n) in tags:
    tw = d.textlength(t, font=f_tag)
    cw = int(tw) + 34
    if tx + cw > cx1 - 22:
        tx = cx0 + 26
        ty += 42
    d.rounded_rectangle([tx, ty, tx + cw, ty + 34], radius=10, fill=(248, 250, 252), outline=(226, 232, 240), width=1)
    d.text((tx + 10, ty + 7), t, font=f_tag, fill=INK_2)
    tx += cw + 8

# checklist rows
by = cy1 - 112
d.rounded_rectangle([cx0 + 26, by, cx1 - 24, by + 1], radius=0, fill=(226, 232, 240))
d.text((cx0 + 26, by + 16), '✓  Keyword front-loaded', font=f_tag, fill=(21, 128, 61))
d.text((cx0 + 26, by + 42), '✓  Every tag ≤ 20 characters', font=f_tag, fill=(21, 128, 61))
d.text((cx0 + 26, by + 68), '✓  Clear CTA in description', font=f_tag, fill=(21, 128, 61))

og = img.convert('RGB')
og.save(os.path.join(ROOT, 'og-image.png'), optimize=True)
print('wrote', os.path.join(ROOT, 'og-image.png'), og.size)
