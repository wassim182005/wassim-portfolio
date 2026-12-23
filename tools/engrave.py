"""Engraves the owner's own portrait photo as a line engraving (ink map, white = ink).

Three layers, as an engraver works: a key drawing of solid blacks and contours taken from the photo itself (this is
what keeps the face recognisable), hatching whose lines wrap round the head and shoulders and swell with the tone, and
finer cross-hatching only in the darks. The background keeps Maqam Echahid as pale, sparse lines.
Nothing is drawn that is not in the photograph.

Usage: python tools/engrave.py assets-src/cv_photo_6.png tests/out/portrait.png
"""
import sys
import cv2
import numpy as np

src, dst = sys.argv[1], sys.argv[2]
S = 7                                           # working scale
x0, y0, x1, y1 = 80, 126, 288, 391              # head, hand and shoulders, aspect 0.785
photo = cv2.imread(src)
full = cv2.resize(photo, None, fx=3, fy=3, interpolation=cv2.INTER_CUBIC)

# subject / background: GrabCut seeded with what is certainly figure and certainly sky
mask = np.full(full.shape[:2], cv2.GC_PR_BGD, np.uint8)
h, w = mask.shape
cv2.ellipse(mask, (183 * 3, 212 * 3), (47 * 3, 66 * 3), 0, 0, 360, int(cv2.GC_FGD), -1)                                  # head and cap
cv2.fillPoly(mask, [np.array([[78, 456], [95, 330], [130, 272], [240, 262], [280, 330], [292, 456]]) * 3], int(cv2.GC_FGD))
mask[: 138 * 3] = cv2.GC_BGD; mask[: 250 * 3, : 118 * 3] = cv2.GC_BGD; mask[: 235 * 3, 246 * 3:] = cv2.GC_BGD
cv2.grabCut(full, mask, None, np.zeros((1, 65)), np.zeros((1, 65)), 6, cv2.GC_INIT_WITH_MASK)
fig = ((mask == cv2.GC_FGD) | (mask == cv2.GC_PR_FGD)).astype(np.uint8) * 255
n, lab, st, _ = cv2.connectedComponentsWithStats(fig)
fig = (lab == 1 + np.argmax(st[1:, cv2.CC_STAT_AREA])).astype(np.float32)
fig = cv2.GaussianBlur(fig, (0, 0), 1.6)

crop = lambda a, k: a[y0 * k:y1 * k, x0 * k:x1 * k]
W, H = (x1 - x0) * S, (y1 - y0) * S
img = cv2.resize(crop(photo, 1), (W, H), interpolation=cv2.INTER_LANCZOS4)
figure = cv2.resize(crop(fig, 3), (W, H), interpolation=cv2.INTER_CUBIC).clip(0, 1)
img = cv2.bilateralFilter(img, 0, 22, S * 1.3)
lab_ = cv2.cvtColor(img, cv2.COLOR_BGR2LAB)
L = lab_[..., 0]
L = cv2.createCLAHE(clipLimit=2.1, tileGridSize=(5, 6)).apply(L).astype(np.float32) / 255
g = lambda a, s: cv2.GaussianBlur(a, (0, 0), s)
L = np.clip(L + 0.9 * (L - g(L, S * 2.2)) + 0.45 * (L - g(L, S * 9)), 0, 1)
lo, hi = np.percentile(L[figure > .5], [1.5, 97.5]); L = np.clip((L - lo) / (hi - lo), 0, 1)

yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
u = lambda px, py: ((px - x0) * S, (py - y0) * S)

# lift the face a little: a cap's shade must not swallow the eyes
fx, fy = u(184, 208); face = np.exp(-(((xx - fx) / (52 * S)) ** 2 + ((yy - fy) / (50 * S)) ** 2) ** 1.6)
L = np.clip(L ** (1 - 0.2 * face) + 0.05 * face, 0, 1)

# key drawing: extended difference of Gaussians → crisp blacks and contours
def xdog(a, s, k=1.6, p=18.0, eps=0.60, phi=9.0):
    d = (1 + p) * g(a, s) - p * g(a, s * k)
    return np.where(d >= eps, 1.0, 1.0 + np.tanh(phi * (d - eps)))
fine, broad = xdog(L, S * 0.42, eps=0.52), xdog(L, S * 0.95, p=22, eps=0.5)
key = 1 - np.minimum(fine * 0.35 + broad * 0.65, 1)
solid = np.clip((0.2 - g(L, S * 0.45)) / 0.07, 0, 1)                    # true blacks: jacket, cap, hair, pupils
key = np.clip(np.maximum(key * 1.05, solid * 0.96), 0, 1)
# on skin only the truly dark drawing survives (eyes, brows, nostrils, the line of the lips): soft folds are tone, not
# line, or the engraving would age a young face
skinmask = np.exp(-(((xx - fx) / (39 * S)) ** 2 + ((yy - fy - 6 * S) / (36 * S)) ** 2) ** 2.2)
A = g(cv2.cvtColor(img, cv2.COLOR_BGR2LAB)[..., 1].astype(np.float32), S * 0.8)                                       # hands and arm are skin too
arm = np.clip((A - 133) / 5, 0, 1) * (yy > u(0, 255)[1]) * (xx > u(168, 0)[0]) * np.clip(1 - np.exp(-(((xx - u(203, 0)[0]) / (17 * S)) ** 2 + ((yy - u(0, 331)[1]) / (14 * S)) ** 2) ** 3), 0, 1)
arm = g(arm.astype(np.float32), S * 0.7)
raw = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY).astype(np.float32) / 255
local = np.clip((g(raw, S * 7) - g(raw, S * 0.4)) / 0.2, 0, 1)
strong = np.clip((local - 0.42) / 0.3, 0, 1)
key = key * (1 - skinmask) + np.maximum(key * strong, np.clip((local - 0.62) / 0.16, 0, 1)) * skinmask
key = key * (1 - 0.9 * arm)

