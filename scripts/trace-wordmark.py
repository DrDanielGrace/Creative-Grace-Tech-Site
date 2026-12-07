#!/usr/bin/env python3
"""
Deterministic vector tracer for the Creative Grace calligraphy wordmark.

Pipeline (pure PIL + numpy):
  JPEG -> grayscale ink-density field (255 - gray)/255 -> sub-pixel Gaussian blur
  (sigma 0.45) -> Marching Squares 0.5 isocontours (closed loops, letter holes
  preserved) -> Ramer-Douglas-Peucker -> Catmull-Rom-to-cubic-Bezier with corner
  preservation -> single <path fill="currentColor" fill-rule="evenodd"> SVG.

Outputs:
  public/brand/creative-grace-script.svg   (calligraphy only, STUDIOS excluded)
  public/brand/creative-grace-studios.svg  (full mark, all components)
"""

from pathlib import Path
import math

import numpy as np
from PIL import Image, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
SRC = Path(
    "/Users/danielgrace/Documents/Software Engineering/"
    "CGrace Studios/Creative Grace Logo/Logo Animation folder/"
    "Creative Grace 16-9 (0-00-02-10).jpg"
)
OUT_DIR = ROOT / "public" / "brand"

LEVEL = 0.5
BLUR_SIGMA = 0.45
PAD = 10
CORNER_COS = math.cos(math.radians(115.0))  # turn angle threshold for corners

# STUDIOS exclusion: any outer contour fully inside this rect is dropped from
# the script-only mark. Rect chosen so the Grace "G" descender (a single
# component reaching y~736) is never clipped mid-stroke.
STUDIOS_RECT = (825.0, 640.0, 1105.0, 700.0)  # x0, y0, x1, y1


# ---------------------------------------------------------------- marching squares


def marching_squares(field: np.ndarray, level: float = LEVEL):
    """Return list of closed polylines [(x,y), ...] at the given isolevel.

    Crossing points on shared cell edges are computed from the same pair of
    node values in both adjacent cells, so endpoints match exactly and the
    segments chain into closed loops with float keys.
    """
    h, w = field.shape
    segs = []  # (p0, p1) tuples of (x, y)

    def interp(pa, va, pb, vb):
        t = (level - va) / (vb - va)
        return (pa[0] + t * (pb[0] - pa[0]), pa[1] + t * (pb[1] - pa[1]))

    # Crossing point on each of the 4 edges of cell (y, x), grid coords.
    def crossings(y, x, v00, v10, v01, v11):
        # nodes: v00=(x,y) v10=(x+1,y) v01=(x,y+1) v11=(x+1,y+1)
        pts = {}
        b00 = v00 >= level
        b10 = v10 >= level
        b01 = v01 >= level
        b11 = v11 >= level
        if b00 != b10:  # top edge (x..x+1, y)
            pts["top"] = interp((x, y), v00, (x + 1, y), v10)
        if b10 != b11:  # right edge (x+1, y..y+1)
            pts["right"] = interp((x + 1, y), v10, (x + 1, y + 1), v11)
        if b01 != b11:  # bottom edge (x..x+1, y+1)
            pts["bottom"] = interp((x, y + 1), v01, (x + 1, y + 1), v11)
        if b00 != b01:  # left edge (x, y..y+1)
            pts["left"] = interp((x, y), v00, (x, y + 1), v01)
        return pts

    v00a = field[:-1, :-1]
    v10a = field[:-1, 1:]
    v01a = field[1:, :-1]
    v11a = field[1:, 1:]
    idx_arr = (
        (v00a >= level) * 8
        + (v10a >= level) * 4
        + (v11a >= level) * 2
        + (v01a >= level) * 1
    )
    boundary = np.argwhere((idx_arr != 0) & (idx_arr != 15))
    for y, x in boundary:
            v00, v10 = v00a[y, x], v10a[y, x]
            v01, v11 = v01a[y, x], v11a[y, x]
            idx = int(idx_arr[y, x])
            pts = crossings(int(y), int(x), v00, v10, v01, v11)
            # table: pairs of edges to connect (per marching-squares LUT)
            table = {
                1: (("left", "bottom"),),
                2: (("bottom", "right"),),
                3: (("left", "right"),),
                4: (("top", "right"),),
                6: (("top", "bottom"),),
                7: (("left", "top"),),
                8: (("top", "left"),),
                9: (("top", "bottom"),),
                11: (("top", "right"),),
                12: (("right", "left"),),
                13: (("right", "bottom"),),
                14: (("bottom", "left"),),
            }
            if idx == 5 or idx == 10:
                # saddle: resolve by bilinear center value
                center = (v00 + v10 + v01 + v11) / 4.0
                inside = center >= level
                if idx == 5:
                    pairs = (
                        (("top", "right"), ("left", "bottom"))
                        if inside
                        else (("top", "left"), ("right", "bottom"))
                    )
                else:
                    pairs = (
                        (("top", "left"), ("bottom", "right"))
                        if inside
                        else (("left", "bottom"), ("top", "right"))
                    )
            else:
                pairs = table[idx]
            for a, b in pairs:
                segs.append((pts[a], pts[b]))

    # chain segments into closed loops
    adj = {}
    for a, b in segs:
        adj.setdefault(a, []).append(b)
        adj.setdefault(b, []).append(a)
    loops = []
    while adj:
        start = next(iter(adj))
        loop = [start]
        cur, prev = start, None
        while True:
            nxt_list = adj.get(cur, [])
            nxt = None
            for cand in nxt_list:
                if cand != prev:
                    nxt = cand
                    break
            if nxt is None:
                break
            # remove edge cur<->nxt
            adj[cur].remove(nxt)
            if not adj[cur]:
                del adj[cur]
            adj[nxt].remove(cur)
            if not adj[nxt]:
                del adj[nxt]
            prev, cur = cur, nxt
            if cur == start:
                break
            loop.append(cur)
        if len(loop) >= 3:
            loops.append(loop)
    return loops


