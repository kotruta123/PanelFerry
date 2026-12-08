"""Build the short-line recognition data from original Noto Sans CJK KR fonts."""
from argparse import ArgumentParser
from pathlib import Path
from struct import pack

from PIL import Image, ImageFont


def main():
    args = ArgumentParser(description=__doc__)
    args.add_argument("regular", type=Path)
    args.add_argument("bold", type=Path)
    args.add_argument("output", type=Path)
    args.add_argument("--index", type=int, default=0, help="Use index 1 for bundled Noto CJK TTC files")
    options = args.parse_args()
    common = [chr(code) for code in range(0xAC00, 0xD7A4) if len(chr(code).encode("euc_kr")) == 2]
    with options.output.open("wb") as output:
        output.write(pack("<H", len(common) * 2))
        for source in [options.bold, options.regular]:
            font = ImageFont.truetype(str(source), 52, index=options.index)
            for char in common:
                mask = font.getmask(char)
                image = Image.frombytes("L", mask.size, bytes(mask))
                raster = image.crop(image.getbbox()).resize((24, 24), Image.Resampling.BILINEAR)
                output.write(pack("<H", ord(char)) + raster.tobytes())


if __name__ == "__main__":
    main()
