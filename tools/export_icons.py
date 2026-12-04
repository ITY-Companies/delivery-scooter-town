"""Exports the rendered app icon (tools/icon-render.png, made by icon-studio.html) to every store size.

Run:  python tools/export_icons.py
Output goes to ./icon/
"""
import os
from PIL import Image, ImageDraw

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(HERE, 'icon-render.png')
OUT = os.path.join(HERE, '..', 'icon')


def save(img, *parts):
    path = os.path.join(OUT, *parts)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    img.save(path, optimize=True)


def main():
    src = Image.open(SRC).convert('RGBA')
    flat = Image.new('RGB', src.size, (23, 63, 179))          # app stores reject transparency
    flat.paste(src, mask=src.split()[3])
    big = flat.resize((1024, 1024), Image.LANCZOS)
    sized = lambda px: flat.resize((px, px), Image.LANCZOS)

    save(big, 'icon-1024.png')
    save(big, 'ios', 'AppIcon-1024.png')
    save(sized(512), 'android', 'play-store-512.png')
    mask = Image.new('L', (1024, 1024), 0); ImageDraw.Draw(mask).ellipse((0, 0, 1023, 1023), fill=255)
    for name, px in (('mdpi', 48), ('hdpi', 72), ('xhdpi', 96), ('xxhdpi', 144), ('xxxhdpi', 192)):
        sq = sized(px)
        save(sq, 'android', f'mipmap-{name}', 'ic_launcher.png')
        rnd = Image.new('RGBA', (px, px)); rnd.paste(sq, mask=mask.resize((px, px), Image.LANCZOS))
        save(rnd, 'android', f'mipmap-{name}', 'ic_launcher_round.png')
    for px in (32, 180, 192, 512):
        save(sized(px), 'web', f'icon-{px}.png')
    print('icons written to', os.path.abspath(OUT))


if __name__ == '__main__':
    main()
