"""Cinematic extended edges from the unscaled AniList banner."""

from PIL import Image, ImageOps, ImageFilter

im = Image.open("public/art/b113415.webp").convert("RGB")
w, h = im.size
pad = h // 2
out = Image.new("RGB", (w, 2 * h))
reverse = ImageOps.flip(im)
out.paste(reverse, (0, -pad))
out.paste(reverse, (0, h + pad))
out.paste(im, (0, pad))
primary = im.filter(ImageFilter.UnsharpMask(radius=1.2, percent=45, threshold=5))
for radius in [2, 5, 12, 21, 34]:
    bg = out.filter(ImageFilter.GaussianBlur(radius))
    mask = Image.new("L", (1, out.height))
    mask.putdata(
        [max(0, min(255, int(255 * (abs(y - h) - pad + 8) / (radius * 3)))) for y in range(out.height)]
    )
    out = Image.composite(bg, out, mask.resize(out.size))
feather = Image.new("L", (1, h))
feather.putdata([int(255 * min(1, y / 26, (h - 1 - y) / 26)) for y in range(h)])
out.paste(primary, (0, pad), feather.resize(primary.size))
fade = Image.new("L", (1, h * 2))
fade.putdata(
    [int(255 * max(0, min(1, (y - pad + 145) / 145, (pad + h - y + 32) / 96))) for y in range(h * 2)]
)
out = Image.composite(out, Image.new("RGB", out.size, (5, 7, 11)), fade.resize(out.size))
out.save("public/art/hero.webp", quality=93, method=5)
