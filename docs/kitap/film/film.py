#!/usr/bin/env python3
"""raw/<name>/cut.json -> vid/<name>.mp4 : slow enough to follow. Each step: the caption alone first, then the work at half speed, then a pause on the result."""
import json, subprocess, sys, os
from PIL import Image, ImageDraw, ImageFont
R = os.path.dirname(os.path.abspath(__file__)); FPS = 15; W, H = 1280, 720; BAR = 88
SLOW = 0.5; REST = 2.0                                # speed of the work; pause on the result of a step
B = '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'; F = lambda n: ImageFont.truetype(B, n)
def read_time(s): return max(3.0, 1.2 + 0.075 * len(s))
def plan(d):
    """[(frame, caption, mode, seconds)]; mode: '' work, 'r' caption to be read, 'c' calculating"""
    fr = d['frames']; caps = d['caps']; end = d['end']; T = [f[0] for f in fr]
    fast = [(a, b) for a, b in d['fast'] if b - a > 2.2]; out = []
    def at(t):
        import bisect
        return max(0, bisect.bisect_right(T, t) - 1)
    for k, (t0, s) in enumerate(caps):
        t1 = caps[k + 1][0] if k + 1 < len(caps) else end
        out.append((at(t0), k, 'r', read_time(s))); t = t0
        cuts = sorted({t0, t1, *[x for x in T if t0 < x < t1], *[x for f in fast for x in f if t0 < x < t1]})
        for a, b in zip(cuts, cuts[1:]):
            q = next(((y - x) for x, y in fast if x <= a < y), None)
            if q: out.append((at(a), k, 'c', (b - a) * 3.0 / q))
            else: out.append((at(a), k, '', min((b - a) / SLOW, 1.0 + (b - a) * 0.7)))  # a still picture needs no slowing
        out.append((at(t1 - 1e-4), k, '', REST))
    return out
def make(name, title):
    d = json.load(open(f'{R}/raw/{name}/cut.json')); fr, caps = d['frames'], d['caps']; P = plan(d); n = len(caps)
    ff = subprocess.Popen(['ffmpeg', '-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{W}x{H+BAR}', '-r', str(FPS), '-i', '-', '-c:v', 'libx264', '-preset', 'medium', '-crf', '29', '-tune', 'animation', '-pix_fmt', 'yuv420p', '-g', '150', '-movflags', '+faststart', f'{R}/vid/{name}.mp4'], stdin=subprocess.PIPE)
    done = [0, 0.0]                                   # film frames written, seconds wanted
    def put(im, s):
        done[1] += s; k = round(done[1] * FPS) - done[0]
        if k > 0:
            b = im.tobytes(); done[0] += k
            for _ in range(k): ff.stdin.write(b)
    c = Image.new('RGB', (W, H + BAR), '#0F141B'); g = ImageDraw.Draw(c)
    g.text((W / 2, 340), title, font=F(46), fill='#fff', anchor='mm'); g.text((W / 2, 410), 'CADRUN eğitim videosu', font=F(22), fill='#5CC8FF', anchor='mm'); put(c, 3)
    last = im = None
    for i, j, m, s in P:
        if (i, j, m) != last:
            im = Image.new('RGB', (W, H + BAR), '#0F141B'); im.paste(Image.open(fr[i][1]).convert('RGB').resize((W, H)), (0, 0)); g = ImageDraw.Draw(im)
            if m == 'r': g.rectangle((0, H, W, H + BAR), fill='#FFD60A')
            ink = '#111' if m == 'r' else '#fff'; no = f'{j+1}/{n}'
            g.text((24, H + BAR / 2), no, font=F(24), fill='#555' if m == 'r' else '#FFD60A', anchor='lm'); x = 24 + g.textlength(no, font=F(24)) + 22
            z = 30; room = W - x - 24 - (180 if m == 'c' else 0)
            while z > 18 and g.textlength(caps[j][1], font=F(z)) > room: z -= 1
            g.text((x, H + BAR / 2), caps[j][1], font=F(z), fill=ink, anchor='lm')
            if m == 'c': g.text((W - 20, H + BAR / 2), 'hesaplanıyor »', font=F(18), fill='#FFD60A', anchor='rm')
            g.rectangle((0, H - 4, W * (j + 1) / n, H), fill='#FFD60A'); last = (i, j, m)
        put(im, s)
    put(im, 2.5); ff.stdin.close(); ff.wait()
    print(name, f'{done[0]/FPS:.0f} s', f"{os.path.getsize(f'{R}/vid/{name}.mp4')/1e6:.2f} MB")
if __name__ == '__main__': make(sys.argv[1], sys.argv[2])
