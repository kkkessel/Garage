"""Produce the high-density UI glyphs and iOS app icons."""
from base64 import b64encode
from io import BytesIO
from pathlib import Path
import subprocess
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "ios" / "Icons"

paths = {
    "car": 'M3 16v2m18-2v2M5.2 11l1.5-4A2 2 0 0 1 8.6 6h6.8a2 2 0 0 1 1.9 1l1.5 4M3 15v-1.6A2.4 2.4 0 0 1 5.4 11h13.2a2.4 2.4 0 0 1 2.4 2.4V16H3zm3.5-1.4h1.7m7.6 0h1.7',
    "wrench": 'M14.4 5.2a5 5 0 0 1 5.5-2l-3.1 3.2.7 2.2 2.2.7 3.1-3.1a5 5 0 0 1-6.3 6l-7.9 8a2.3 2.3 0 1 1-3.3-3.2l8.1-8a5 5 0 0 1 1-3.8Z',
    "history": 'M3 12a9 9 0 1 1 2.6 6.4M3 5.5V12h6.5M12 7.5v4.7l3 2',
    "settings": 'M10 3.5h4l.6 2.1 1.4.8 2.1-.6 2 3.4-1.6 1.5v1.7l1.6 1.5-2 3.4-2.1-.6-1.4.8-.6 2.2h-4l-.6-2.2-1.4-.8-2.1.6-2-3.4 1.6-1.5v-1.7L3.8 9.2l2-3.4 2.1.6 1.4-.8L10 3.5zM15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z',
    "gauge": 'M4.6 18a8 8 0 1 1 14.8 0H4.6ZM12 14l3.8-4M7.1 12.5h1.1M12 8.1v1.1m3.9 3.3H17',
    "plus": 'M12 4.5v15m-7.5-7.5h15',
    "checklist": 'm3 6 1.7 1.7L8 4.5M11 6h9M3 12l1.7 1.7L8 10.5m3 1.5h9M3 18l1.7 1.7L8 16.5m3 1.5h9',
    "edit": 'm4.5 15.9-1 4.6 4.6-1L19 8.6a2.1 2.1 0 0 0-3-3L4.5 15.9Zm10-9 2.8 2.8',
    "check": 'm5.5 12.3 4.2 4.3 8.8-9.2',
    "close": 'm6 6 12 12M18 6 6 18',
    "chevron": 'm9 5 6.5 7L9 19',
    "orbit-icon": 'M19 8a8 8 0 0 0-13.6-.6L3 10m0-5.3V10h5.3M5 16a8 8 0 0 0 13.6.6L21 14m0 5.3V14h-5.3',
    "fuel": 'M4 20V6a1.8 1.8 0 0 1 1.8-1.8h5.3A1.8 1.8 0 0 1 13 6v14m-11 0h13M4 10h9m0 3h2a2 2 0 0 1 2 2v2a1.5 1.5 0 0 0 3 0v-5l-3-3m3 3V7.5l-2.4-2.6',
    "oil": 'M4 10h3.5l2-2H15l1.5 2h2L22 7.5l-1.7 5L16 17H7l-3-3v-4Zm6-2V5.5h4.5M4 11.5H2.5V8.7h5.3M20 17c0 1.1-.7 1.7-1.5 1.7s-1.5-.6-1.5-1.7c0-.7.8-1.7 1.5-2.5.7.8 1.5 1.8 1.5 2.5Z',
    "filter": 'M4 7h16M7 12h10m-7 5h4',
    "air-filter": 'M5.5 4.5h13l2.5 9v2H3v-2l2.5-9Zm-2.5 9h18M8.2 7l-.7 4m4.5-4v4m3.8-4 .7 4M8 18v2.5m4-2.5v3.5m4-3.5v2.5',
    "cabin-filter": 'M4 12.5 5.7 8h12.6l1.7 4.5v6.2H4v-6.2Zm0 .5h16M6.5 18.7V21m11-2.3V21M8 15.7v.7m4-.7v.7m4-.7v.7M9 5l2-2m2 2 2-2',
    "fuel-filter": 'M8 6.5h8.5L19 9v6l-2.5 2.5H8L5.5 15V9L8 6.5ZM2.5 12h3m13.5 0h2.5M12.3 9.5c-1.27 1.51-2.05 2.57-2.05 3.43a2.05 2.05 0 0 0 4.1 0c0-.86-.78-1.92-2.05-3.43Z',
    "timing": 'M6.9 5.8h10.2a5.9 5.9 0 0 1 0 11.8H6.9a5.9 5.9 0 0 1 0-11.8Zm3 5.9a3 3 0 1 1-6 0 3 3 0 0 1 6 0Zm10.2 0a3 3 0 1 1-6 0 3 3 0 0 1 6 0ZM11 5.8v1.6m2-1.6v1.6m-2 8.6v1.6m2-1.6v1.6',
    "brake": 'M20 14a8 8 0 1 1-10-10M13 4a8 8 0 0 1 7 7h-5l-2-2V4Zm2.3 10.1a3.7 3.7 0 1 1-5.4-4.3',
    "front-brake": 'M19.2 14.5a8.6 8.6 0 1 1-6.8-10.9m3 1.1a8.9 8.9 0 0 1 5.4 6.9h-4.3a5 5 0 0 0-2.9-3.5l1.8-3.4Zm-1.3 7.4a2.4 2.4 0 1 1-4.8 0 2.4 2.4 0 0 1 4.8 0ZM6.6 10l.8.4m.9 6.1.6-.6m5.9.9-.5-.8',
    "rear-brake": 'M6.7 4.9A8.8 8.8 0 0 0 6.7 19l2.6-2.5a5.2 5.2 0 0 1 0-9l-2.6-2.6Zm10.6 0-2.6 2.6a5.2 5.2 0 0 1 0 9l2.6 2.5a8.8 8.8 0 0 0 0-14.1ZM10 3.6h4m-4 16.8h4m-2-9.9v3',
    "tire": 'M15.5 3.2c3 0 5 4 5 8.8s-2 8.8-5 8.8H9.4c-3.1 0-5.3-3.9-5.3-8.8s2.2-8.8 5.3-8.8h6.1Zm0 0c-2.6 0-4.9 3.9-4.9 8.8s2.3 8.8 4.9 8.8M18 12c0 2.4-1.1 4.5-2.5 4.5S13 14.4 13 12s1.1-4.5 2.5-4.5S18 9.6 18 12ZM5.5 7.8h4.2M4.3 12h4.5m-3.3 4.2h4.2',
    "fluid": 'M12 3.5C9.4 7 5.5 11 5.5 15a6.5 6.5 0 0 0 13 0c0-4-3.9-8-6.5-11.5ZM9 15.3c0 1.6 1.2 2.7 2.5 2.8',
    "coolant": 'M8.3 12V5a2.2 2.2 0 0 1 4.4 0v7a3.8 3.8 0 0 1 1.6 3.1 3.8 3.8 0 0 1-7.6 0A3.8 3.8 0 0 1 8.3 12ZM10.5 9.2v6m4.9-8.3h3.1m-3.1 3.8h2.1M3 21c1.4 0 1.5-1.5 3-1.5S7.5 21 9 21s1.5-1.5 3-1.5 1.5 1.5 3 1.5 1.5-1.5 3-1.5 1.5 1.5 3 1.5',
    "plug": 'M10 2.8h4v6h-4v-6Zm-.8 6h5.6l1.8 2.5-1.8 2.5H9.2l-1.8-2.5 1.8-2.5ZM10 13.8v5.1h4v-5.1m-4 2.5h4m-4 2h4m0 .6V21h-2m6-2 1.5-1.5m-1 4 2.1-.4',
    "gear": 'M12 4v7m-6-7v7h12V4M6 17v-6m6 9v-9m6 0v6M4.5 4h3m3 0h3m3 0h3',
    "battery": 'M4 7h14.5a1 1 0 0 1 1 1v1.5h1.7v5h-1.7V16a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1Zm3 5h3m4 0h3m-1.5-1.5v3',
    "throttle": 'M5.4 4.8h10.2a2 2 0 0 1 2 2v10.4a2 2 0 0 1-2 2H5.4a2 2 0 0 1-2-2V6.8a2 2 0 0 1 2-2Zm9.7 7.3a4.6 4.6 0 1 1-9.2 0 4.6 4.6 0 0 1 9.2 0ZM7.3 8.9l6.5 6.5M20.2 8.5v4m-2-2h4',
    "engine": 'M8 5h7m-3.5 0v3M5.5 9h3l1-1h5l2.5 2.5h2v-2h2.5v10H19v-2h-2L15.5 19H9.2l-3.7-3.5V9Zm-3 1.5v4m0-2h3m5.5 0h3.7m-3.7 3h2',
    "service-other": 'M3 7A2 2 0 0 1 5 5h4.1l2.2 2.4H19a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Zm5 6.2h.15m3.85 0h.15m3.85 0h.15',
    "category-tag": 'M4 11.2 11.2 4h7.6A1.2 1.2 0 0 1 20 5.2v7.6L12.8 20a1.7 1.7 0 0 1-2.4 0L4 13.6a1.7 1.7 0 0 1 0-2.4ZM16.8 7.1h.1',
    "trash": 'M4.5 6.5h15m-10.5 0V4h6v2.5m2.8 0-1 13.5h-9.6l-1-13.5m4.2 3.4v6.8m3.2-6.8v6.8',
    "parts": 'm12 3 8.3 4.7v8.6L12 21l-8.3-4.7V7.7L12 3Zm0 9 8-4.3M12 12 4 7.7M12 12v9m-4.4-15.5 8.2 4.5',
    "parking": 'M6 20h12a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2Zm3.2-4.2V8h4a2.5 2.5 0 0 1 0 5h-4',
    "shield": 'm12 3 7 3v4.8c0 4.3-2.7 7.6-7 10.2-4.3-2.6-7-5.9-7-10.2V6l7-3Zm-3.3 9.7 2.2 2.2 4.5-4.7',
    "dots": 'M6.5 12h.2m5.2 0h.2m5.2 0h.2',
    "paint": 'm4.5 14 8.8-8.8 6.4 6.4-8.8 8.8L4.5 14Zm2.7-8.7 4.3 4.3m-6.7 4.3h12.7m2.1 1.7c-1.9 2.3-2.1 3.1-1.5 4.2a1.8 1.8 0 0 0 3.1 0c.6-1.1.4-1.9-1.6-4.2Z',
    "theme": 'M12 3.2a8.8 8.8 0 1 1 0 17.6 8.8 8.8 0 0 1 0-17.6ZM12 5.5v13m2-11.5v10m2-8.2v6.4m2-4.4v2.4',
    "export": 'M12 15V3m-4 4 4-4 4 4M5 12v7a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-7',
    "import": 'M12 3v12m-4-4 4 4 4-4M5 12v7a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-7',
}

