"""Inline assets/theme.css (the site palette) into a built page, just before </head>.
Every sources/<slug>/build.py calls apply(); overview pages get it from their episode shell.
Idempotent: a page that already has the block gets the current file instead."""
import pathlib, re
CSS = pathlib.Path(__file__).resolve().parent.parent / "assets" / "theme.css"
A, B = "<style id=\"infra201-theme\">", "</style><!-- /infra201 theme -->"

def apply(page):
    block = A + "\n" + CSS.read_text(encoding="utf-8") + B
    if A in page:
        return re.sub(re.escape(A) + r".*?" + re.escape(B), lambda m: block, page, flags=re.S)
    assert "</head>" in page
    return page.replace("</head>", block + "\n</head>", 1)

if __name__ == "__main__":   # re-theme pages in place: python3 scripts/theme.py episodes/*/index.html ...
    import sys
    for f in sys.argv[1:]:
        p = pathlib.Path(f); tmp = p.with_suffix(".tmp")
        tmp.write_text(apply(p.read_text(encoding="utf-8")), encoding="utf-8"); tmp.replace(p)   # atomic: readers never see half a page
