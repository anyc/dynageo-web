#!/usr/bin/env python3
"""Extract DynaGeo's original toolbar glyphs into transparent PNG files.

Run from the web project root with the original repository at ../DynaGeo.
Requires Pillow; the generated application itself has no Python dependency.
"""
from collections import deque
from io import BytesIO
from pathlib import Path
import struct
from PIL import Image

SOURCE = Path('../DynaGeo')
OUTPUT = Path('assets/legacy-icons')
# Components are bound to the original commands in SpeedBtnData.pas.
TOOLS = {
    'delete': 'SB_EraseObj', 'point': 'SB_BasePoint',
    'coordinates': 'SB_CoordPoint', 'onshape': 'SB_PointOnLine',
    'bind': 'SB_BindPoint2Line', 'intersection': 'SB_Intersection',
    'midpoint': 'SB_MidPoint', 'segment': 'SB_ShortLine',
    'fixedsegment': 'SB_FixLine', 'line': 'SB_LongLine',
    'ray': 'SB_MidLine', 'vector': 'SB_Vector', 'circle': 'SB_Circle',
    'circlefixed': 'SB_XCircle', 'circle3': 'SB_Circle',
    'arc': 'SB_CircleArc', 'triangle': 'SB_Triangle',
    'polygon': 'SB_Polygon', 'regular': 'SB_Polygon',
    'parallel': 'SB_ParallelLine', 'perpendicular': 'SB_Perpendicular',
    'foot': 'SB_Perpendicular', 'bisector': 'SB_PerpBisector',
    'anglebisector': 'SB_Bisector', 'tangent': 'SB_Tangente',
    'normal': 'SB_Perpendicular', 'radical': 'SB_PerpBisector',
    'chord': 'SB_ShortLine', 'polar': 'SB_Polare', 'pole': 'SB_Pol',
    'translate': 'SB_MoveObj', 'rotate': 'SB_RotateObj',
    'dilate': 'SB_StretchObj', 'reflect': 'SB_MirrorAxisObj',
    'reflectpoint': 'SB_MirrorCentreObj', 'invert': 'SB_MirrorPtAtCircle',
    'affine': 'SB_DefineAffinMap', 'repeatmap': 'SB_MapObj',
    'distance': 'SB_MeasureDist', 'length': 'SB_MeasureDist',
    'angle': 'SB_MeasureAngle', 'area': 'SB_MeasureArea',
    'text': 'SB_TextBox', 'comment': 'SB_TextBox',
    'image': 'SB_Image', 'number': 'SB_NumberObj', 'expression': 'SB_TermObj',
}

def transparent_background(image, preserve_interior=False):
    """Remove the button background; preserve the eraser and hand interiors."""
    image = image.convert('RGBA')
    pixels = image.load()
    width, height = image.size
    color = pixels[0, height - 1][:3]
    if not preserve_interior:
        for y in range(height):
            for x in range(width):
                if pixels[x, y][:3] == color:
                    pixels[x, y] = (*color, 0)
        return image
    queue = deque([(0, 0), (0, height - 1), (width - 1, 0), (width - 1, height - 1)])
    seen = set()
    while queue:
        x, y = queue.popleft()
        if (x, y) in seen or not (0 <= x < width and 0 <= y < height):
            continue
        seen.add((x, y))
        if pixels[x, y][:3] != color:
            continue
        pixels[x, y] = (*color, 0)
        queue.extend(((x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1)))
    return image

def form_glyph(data, component):
    name = component.encode('ascii')
    pos = data.find(bytes([len(name)]) + name)
    if pos < 0:
        raise ValueError(f'Component not found: {component}')
    glyph = data.find(b'Glyph.Data', pos, pos + 256)
    start = data.find(b'BM', glyph, glyph + 32) if glyph >= 0 else -1
    if start < 0:
        raise ValueError(f'Glyph not found: {component}')
    size = struct.unpack_from('<I', data, start + 2)[0]
    image = Image.open(BytesIO(data[start:start + size]))
    if image.size != (64, 32):
        raise ValueError(f'Unexpected glyph size for {component}: {image.size}')
    # Delphi speed buttons store normal and pressed states side by side.
    return transparent_background(image.crop((0, 0, 32, 32)), component == 'SB_EraseObj')

def main():
    OUTPUT.mkdir(parents=True, exist_ok=True)
    data = (SOURCE / 'MainWin.dfm').read_bytes()
    for tool, component in TOOLS.items():
        form_glyph(data, component).save(OUTPUT / f'{tool}.png', optimize=True)
    hand = transparent_background(Image.open(SOURCE / 'Viewer/BMP/HAND.BMP'), preserve_interior=True)
    hand.thumbnail((29, 31), Image.Resampling.LANCZOS)
    select = Image.new('RGBA', (32, 32))
    select.alpha_composite(hand, ((32 - hand.width) // 2, (32 - hand.height) // 2))
    select.save(OUTPUT / 'select.png', optimize=True)

if __name__ == '__main__':
    main()
