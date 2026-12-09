"""Copy the two lower JPEG 2000 levels of OpenSlide's CMU-1-JP2K-33005.svs (CC0) into a
small tiled TIFF, without re-encoding: every tile is the original 33005 codestream.

Usage: python -I scripts/make-demo-slide.py CMU-1-JP2K-33005.svs CMU-1-JP2K-33005-small.tif

The output is attached to the v0.2.0 GitHub release; the Pages workflow downloads it from there.
"""

import sys

import tifffile

SOURCE_PAGES = (2, 3)  # 11500x8223 and 2875x2055, both 33005 with 240x240 tiles
DESCRIPTION = (
    "Levels 2-3 of OpenSlide test data CMU-1-JP2K-33005.svs (CC0), "
    "tiles copied unchanged (Aperio JPEG 2000, compression 33005)"
)


def raw_tiles(handle, page):
    for offset, count in zip(page.dataoffsets, page.databytecounts):
        handle.seek(offset)
        yield handle.read(count)


def main(src: str, dst: str) -> None:
    with tifffile.TiffFile(src) as source, tifffile.TiffWriter(dst) as out:
        for index in SOURCE_PAGES:
            page = source.pages[index]
            out.write(
                raw_tiles(source.filehandle, page),
                shape=page.shape,
                dtype=page.dtype,
                tile=(page.tilelength, page.tilewidth),
                compression=33005,
                photometric="rgb",
                description=DESCRIPTION if index == SOURCE_PAGES[0] else None,
                metadata=None,
            )


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
