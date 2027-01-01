"""Short manuals (EN, DE, ES): the PDF exported from the document, with its pictures taken anew and made smaller.

python3 docs/kitap/kisa.py exported.pdf PICTURES out.pdf

The pictures come from docs/kitap/film (kisa.js for the kk ones), in the order of the figures in the manual.
"""
import sys
from PIL import Image
from pypdf import PdfReader, PdfWriter

KEYS = """01-baslangic 01-ekran 02-komut 02-plaka 03-katman 04-olculu 04-deger 04-deger2 kk-09 kk-10 07-taslak kk-12 kk-13
kk-14 07-kenar 07-govde kk-17 08-kesit 08-t1 15-pencere 15-olcu 14-cakisik 14-montaj 12-bukum kk-25 20-mil 21-projeler
21-model 22-turler 22-kosul 22-sonuc 24-tezgah 24-plan 24-sim2 24-gkod kk-36 25-sim kk-38""".split()


def figures(page):
    """The pictures of a page from top to bottom: their names are in the order of drawing."""
    place = []
    def seen(op, args, cm, tm):
        if op == b"Do":
            place.append((str(args[0]), cm[5]))
    page.extract_text(visitor_operand_before=seen)
    return {name: i for i, (name, _) in enumerate(place)}


def main(src, pictures, dst):
    out, n = PdfWriter(clone_from=src), 0
    for page in out.pages:
        order = figures(page)
        for im in sorted(page.images, key=lambda i: order.get("/" + i.name.rsplit(".", 1)[0], 99)):
            old = im.image
            new = Image.open(f"{pictures}/{KEYS[n]}.jpg").convert("RGB")
            # the place on the page keeps its shape: the rest of it is filled with the colour of the picture's corner
            w = 1300 if old.width > 1300 else old.width
            h = round(w * old.height / old.width)
            k = min(w / new.width, h / new.height)
            small = new.resize((round(new.width * k), round(new.height * k)), Image.LANCZOS)
            board = Image.new("RGB", (w, h), "white" if (w - small.width > 4 or h - small.height > 4) else small.getpixel((0, 0)))
            board.paste(small, ((w - small.width) // 2, (h - small.height) // 2))
            im.replace(board, quality=82)
            n += 1
    if n != len(KEYS):
        sys.exit(f"{n} pictures in the PDF, {len(KEYS)} expected")
    out.compress_identical_objects()
    out.write(dst)
    print(dst, len(PdfReader(dst).pages), "pages", n, "pictures")


if __name__ == "__main__":
    main(*sys.argv[1:4])
