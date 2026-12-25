"""Big test pictures for tests/hello-test.ts: a 95 MB JPEG, a 90 MB PNG, and one file over the 100 MB limit (tests/out/hello/)."""
import os
from pathlib import Path
from PIL import Image

out = Path(__file__).parent / "out" / "hello"
out.mkdir(parents=True, exist_ok=True)


def noisy(w, h, tile=1500):
    """A drawn face under strong noise, so that it does not compress."""
    im = Image.open(out / "p0.jpg").convert("RGB").resize((w, h))
    noise = Image.frombytes("RGB", (tile, tile), os.urandom(tile * tile * 3))
    sheet = Image.new("RGB", (w, h))
    for x in range(0, w, tile):
        for y in range(0, h, tile):
            sheet.paste(noise, (x, y))
    return Image.blend(im, sheet, 0.45)


noisy(7350, 6200).save(out / "big95.jpg", quality=97, subsampling=0)
noisy(5700, 5500).save(out / "big90.png", compress_level=0)
jpg = (out / "big95.jpg").read_bytes()
(out / "over.jpg").write_bytes(jpg + b"\0" * (101 * 1024 * 1024 - len(jpg)))
for f in ("big95.jpg", "big90.png", "over.jpg"):
    print(f, round((out / f).stat().st_size / 1048576, 1), "MB")
