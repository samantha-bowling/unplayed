"""
Draws Unplayed's tab and app icons: the neon U off the storefront sign, as 16x16 pixel art.

The grid below is the source. Run from the repo root (needs Pillow: pip install pillow):

    python3 scripts/brand/icons.py

Writes into public/: favicon.svg, favicon.ico (16, 32, 48), apple-touch-icon.png (180),
icon-192.png, icon-512.png and icon-maskable-512.png. Every size is the same grid scaled up
whole pixels at a time, so nothing goes blurry.
"""
from pathlib import Path
from PIL import Image

COLORS = {
    'b': '#120C22',  # night sky behind the sign
    'g': '#4A1E5E',  # neon glow
    'p': '#EF5DFF',  # unplayed pink, the tube
    'w': '#FFD2FF',  # hot center of the tube
}
BG = 'b'
GRID = [
    "bbbbbbbbbbbbbbbb",
    "bggggbbbbbbggggb",
    "bgpwgbbbbbbgwpgb",
    "bgpwgbbbbbbgwpgb",
    "bgpwgbbbbbbgwpgb",
    "bgpwgbbbbbbgwpgb",
    "bgpwgbbbbbbgwpgb",
    "bgpwgbbbbbbgwpgb",
    "bgpwgbbbbbbgwpgb",
    "bgpwgbbbbbbgwpgb",
    "bgpwggbbbbggwpgb",
    "bggpwwggggwwpggb",
    "bbggppwwwwppggbb",
    "bbbgggppppgggbbb",
    "bbbbbggggggbbbbb",
    "bbbbbbbbbbbbbbbb",
]
N = len(GRID)
assert all(len(r) == N for r in GRID)


def png(cell: int, pad: int = 0) -> Image.Image:
    """The grid at `cell` pixels per square, with `pad` pixels of sky around it."""
    size = N * cell + 2 * pad
    im = Image.new('RGB', (size, size), COLORS[BG])
    for y, row in enumerate(GRID):
        for x, c in enumerate(row):
            if c != BG:
                x0, y0 = pad + x * cell, pad + y * cell
                im.paste(COLORS[c], (x0, y0, x0 + cell, y0 + cell))
    return im


def svg() -> str:
    out = [f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {N} {N}" shape-rendering="crispEdges">',
           f'<rect width="{N}" height="{N}" fill="{COLORS[BG]}"/>']
    for y, row in enumerate(GRID):
        x = 0
        while x < N:
            c, n = row[x], 1
            while x + n < N and row[x + n] == c:
                n += 1
            if c != BG:
                out.append(f'<rect x="{x}" y="{y}" width="{n}" height="1" fill="{COLORS[c]}"/>')
            x += n
    return ''.join(out) + '</svg>\n'


def main() -> None:
    pub = Path(__file__).resolve().parents[2] / 'public'
    (pub / 'favicon.svg').write_text(svg())
    png(3).save(pub / 'favicon.ico', sizes=[(16, 16), (32, 32), (48, 48)], append_images=[png(1), png(2)])  # exact pixels at each size
    png(10, pad=10).save(pub / 'apple-touch-icon.png', optimize=True)    # 180
    png(11, pad=8).save(pub / 'icon-192.png', optimize=True)             # 192
    png(32).save(pub / 'icon-512.png', optimize=True)                     # 512
    png(24, pad=64).save(pub / 'icon-maskable-512.png', optimize=True)   # 512, U inside the safe circle
    print('icons written to', pub)


if __name__ == '__main__':
    main()
