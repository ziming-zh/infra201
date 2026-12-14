"""Add the GoatCounter visit counter to every served page, just before </head>.
Run by the deploy workflow on the checked-out copy, so pages in the repo stay untouched and
every new episode is counted without its build knowing about it. Counts are at
https://<CODE>.goatcounter.com. Idempotent: a page that already has the tag is left alone.
Usage: python3 scripts/analytics.py [root]   (default: the repo root)"""
import pathlib, sys

CODE = "ziming-zh"   # the GoatCounter site code: https://<CODE>.goatcounter.com
TAG = ('<script data-goatcounter="https://%s.goatcounter.com/count" '
       'async src="//gc.zgo.at/count.js"></script>' % CODE)
SKIP = {"scripts", "templates", "sources", "plugin", ".git"}   # build inputs, not served pages

def apply(page):
    if "data-goatcounter=" in page or "</head>" not in page:
        return page
    return page.replace("</head>", TAG + "\n</head>", 1)

if __name__ == "__main__":
    root = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else pathlib.Path(__file__).resolve().parent.parent)
    n = 0
    for p in root.rglob("*.html"):
        if SKIP & set(p.relative_to(root).parts):
            continue
        old = p.read_text(encoding="utf-8"); new = apply(old)
        if new != old:
            p.write_text(new, encoding="utf-8"); n += 1
    print(f"goatcounter: tagged {n} pages")
