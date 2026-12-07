"""Pack a small log-encoded studio reflection map for the offline viewer."""
import argparse
from base64 import b64encode
from pathlib import Path
import cv2
import numpy as np

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("hdr", type=Path, help="Studio Small 09 Radiance HDR from Poly Haven")
args = parser.parse_args()
image = cv2.imread(str(args.hdr), cv2.IMREAD_UNCHANGED)
if image is None or image.ndim != 3 or image.shape[-1] != 3:
    raise SystemExit("Pass a valid RGB Radiance HDR file.")
rgb = cv2.resize(image[:, :, ::-1], (256, 128), interpolation=cv2.INTER_AREA)
whites = np.percentile(rgb, 73, axis=(0, 1))
normalized = rgb * (whites.mean() / whites) * (.42 / np.median(rgb))
encoded = np.rint(np.clip(np.log2(1 + normalized) / 5, 0, 1) * 255).astype(np.uint8)
output = Path(__file__).resolve().parents[1] / "web" / "reflections.js"
output.write_text("window.GarageReflections = '" + b64encode(encoded.tobytes()).decode() + "';\n")
