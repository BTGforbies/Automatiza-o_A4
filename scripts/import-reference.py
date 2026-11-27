"""Import the approved SVG artwork without flattening its vector paths.

Usage: python scripts/import-reference.py overview.svg
"""
import copy
import re
import sys
import xml.etree.ElementTree as ET
from pathlib import Path

ET.register_namespace('', 'http://www.w3.org/2000/svg')
ET.register_namespace('xlink', 'http://www.w3.org/1999/xlink')
source = ET.parse(sys.argv[1]).getroot()
destination = Path(__file__).resolve().parents[1] / 'assets' / 'templates'
destination.mkdir(parents=True, exist_ok=True)


def export(name, indices, viewbox, width, height):
    root = ET.Element(source.tag, width=str(width), height=str(height), viewBox=viewbox,
                      fill=source.get('fill', 'none'))
    for index in indices:
        root.append(copy.deepcopy(source[index]))
    # Copy only definitions that are referenced by this piece of the artwork.
    definitions = {node.get('id'): node for node in source[-1] if node.get('id')}
    needed = set()
    pending = re.findall(r'(?:url\(#|href="#)([^)"\s]+)', ET.tostring(root, encoding='unicode'))
    while pending:
        key = pending.pop()
        if key in needed or key not in definitions:
            continue
        needed.add(key)
        pending += re.findall(r'(?:url\(#|href="#)([^)"\s]+)', ET.tostring(definitions[key], encoding='unicode'))
    defs = ET.SubElement(root, '{http://www.w3.org/2000/svg}defs')
    for key, node in definitions.items():
        if key in needed:
            defs.append(copy.deepcopy(node))
    artwork = ET.tostring(root, encoding='unicode').replace('\r\n', '\n').replace('\r', '\n')
    (destination / name).write_text(artwork, encoding='utf-8', newline='\n')


# Edition is live text in the report. Do not bake it into the background artwork.
export('header.svg', [0, 1, 2, 3, 4, 14, 173, 174, 175, 176], '0 0 1229 178', 1229, 178)
export('footer.svg', range(67, 170), '0 1680 1229 59', 1229, 59)
