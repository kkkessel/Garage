"""Render small orbit previews for systems without WebGL."""
import argparse
from base64 import b64decode
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
from threading import Thread
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--chromium", type=Path)
parser.add_argument("--single-process", action="store_true")
parser.add_argument("--contact", type=Path, help="Optional directory for checking rendered angles")
args = parser.parse_args()
server = ThreadingHTTPServer(("127.0.0.1", 0), partial(SimpleHTTPRequestHandler, directory=root/"web"))
Thread(target=server.serve_forever, daemon=True).start()

with sync_playwright() as playwright:
    browser_args = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"]
    if args.single_process:
        browser_args.extend(["--single-process", "--no-zygote"])
    browser = playwright.chromium.launch(executable_path=args.chromium, args=browser_args)
    page = browser.new_page()
    page.goto(f"http://127.0.0.1:{server.server_port}/")
    page.evaluate("""() => {
        const canvas = document.createElement('canvas');
        canvas.width = 576;
        canvas.height = 306;
        const graphics = GarageCar.createGraphics(canvas, true);
        if (!graphics) throw Error('WebGL is required for generating orbit frames.');
        window.renderOrbit = (color) => Array.from({length: 24}, (_, index) => {
            const yaw = GarageCar.initial.yaw + index / 24 * Math.PI * 2;
            graphics.draw(yaw, GarageCar.initial.pitch, GarageData.colors[color].rgb);
            return canvas.toDataURL('image/webp', 0.83);
        });
    }""")
    colors = page.evaluate("Object.keys(GarageData.colors)")
    result = {color: page.evaluate("color => renderOrbit(color)", color) for color in colors}
    browser.close()

source = "window.GarageFallback = " + json.dumps(result, separators=(",", ":")) + ";\n"
(root / "web" / "fallback.js").write_text(source)
if args.contact:
    args.contact.mkdir(parents=True, exist_ok=True)
    for index in (0, 3, 6, 9, 12, 15, 18, 21):
        data = result["sochi"][index].split(",", 1)[1]
        (args.contact / f"angle-{index:02}.webp").write_bytes(b64decode(data))
print(f"{len(colors)*24} orbit frames, {len(source):,} bytes")
