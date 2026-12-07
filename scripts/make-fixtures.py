"""Regenerate test/fixtures. Synthetic images only, so the fixtures carry no third-party data.

Needs numpy, tifffile and imagecodecs (built with OpenJPEG):
    python scripts/make-fixtures.py
"""
from pathlib import Path

import imagecodecs
import numpy as np
import tifffile

OUT = Path(__file__).resolve().parent.parent / "test" / "fixtures"
H, W, T = 200, 300, 128  # not a multiple of the tile size, so edge tiles are partial


def synthetic_u16():
    y, x = np.mgrid[0:H, 0:W].astype(np.float64)
    rng = np.random.default_rng(7)
    img = 9000 + 6000 * np.sin(x / 37.0) * np.cos(y / 23.0) + 40 * x + rng.normal(0, 300, (H, W))
    return np.clip(img, 0, 65535).astype(np.uint16)


def synthetic_rgb8():
    y, x = np.mgrid[0:H, 0:W]
    return np.stack([(x * 255 // W), (y * 255 // H), ((x + y) % 256)], -1).astype(np.uint8)


def tiles(img, crop_edges, codecformat="J2K"):
    """Encode each tile losslessly. Padded tiles are what most writers do; cropped edge tiles
    exercise the decoder's padding path."""
    for ty in range(0, H, T):
        for tx in range(0, W, T):
            tile = img[ty:ty + T, tx:tx + T]
            if not crop_edges and tile.shape[:2] != (T, T):
                padded = np.zeros((T, T) + img.shape[2:], img.dtype)
                padded[:tile.shape[0], :tile.shape[1]] = tile
                tile = padded
            yield imagecodecs.jpeg2k_encode(np.ascontiguousarray(tile), level=0, reversible=True, codecformat=codecformat)


def write_encoded(name, img, byteorder, crop_edges=False, codecformat="J2K"):
    """Write pre-encoded tiles, so the codestreams hold the true sample values whatever the
    TIFF byte order is (the reading most writers follow; tifffile itself does not, see below)."""
    with tifffile.TiffWriter(OUT / name, byteorder=byteorder) as tw:
        tw.write(
            tiles(img, crop_edges, codecformat),
            shape=img.shape,
            dtype=img.dtype,
            tile=(T, T),
            compression=34712,
            photometric="rgb" if img.ndim == 3 else "minisblack",
        )


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    u16, rgb = synthetic_u16(), synthetic_rgb8()
    u16.tofile(OUT / "truth-u16.raw")
    rgb.tofile(OUT / "truth-rgb8.raw")

    write_encoded("u16-le.tif", u16, "<")
    write_encoded("u16-le-jp2.tif", u16, "<", codecformat="JP2")  # JP2-boxed tiles, as in Xenium files
    write_encoded("u16-le-cropped-edges.tif", u16, "<", crop_edges=True)
    write_encoded("u16-be.tif", u16, ">")
    write_encoded("rgb8-le.tif", rgb, "<")
    # tifffile byte-swaps big-endian samples before encoding them, so these codestreams hold
    # swapped values. Kept to document that the convention differs between writers.
    tifffile.imwrite(OUT / "u16-be-tifffile.tif", u16, tile=(T, T), compression="jpeg2000",
                     compressionargs={"level": 0}, byteorder=">", photometric="minisblack")

    # bare codestreams for the codec tests
    (OUT / "u16-lossless.j2k").write_bytes(imagecodecs.jpeg2k_encode(u16, level=0, reversible=True, codecformat="J2K"))
    (OUT / "u16-lossy.j2k").write_bytes(imagecodecs.jpeg2k_encode(u16, level=30, reversible=False, codecformat="J2K"))
    (OUT / "rgb8-lossless.j2k").write_bytes(imagecodecs.jpeg2k_encode(rgb, level=0, reversible=True, codecformat="J2K"))
    for p in sorted(OUT.iterdir()):
        print(f"{p.name:28} {p.stat().st_size:>8}")


if __name__ == "__main__":
    main()