# ---------------------------------------------------------------- geometry


def poly_area(poly):
    a = 0.0
    n = len(poly)
    for i in range(n):
        x0, y0 = poly[i]
        x1, y1 = poly[(i + 1) % n]
        a += x0 * y1 - x1 * y0
    return a / 2.0


def bbox(poly):
    xs = [p[0] for p in poly]
    ys = [p[1] for p in poly]
    return min(xs), min(ys), max(xs), max(ys)


def rdp(points, eps):
    """Ramer-Douglas-Peucker on a closed ring (kept closed)."""
    n = len(points)
    if n < 3:
        return points
    keep = [False] * n
    keep[0] = keep[n // 2] = True

    def dist(p, a, b):
        ax, ay = a
        bx, by = b
        dx, dy = bx - ax, by - ay
        L = math.hypot(dx, dy)
        if L == 0:
            return math.hypot(p[0] - ax, p[1] - ay)
        return abs((p[0] - ax) * dy - (p[1] - ay) * dx) / L

    def arc(lo, hi):
        # walk indices lo..hi cyclically
        i = (lo + 1) % n
        best_d, best_i = -1.0, -1
        a, b = points[lo], points[hi]
        while i != hi:
            d = dist(points[i], a, b)
            if d > best_d:
                best_d, best_i = d, i
            i = (i + 1) % n
        if best_d > eps:
            keep[best_i] = True
            arc(lo, best_i)
            arc(best_i, hi)

    arc(0, n // 2)
    arc(n // 2, 0)
    return [points[i] for i in range(n) if keep[i]]


def is_corner(poly, i, cos_thresh=CORNER_COS):
    """Sharp turn at vertex i? Angle between incoming/outgoing < 115 deg."""
    n = len(poly)
    px, py = poly[(i - 1) % n]
    cx, cy = poly[i]
    nx, ny = poly[(i + 1) % n]
    ax, ay = px - cx, py - cy
    bx, by = nx - cx, ny - cy
    la = math.hypot(ax, ay)
    lb = math.hypot(bx, by)
    if la == 0 or lb == 0:
        return False
    cosv = (ax * bx + ay * by) / (la * lb)
    # interior angle < ~115 deg => sharp corner
    return cosv > cos_thresh


def to_bezier_path(poly):
    """Closed ring -> SVG path 'd' (Catmull-Rom, corners preserved)."""
    n = len(poly)
    if n < 3:
        return ""
    corner = [is_corner(poly, i) for i in range(n)]
    f = lambda v: f"{v:.1f}".rstrip("0").rstrip(".")
    parts = [f"M{f(poly[0][0])},{f(poly[0][1])}"]
    for i in range(n):
        p0 = poly[(i - 1) % n]
        p1 = poly[i]
        p2 = poly[(i + 1) % n]
        p3 = poly[(i + 2) % n]
        # Catmull-Rom control points, straightened at corners
        c1 = (p1[0], p1[1]) if corner[i] else (
            p1[0] + (p2[0] - p0[0]) / 6.0,
            p1[1] + (p2[1] - p0[1]) / 6.0,
        )
        c2 = (p2[0], p2[1]) if corner[(i + 1) % n] else (
            p2[0] - (p3[0] - p1[0]) / 6.0,
            p2[1] - (p3[1] - p1[1]) / 6.0,
        )
        parts.append(
            f"C{f(c1[0])},{f(c1[1])} {f(c2[0])},{f(c2[1])} {f(p2[0])},{f(p2[1])}"
        )
    parts.append("Z")
    return " ".join(parts)


# ---------------------------------------------------------------- pipeline


def ink_field(path: Path) -> np.ndarray:
    img = Image.open(path).convert("L")
    if BLUR_SIGMA > 0:
        img = img.filter(ImageFilter.GaussianBlur(BLUR_SIGMA))
    gray = np.asarray(img, dtype=np.float64)
    return (255.0 - gray) / 255.0


def extract_contours(field):
    loops = marching_squares(field, LEVEL)
    # drop specks
    return [lp for lp in loops if abs(poly_area(lp)) >= 3.0]


def contains(outer_box, inner_box):
    return (
        outer_box[0] <= inner_box[0]
        and outer_box[1] <= inner_box[1]
        and outer_box[2] >= inner_box[2]
        and outer_box[3] >= inner_box[3]
    )


def inside_rect(box, rect):
    return (
        rect[0] <= box[0]
        and rect[1] <= box[1]
        and box[2] <= rect[2]
        and box[3] <= rect[3]
    )


def build_mark(field, keep_studios: bool):
    contours = extract_contours(field)
    boxes = [bbox(c) for c in contours]

    if not keep_studios:
        # drop STUDIOS letters: outer contours fully inside STUDIOS_RECT,
        # plus the small hole contours nested inside them (also inside rect).
        drop = [inside_rect(b, STUDIOS_RECT) for b in boxes]
        contours = [c for c, d in zip(contours, drop) if not d]
        boxes = [b for b, d in zip(boxes, drop) if not d]

    # global crop box over remaining ink
    x0 = min(b[0] for b in boxes) - PAD
    y0 = min(b[1] for b in boxes) - PAD
    x1 = max(b[2] for b in boxes) + PAD
    y1 = max(b[3] for b in boxes) + PAD
    W = int(math.ceil(x1 - x0))
    H = int(math.ceil(y1 - y0))

    # simplify + convert. smaller eps for tiny STUDIOS letter contours.
    d_parts = []
    for c, b in zip(contours, boxes):
        small = (b[2] - b[0]) < 60.0 and (b[3] - b[1]) < 60.0
        eps = 0.4 if small else 0.65
        simp = rdp(c, eps)
        shifted = [(p[0] - x0, p[1] - y0) for p in simp]
        d_parts.append(to_bezier_path(shifted))
    return W, H, " ".join(d_parts), len(contours)


def svg_str(W, H, d, label):
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" '
        f'role="img" aria-label="{label}">'
        f'<path fill="currentColor" fill-rule="evenodd" d="{d}"/>'
        f"</svg>\n"
    )


def main():
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    field = ink_field(SRC)

    W1, H1, d1, n1 = build_mark(field, keep_studios=False)
    out1 = OUT_DIR / "creative-grace-script.svg"
    out1.write_text(svg_str(W1, H1, d1, "Creative Grace"), encoding="utf-8")
    print(f"script:  viewBox 0 0 {W1} {H1}  contours={n1}  bytes={out1.stat().st_size}")

    W2, H2, d2, n2 = build_mark(field, keep_studios=True)
    out2 = OUT_DIR / "creative-grace-studios.svg"
    out2.write_text(svg_str(W2, H2, d2, "Creative Grace Studios"), encoding="utf-8")
    print(f"studios: viewBox 0 0 {W2} {H2}  contours={n2}  bytes={out2.stat().st_size}")


if __name__ == "__main__":
    main()
