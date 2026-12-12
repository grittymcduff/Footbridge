"""Builds every Footbridge icon from one drawing (the Combined design).

Run: python3 scripts/make_icons.py   (needs rsvg-convert and Pillow)
Writes public/img/* (web app icons, favicon, notification badge) and
assets/ios/* (light, dark and tinted 1024px icons for a future App Store build).
"""
import io, os, subprocess
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
IMG = os.path.join(ROOT, 'public', 'img')
IOS = os.path.join(ROOT, 'assets', 'ios')

NAVY, CREAM, AMBER, SLATE, WATER = '#1B3447', '#F3EBDD', '#F5B94A', '#5D7890', '#6E9DB8'
SKY, DAY_WATER, DAY_PIER, FLAME = '#D6E7F0', '#3F7596', '#8AA0B2', '#FFE6A6'


def bridge(stroke, pier, water, glow=(17, .16, 10, .22), flame=FLAME, lamp=AMBER, glow_fill=AMBER):
    """The bridge, lantern and water on a 100x100 grid (no background)."""
    r1, o1, r2, o2 = glow
    s = f'stroke="{stroke}" stroke-linecap="round" fill="none"'
    out = ''
    if glow_fill:
        out += (f'<circle cx="50" cy="40" r="{r1}" fill="{glow_fill}" opacity="{o1}"/>'
                f'<circle cx="50" cy="40" r="{r2}" fill="{glow_fill}" opacity="{o2}"/>')
    out += (
        f'<path d="M14 82q9-4 18 0t18 0t18 0t18 0" fill="none" stroke="{water}" stroke-width="3" stroke-linecap="round"/>'
        f'<path d="M26 89q8-3 16 0t16 0t16 0" fill="none" stroke="{water}" stroke-width="3" stroke-linecap="round" opacity=".5"/>'
        f'<rect x="19" y="64" width="10" height="13" rx="1.5" fill="{pier}"/>'
        f'<rect x="71" y="64" width="10" height="13" rx="1.5" fill="{pier}"/>'
        f'<path d="M24 20V64M76 20V64" {s} stroke-width="5"/>'
        f'<path d="M16 22H84" {s} stroke-width="5"/>'
        f'<path d="M24 34L36 22M76 34L64 22" {s} stroke-width="3"/>'
        f'<path d="M50 22V32" {s} stroke-width="2.5"/>'
        f'<path d="M45.5 33H54.5" {s} stroke-width="3"/>'
        f'<rect x="45" y="34" width="10" height="12" rx="2.5" fill="{lamp}"/>'
        f'<rect x="48" y="37" width="4" height="7" rx="2" fill="{flame}"/>'
        f'<path d="M46.5 47.5H53.5" {s} stroke-width="2.5"/>'
        f'<path d="M12 56L49 52M51 52L88 56" {s} stroke-width="3"/>'
        f'<path d="M32 53.8V61.7M42 52.8V60.7M58 52.8V60.7M68 53.8V61.7" {s} stroke-width="2.5"/>'
        f'<path d="M8 64L49 60M51 60L92 64" {s} stroke-width="5"/>'
    )
    return out


NIGHT = bridge(CREAM, SLATE, WATER)
DAY = bridge(NAVY, DAY_PIER, DAY_WATER, glow=(15, .18, 9, .24))


def svg(body, bg=None, scale=1.0, rx=0):
    """A square icon. scale < 1 shrinks the drawing toward the center (safe padding)."""
    t = '' if scale == 1 else f' transform="translate({50 - 50 * scale} {50 - 50 * scale}) scale({scale})"'
    back = f'<rect width="100" height="100" rx="{rx}" fill="{bg}"/>' if bg else ''
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">{back}<g{t}>{body}</g></svg>'


def png(svg_text, size):
    out = subprocess.run(['rsvg-convert', '-w', str(size), '-h', str(size)], input=svg_text.encode(),
                         capture_output=True, check=True).stdout
    return Image.open(io.BytesIO(out)).convert('RGBA')


def save(svg_text, size, path):
    png(svg_text, size).save(path)
    print('wrote', os.path.relpath(path, ROOT))


os.makedirs(IOS, exist_ok=True)

# Web app icons: night (cream bridge on navy) is the default everywhere.
save(svg(NIGHT, NAVY), 192, f'{IMG}/icon-192.png')
save(svg(NIGHT, NAVY), 512, f'{IMG}/icon-512.png')
save(svg(NIGHT, NAVY), 180, f'{IMG}/icon-180.png')
# Maskable: Android may crop to a circle, so the drawing sits inside the middle 76%.
save(svg(NIGHT, NAVY, scale=.76), 512, f'{IMG}/icon-maskable-512.png')
# Day versions, for places that can pick by light mode.
save(svg(DAY, SKY), 192, f'{IMG}/icon-day-192.png')
save(svg(DAY, SKY), 180, f'{IMG}/icon-day-180.png')

# Favicon: one SVG that shows night in dark mode and day in light mode, plus PNG and ICO fallbacks.
fav = (
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><style>'
    '.d{display:none}@media (prefers-color-scheme: light){.n{display:none}.d{display:inline}}</style>'
    f'<g class="n"><rect width="100" height="100" rx="22" fill="{NAVY}"/>{NIGHT}</g>'
    f'<g class="d"><rect width="100" height="100" rx="22" fill="{SKY}"/>{DAY}</g></svg>'
)
open(f'{IMG}/icon.svg', 'w').write(fav)
print('wrote public/img/icon.svg')
fav_png = svg(NIGHT, NAVY, rx=22)
save(fav_png, 32, f'{IMG}/favicon-32.png')
png(fav_png, 256).save(f'{ROOT}/public/favicon.ico', sizes=[(16, 16), (32, 32), (48, 48)])
print('wrote public/favicon.ico')

# Logo used on the home and privacy pages (no background; works on light pages).
open(f'{IMG}/footbridge.svg', 'w').write(svg(bridge(NAVY, DAY_PIER, DAY_WATER, glow=(15, .18, 9, .24))))
print('wrote public/img/footbridge.svg')

# Notification badge: Android shows only the shape (white on transparent), so no lantern glow or water.
badge = bridge('#FFFFFF', '#FFFFFF', '#FFFFFF', glow_fill=None, flame='#FFFFFF', lamp='#FFFFFF')
save(svg(badge, None, scale=.9), 72, f'{IMG}/badge-72.png')

# iOS 18+ icon appearances, 1024px, square (iOS rounds the corners itself).
save(svg(DAY, SKY), 1024, f'{IOS}/AppIcon-light-1024.png')  # light mode
save(svg(NIGHT, NAVY), 1024, f'{IOS}/AppIcon-dark-1024.png')  # dark mode
# Tinted: grayscale on black; iOS tints it with the person's chosen color.
tint = bridge('#E8E8E8', '#8A8A8A', '#A8A8A8', glow=(17, .18, 10, .26), flame='#9C9C9C', lamp='#FFFFFF',
              glow_fill='#FFFFFF')
save(svg(tint, '#000000'), 1024, f'{IOS}/AppIcon-tinted-1024.png')
