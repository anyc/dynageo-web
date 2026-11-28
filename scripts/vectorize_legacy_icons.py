#!/usr/bin/env python3
"""Trace the extracted DynaGeo toolbar PNGs into color-separated SVG paths.

Run from the web project root after extracting the PNGs. Requires Pillow and
potrace. The web app itself does not require either dependency.
"""
from collections import Counter
from io import BytesIO
from pathlib import Path
import subprocess
import xml.etree.ElementTree as ET

from PIL import Image

SOURCE = Path('assets/legacy-icons')
OUTPUT = Path('assets/legacy-icons-svg')
SVG = '{http://www.w3.org/2000/svg}'


def pixels(image):
    return image.get_flattened_data() if hasattr(image, 'get_flattened_data') else image.getdata()


def trace(image, color):
    mask = Image.new('1', image.size, 1)
    mask.putdata([0 if pixel[3] >= 128 and pixel[:3] == color else 1
                  for pixel in pixels(image)])
    bitmap = BytesIO()
    mask.save(bitmap, format='PPM')
    result = subprocess.run(
        ['potrace', '--svg', '--turdsize', '0', '--alphamax', '0.6', '--output', '-'],
        input=bitmap.getvalue(), stdout=subprocess.PIPE, check=True,
    )
    root = ET.fromstring(result.stdout)
    group = root.find(SVG + 'g')
    return group.attrib['transform'], [path.attrib['d'] for path in group.findall(SVG + 'path')]


def main():
    OUTPUT.mkdir(parents=True, exist_ok=True)
    for source in sorted(SOURCE.glob('*.png')):
        image = Image.open(source).convert('RGBA')
        colors = Counter(pixel[:3] for pixel in pixels(image) if pixel[3] >= 128)
        groups = []
        for color in sorted(colors):
            transform, paths = trace(image, color)
            fill = '#%02x%02x%02x' % color
            groups.append(f'<g fill="{fill}" transform="{transform}">' +
                          ''.join(f'<path d="{path}"/>' for path in paths) + '</g>')
        (OUTPUT / (source.stem + '.svg')).write_text(
            '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">\n' +
            '\n'.join(groups) + '\n</svg>\n', encoding='utf-8')


if __name__ == '__main__':
    main()