# the form the lines wrap round: an egg for the head, a barrel for the shoulders, plus the photo's own soft relief
head = np.sqrt(np.clip(1 - ((xx - fx) / (62 * S)) ** 2 - ((yy - fy + 4 * S) / (86 * S)) ** 2, 0, 1))
bx, by = u(180, 420); body = np.sqrt(np.clip(1 - ((xx - bx) / (150 * S)) ** 2, 0, 1))
belly = np.where(yy > u(0, 268)[1], body, 0); t = g((yy > u(0, 262)[1]).astype(np.float32), S * 6)
form = head * (1 - t) * 26 * S + body * t * 34 * S + g(L, S * 3.5) * 8 * S

P = W / 104.0                                                           # line spacing: readable at poster size on a laptop
dark = np.clip(1 - L, 0, 1)
def hatch(angle, period, lift, tone, wob=0.0):
    a = np.deg2rad(angle)
    ph = (yy * np.cos(a) + xx * np.sin(a) - form * lift) / period + wob
    tri = np.abs((ph % 1) - 0.5) * 2                                     # 0 on the line's axis... 1 between lines
    half = np.clip(tone, 0, 1)
    aa = 1.3 / period
    return np.clip((half - tri) / aa + 0.5, 0, 1) * (half > 0.02)
rng = np.random.default_rng(7)
wob = g(rng.standard_normal((H, W)).astype(np.float32), S * 5); wob *= 0.055 / wob.std()
curve = lambda d, a, b: np.clip((d - a) / (b - a), 0, 1)
skin = dark ** 1.25
h1 = hatch(-7, P, 1.0, 0.05 + 0.86 * curve(skin, 0.03, 0.9) * (1 - 0.14 * skinmask), wob)
h2 = hatch(41, P * 1.02, 0.55, 0.78 * curve(dark, 0.42, 0.98), wob * 0.8)
h3 = hatch(-55, P * 0.98, 0.4, 0.72 * curve(dark, 0.66, 1.0), wob * 0.7)
# in the lights the lines break into dashes and then dots, and leave the paper bare
along = (xx * np.cos(np.deg2rad(-7)) - yy * np.sin(np.deg2rad(-7))) / (P * 1.15) + np.floor((yy * 0.99 - form) / P) * 0.5
dash = np.clip((curve(dark, 0.02, 0.24) * 1.15 - np.abs((along % 1) - 0.5) * 2) * 3.2 + 0.5, 0, 1)
h1 *= np.where(dark < 0.24, dash, 1)
subject = np.maximum.reduce([h1, h2 * 0.95, h3 * 0.92, key])

# behind him: the monument and the sky, engraved lightly with level lines
bg = g(L, S * 1.6); mon = np.clip(g(cv2.cvtColor(img, cv2.COLOR_BGR2LAB)[..., 2].astype(np.float32) - 128, S * 2) / 16, 0, 1)
side = g(np.clip(cv2.Sobel(mon, cv2.CV_32F, 1, 0, ksize=5) * 0.25 + 0.3, 0, 1), S * 2)             # the pillars' shaded sides
backdrop = hatch(0, P * 1.2, 0.0, 0.12 + 0.12 * (1 - bg) + 0.4 * mon * (0.45 + 0.9 * side), wob * 0.25) * 0.8
halo = np.clip(1 - g(figure, S * 1.8) * 1.15, 0, 1)                        # leave a breath of bare paper round the figure
rim = np.clip(1 - np.abs(figure - 0.5) * 5.0, 0, 1) * 0.85                 # and one firm contour
ink = subject * (figure > 0.5) + backdrop * halo * (figure <= 0.5)
ink = np.maximum(ink, rim * (dark * 0.5 + 0.5))

# oval vignette: the engraving fades into the paper as line ends, not as grey
r = np.sqrt(((xx - W / 2) / (W * 0.56)) ** 2 + ((yy - H * 0.47) / (H * 0.60)) ** 2)
v = np.clip((1.07 - r) / 0.2, 0, 1)
ends = np.minimum(hatch(-7, P, 1.0, 1.25 * v ** 0.8, wob), np.clip((v * 1.5 - (np.sin(along * 1.7) * 0.5 + 0.5) * 0.5) * 6, 0, 1))      # solids break into lines, lines grow thin and stop
ink = np.minimum(ink, np.where(v < 1, ends, 1))
cv2.imwrite(dst, (np.clip(ink, 0, 1) * 255).astype(np.uint8))
print(dst, W, "x", H, "figure", round(float(figure.mean()), 3))
