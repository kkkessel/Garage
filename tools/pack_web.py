"""Bundle the same offline UI for Xcode and for a browser preview."""
import argparse
from pathlib import Path
import re

root = Path(__file__).resolve().parents[1]
web = root / "web"
page = (web / "index.html").read_text(encoding="utf-8")
page = re.sub(r'<link rel="stylesheet" href="([a-z]+\.css)">',
              lambda match: "<style>\n" + (web / match[1]).read_text() + "\n</style>", page)
page = re.sub(r'<script src="([a-z]+\.js)"></script>',
              lambda match: "<script>\n" + (web / match[1]).read_text() + "\n</script>", page)
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("preview", type=Path, nargs="?")
args = parser.parse_args()
(root / "ios" / "GarageWeb.html").write_text(page, encoding="utf-8")
if args.preview:
    args.preview.write_text(page, encoding="utf-8")
