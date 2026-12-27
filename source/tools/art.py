"""Makes the two bitmap textures the window is dressed in. Run once: python3 tools/art.py"""
import numpy as np
from PIL import Image
rng = np.random.default_rng(2009)
W, H = 512, 128

def streaks(length, strength):
    n = rng.normal(0, 1, (H, W)); k = np.hanning(length); k /= k.sum()
    f = np.fft.irfft(np.fft.rfft(n, axis=1) * np.fft.rfft(np.pad(k, (0, W - length))), W, axis=1)  # wraps, so the tile has no seam
    return f / f.std() * strength

brushed = streaks(220, 2.3) + streaks(60, 1.4) + streaks(13, 0.8)
rgb = np.stack([205 + brushed, 208.5 + brushed, 212 + brushed], -1)
Image.fromarray(np.clip(rgb, 0, 255).astype('uint8')).quantize(48).save('public/img/metal.png', optimize=True)

# Fine diagonal weave for the site's page background.
t = 6; tile = np.full((t, t, 3), (214, 220, 224), 'uint8')
for i in range(t): tile[i, (t - 1 - i) % t] = (206, 213, 218); tile[i, (t - i) % t] = (220, 225, 229)
Image.fromarray(tile).save('public/img/weave.png', optimize=True)
