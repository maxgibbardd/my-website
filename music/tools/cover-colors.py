"""
cover-colors.py: two colors for each top song's tree cover, taken from the album it's on.

    python3 music/tools/cover-colors.py        needs Pillow, and the internet
    node music/tools/build-music.mjs <export>  puts them in data.js

Asks Spotify's public oEmbed for each top song's album picture, finds its main
colors, and keeps only two hex codes per song in cover-colors.json. No artwork is
saved. The larger color is the cover; the tree is the liveliest one that stands
out from it. Songs already in the file are skipped; delete a line to redo it.
"""
import colorsys, io, json, pathlib, re, sys, urllib.request

HERE = pathlib.Path(__file__).parent
OUT = HERE / 'cover-colors.json'


def lum(c):
    v = [x / 255 for x in c]
    v = [x / 12.92 if x <= .04045 else ((x + .055) / 1.055) ** 2.4 for x in v]
    return .2126 * v[0] + .7152 * v[1] + .0722 * v[2]


def contrast(a, b):
    x, y = sorted((lum(a), lum(b)), reverse=True)
    return (x + .05) / (y + .05)


def lively(c):
    h, s, v = colorsys.rgb_to_hsv(*(x / 255 for x in c))
    return s * v


def pick(img):
    """The cover color and the tree color of a picture."""
    small = img.convert('RGB').resize((96, 96))
    q = small.quantize(8, kmeans=3)
    pal = q.getpalette()
    found = sorted(((n / 9216, tuple(pal[i * 3:i * 3 + 3])) for n, i in q.getcolors()), reverse=True)
    # A big plain area wins, but a lively one beats a slightly bigger gray.
    ground = max(found, key=lambda f: f[0] * (.55 + lively(f[1])))[1]
    # Not so near black that the cover vanishes into the shelf.
    if lum(ground) < .018:
        ground = tuple(min(255, int(x * 1.3 + 22)) for x in ground)
    rest = [f for f in found if contrast(f[1], ground) >= 3 and f[0] > .01]
    if rest:
        tree = max(rest, key=lambda f: (.15 + f[0]) * (.35 + lively(f[1])))[1]
    else:                                        # one-color sleeve: the same hue, pushed light or dark
        k = 1 if lum(ground) < .18 else 0
        tree = ground
        for step in range(1, 21):
            tree = tuple(int(x + ((250 if k else 12) - x) * step / 20) for x in ground)
            if contrast(tree, ground) >= 4.5:
                break
    return ['#%02x%02x%02x' % ground, '#%02x%02x%02x' % tree]


def get(url):
    with urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'maxgibbard.com'}), timeout=20) as r:
        return r.read()


def main():
    from PIL import Image
    data = json.loads(re.search(r'\{.*\}', (HERE.parent / 'data.js').read_text(), re.S)[0])
    have = json.loads(OUT.read_text()) if OUT.exists() else {}
    for y in data['years'].values():
        for s in y['topSongs'][:5]:
            t = s.get('art') or s.get('spotify')   # the album it was played from
            if not t or t in have:
                continue
            info = json.loads(get('https://open.spotify.com/oembed?url=https://open.spotify.com/track/' + t))
            have[t] = pick(Image.open(io.BytesIO(get(info['thumbnail_url']))))
            print(s['song'], have[t])
    OUT.write_text(json.dumps(have, indent=1) + '\n')


if __name__ == '__main__':
    main()