def raster(path, size, stroke=1.75):
    src = f'<svg xmlns="http://www.w3.org/2000/svg" width="{size}" height="{size}" viewBox="0 0 24 24"><path d="{path}" fill="none" stroke="#fff" stroke-width="{stroke}" stroke-linecap="round" stroke-linejoin="round"/></svg>'
    return subprocess.check_output(["inkscape", "--pipe", "--export-type=png", "--export-filename=-"], input=src.encode(), stderr=subprocess.DEVNULL)

lines = []
for name, path in paths.items():
    glyph = b64encode(raster(path, 72, 2.5 if name == "dots" else 1.76)).decode()
    lines.append(f'.{name} {{ --glyph: url(data:image/png;base64,{glyph}); }}')
(ROOT / "web" / "icons.css").write_text("\n".join(lines)+"\n")

OUT.mkdir(exist_ok=True)
size = 1024
base = Image.new("RGB", (size,size))
gradient = []
for y in range(size):
    for x in range(size):
        intensity = max(0, 1-(((x-380)/940)**2 + ((y-270)/850)**2))
        gradient.append((round(17+37*intensity),round(32+54*intensity),round(67+94*intensity)))
base.putdata(gradient)
overlay = Image.new("RGBA", (size,size), (0,0,0,0))
draw = ImageDraw.Draw(overlay)
draw.rounded_rectangle((202,204,822,824),radius=144,outline=(153,186,255,86),width=10)
glyph = Image.open(BytesIO(raster(paths["car"],640,1.30))).convert("RGBA")
base.paste(overlay,(0,0),overlay)
base.paste(glyph,(192,173),glyph)
ImageDraw.Draw(base).rounded_rectangle((433,725,591,739),radius=7,fill=(160,187,255))
for filename, n in {"AppIcon.png":1024,"Icon60@2x.png":120,"Icon60@3x.png":180}.items():
    base.resize((n,n),Image.Resampling.LANCZOS).save(OUT / filename, optimize=True)
