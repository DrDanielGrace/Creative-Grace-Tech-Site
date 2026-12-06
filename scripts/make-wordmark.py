#!/usr/bin/env python3
"""Convert the Creative Grace wordmark JPEG (black calligraphy on ivory)
into a transparent PNG: ink pixels keep crisp #14171F, background -> alpha 0,
anti-aliased edges get proportional alpha. Pure stdlib (zlib/struct)."""

import struct
import sys
import zlib

SRC = sys.argv[1]
DST = sys.argv[2]
INK = (20, 23, 31)  # #14171F
PAD = 16


def read_png(path):
    data = open(path, "rb").read()
    assert data[:8] == b"\x89PNG\r\n\x1a\n", "not a PNG"
    pos = 8
    idat = b""
    w = h = bd = ct = None
    while pos < len(data):
        length, ctype = struct.unpack(">I4s", data[pos : pos + 8])
        chunk = data[pos + 8 : pos + 8 + length]
        if ctype == b"IHDR":
            w, h, bd, ct, _comp, _filt, inter = struct.unpack(">IIBBBBB", chunk)
            assert bd == 8 and ct == 2 and inter == 0, "need 8-bit RGB non-interlaced"
        elif ctype == b"IDAT":
            idat += chunk
        elif ctype == b"IEND":
            break
        pos += 12 + length
    raw = zlib.decompress(idat)
    stride = w * 3
    px = bytearray(w * h * 3)
    prev = bytearray(stride)
    off = 0
    for y in range(h):
        f = raw[off]
        off += 1
        line = bytearray(raw[off : off + stride])
        off += stride
        if f == 1:  # Sub
            for i in range(3, stride):
                line[i] = (line[i] + line[i - 3]) & 0xFF
        elif f == 2:  # Up
            for i in range(stride):
                line[i] = (line[i] + prev[i]) & 0xFF
        elif f == 3:  # Average
            for i in range(stride):
                a = line[i - 3] if i >= 3 else 0
                line[i] = (line[i] + (a + prev[i]) // 2) & 0xFF
        elif f == 4:  # Paeth
            for i in range(stride):
                a = line[i - 3] if i >= 3 else 0
                b = prev[i]
                c = prev[i - 3] if i >= 3 else 0
                p = a + b - c
                pa, pb, pc = abs(p - a), abs(p - b), abs(p - c)
                pr = a if (pa <= pb and pa <= pc) else (b if pb <= pc else c)
                line[i] = (line[i] + pr) & 0xFF
        px[y * stride : (y + 1) * stride] = line
        prev = line
    return w, h, px


def write_png(path, w, h, rgba):
    raw = bytearray()
    stride = w * 4
    for y in range(h):
        raw.append(0)
        raw += rgba[y * stride : (y + 1) * stride]

    def chunk(ctype, payload):
        c = struct.pack(">I", len(payload)) + ctype + payload
        return c + struct.pack(">I", zlib.crc32(ctype + payload) & 0xFFFFFFFF)

    out = b"\x89PNG\r\n\x1a\n"
    out += chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 6, 0, 0, 0))
    out += chunk(b"IDAT", zlib.compress(bytes(raw), 9))
    out += chunk(b"IEND", b"")
    open(path, "wb").write(out)


def main():
    w, h, px = read_png(SRC)
    # alpha ramp: luminance >= 226 -> 0, <= 46 -> 255, linear between
    alpha = bytearray(w * h)
    for i in range(w * h):
        r, g, b = px[i * 3], px[i * 3 + 1], px[i * 3 + 2]
        lum = (r * 299 + g * 587 + b * 114) // 1000
        a = (226 - lum) * 255 // 180
        alpha[i] = 0 if a < 0 else (255 if a > 255 else a)
    # ink bounding box
    minx, miny, maxx, maxy = w, h, -1, -1
    for y in range(h):
        row = y * w
        for x in range(w):
            if alpha[row + x] > 12:
                if x < minx: minx = x
                if x > maxx: maxx = x
                if y < miny: miny = y
                if y > maxy: maxy = y
    if maxx < 0:
        raise SystemExit("no ink found")
    minx = max(0, minx - PAD); miny = max(0, miny - PAD)
    maxx = min(w - 1, maxx + PAD); maxy = min(h - 1, maxy + PAD)
    cw, ch = maxx - minx + 1, maxy - miny + 1
    rgba = bytearray(cw * ch * 4)
    for y in range(ch):
        sy = (miny + y) * w
        for x in range(cw):
            a = alpha[sy + minx + x]
            o = (y * cw + x) * 4
            rgba[o : o + 4] = bytes((INK[0], INK[1], INK[2], a))
    write_png(DST, cw, ch, rgba)
    print(f"wordmark: {w}x{h} -> crop {cw}x{ch} -> {DST}")


main()
