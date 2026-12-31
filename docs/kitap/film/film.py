#!/usr/bin/env python3
"""raw/<name>/cut.json -> vid/<name>.mp4 : frames on their real times, long calculations squeezed, captions drawn in."""
import json, subprocess, sys, os
from PIL import Image, ImageDraw, ImageFont
R = os.path.dirname(os.path.abspath(__file__)); FPS = 15; W, H = 1280, 720; BAR = 64
B = '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'
def make(name, title):
    d = json.load(open(f'{R}/raw/{name}/cut.json')); fr = d['frames']; caps = d['caps']; end = d['end']; t0 = max(fr[0][0], caps[0][0] - .3) if caps else fr[0][0]
    fast = [(a, b) for a, b in d['fast'] if b - a > 2.2]
    def speed(t): return next(((b - a) / 1.6 for a, b in fast if a <= t < b), 1.0)
    out = []; t = t0; i = 0; j = -1
    while t < end:                                   # real time of every film frame
        while i + 1 < len(fr) and fr[i + 1][0] <= t: i += 1
        while j + 1 < len(caps) and caps[j + 1][0] <= t: j += 1
        out.append((i, j, speed(t) > 1)); t += speed(t) / FPS
    f1, f2, f3 = ImageFont.truetype(B, 25), ImageFont.truetype(B, 46), ImageFont.truetype(B, 22)
    ff = subprocess.Popen(['ffmpeg', '-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{W}x{H+BAR}', '-r', str(FPS), '-i', '-', '-c:v', 'libx264', '-preset', 'slow', '-crf', '29', '-tune', 'animation', '-pix_fmt', 'yuv420p', '-g', '150', '-movflags', '+faststart', f'{R}/vid/{name}.mp4'], stdin=subprocess.PIPE)
    def put(im, n=1):
        b = im.tobytes()
        for _ in range(n): ff.stdin.write(b)
    c = Image.new('RGB', (W, H + BAR), '#0F141B'); g = ImageDraw.Draw(c)
    g.text((W / 2, 330), title, font=f2, fill='#fff', anchor='mm'); g.text((W / 2, 400), 'CADRUN eğitim videosu', font=f3, fill='#5CC8FF', anchor='mm'); put(c, int(FPS * 2))
    last = None; im = None
    for i, j, q in out:
        if (i, j, q) != last:
            im = Image.new('RGB', (W, H + BAR), '#0F141B'); im.paste(Image.open(fr[i][1]).convert('RGB').resize((W, H)), (0, 0)); g = ImageDraw.Draw(im)
            g.rectangle((0, H, 6, H + BAR), fill='#FFD60A')
            s = caps[j][1] if j >= 0 else ''; f = f1
            while g.textlength(s, font=f) > W - 60 - (170 if q else 0): f = ImageFont.truetype(B, f.size - 1)
            g.text((26, H + BAR / 2), s, font=f, fill='#fff', anchor='lm')
            if q: g.text((W - 20, H + BAR / 2), 'hesaplanıyor »', font=ImageFont.truetype(B, 18), fill='#FFD60A', anchor='rm')
            last = (i, j, q)
        put(im)
    put(im, FPS * 2); ff.stdin.close(); ff.wait()
    print(name, f'{len(out)/FPS+4:.0f} s', f"{os.path.getsize(f'{R}/vid/{name}.mp4')/1e6:.2f} MB")
if __name__ == '__main__': make(sys.argv[1], sys.argv[2])
