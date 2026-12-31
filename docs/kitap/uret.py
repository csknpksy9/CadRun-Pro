#!/usr/bin/env python3
"""metin/*.md -> the training book as a PDF.  python uret.py <pictures dir> <videos dir> <out.pdf>
Marks in the text: [[resim KEY yarım | caption]]  [[video vNN]]  [[dene]] task  [[araclar]] (tables of every ribbon tab)"""
import html, io, json, os, re, subprocess, sys, tempfile
import markdown
from PIL import Image
from pypdf import PdfReader, PdfWriter
from pypdf.generic import NameObject
R = os.path.dirname(os.path.abspath(__file__)); IMG, VID, OUT = [os.path.abspath(a) for a in sys.argv[1:4]]
FRONT = os.environ.get('FRONTEND', os.path.join(R, '../../frontend')); TMP = tempfile.mkdtemp()
WEB = 'https://github.com/csknpksy9/CadRun-Pro/blob/videolar/'
TITLES = json.load(open(f'{R}/videolar.json')); VERSION = json.load(open(f'{FRONT}/package.json'))['version'].rsplit('.', 1)[0]
used, figures = set(), 0

def picture(key, half):
    src = f'{IMG}/{key}.jpg'; im = Image.open(src).convert('RGB'); w = 1000 if half else 1400
    if im.width > w: im = im.resize((w, round(im.height * w / im.width)), Image.LANCZOS)
    im.save(f'{TMP}/{key}.jpg', quality=70, optimize=True, progressive=True); used.add(key); return im.width / im.height

def figure(m):
    global figures
    key, how, cap = m[1], (m[2] or '').strip(), m[3].strip(); figures += 1; r = picture(key, how == 'yarım')
    wide = '' if how == 'yarım' else f' style="max-width:{min(150, round(r * 100))}mm"'
    return f'<figure class="{"half" if how == "yarım" else "full"}"{wide}><img src="{key}.jpg"><figcaption><b>Resim {figures}.</b> {html.escape(cap)}</figcaption></figure>'

def seconds(key):
    s = float(subprocess.check_output(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f'{VID}/{key}.mp4'])); return f'{int(s // 60)}:{int(s % 60):02d}'
def video(m):
    k = m[1]; return f'<a class="video" href="{WEB}{k}.mp4"><span class="play"></span><span><b>Video: {html.escape(TITLES[k])}</b><br><i>{seconds(k)} dakika · GitHub’da açılır, internet gerekir</i></span></a>'

def tools(_):
    js = "import {RIBBON,toolsOf} from '%s/src/cad/ribbon.js'; console.log('@@'+JSON.stringify(Object.values(RIBBON).map(t=>[t.label,t.panels.map(p=>[p.title,toolsOf(p).map(x=>[x[0],x[1]])])])))" % os.path.abspath(FRONT)
    f = f'{TMP}/t.mjs'; open(f, 'w').write(js); out = subprocess.check_output(['npx', 'vite-node', f], cwd=FRONT, text=True, stderr=subprocess.DEVNULL)
    s = ''
    for label, panels in json.loads(next(l for l in out.splitlines() if l.startswith('@@'))[2:]):
        rows, seen = '', set()
        for title, ts in panels:
            c = []
            for cmd, name in ts:
                if (cmd, name) in seen or any(cmd == a for a, _ in seen): continue
                seen.add((cmd, name)); c.append(f'{html.escape(name)} <code>{html.escape(cmd)}</code>')
            if c: rows += f'<tr><td>{html.escape(title)}</td><td>{" · ".join(c)}</td></tr>'
        s += f'<h3>{html.escape(label)}</h3><table class="tools"><tbody>{rows}</tbody></table>'
    return s

md = '\n\n'.join(open(f'{R}/metin/{f}', encoding='utf8').read() for f in sorted(os.listdir(f'{R}/metin')))
md = re.sub(r'\[\[resim (\S+)( yarım| geniş)? \| (.+?)\]\]', figure, md)
md = re.sub(r'\[\[video (v\d+)\]\]', video, md)
md = re.sub(r'(<figure class="half">(?:(?!</figure>).)*</figure>)\s*(<figure class="half">(?:(?!</figure>).)*</figure>)', r'<div class="pair">\1\2</div>', md, flags=re.S)
md = re.sub(r'\[\[dene\]\] (.+)', lambda m: '<div class="try" markdown="1">\n**Kendinizi deneyin.** ' + m[1] + '\n</div>', md)
md = re.sub(r'\[\[araclar\]\]', tools, md)
assert '[[' not in md, re.findall(r'\[\[.{0,60}', md)[:5]
body = markdown.markdown(md, extensions=['tables', 'sane_lists', 'md_in_html', 'fenced_code'])
heads = []; chapter = 0
def head(m):
    global chapter
    t = m[1]; i = len(heads); part = t.startswith('KISIM') or t == 'EKLER'; plain = re.sub('<.*?>', '', t)
    if part:
        heads.append([plain, 0, 0]); a, _, b = t.partition('. '); return f'<h1 class="part" id="h{i}"><small>{a if b else ""}</small>{b or "Ekler"}</h1>'
    if not plain.startswith(('Bu kitap', 'Ek ')): chapter += 1; plain = f'{chapter}. {plain}'
    heads.append([plain, 1, 0]); return f'<h1 id="h{i}">{plain}</h1>'
body = re.sub(r'<h1>(.*?)</h1>', head, body)
css = open(f'{R}/kitap.css').read(); logo = open(f'{FRONT}/public/favicon.svg').read(); picture('21-model', False); picture('k6-kalip', False)
n = len([k for k in TITLES if f'/{k}.mp4' in body])
def page():
    toc = ''.join(f'<a class="{"tp" if not l else "tc"}" href="#h{i}"><span>{html.escape(t)}</span><span>{p or ""}</span></a>' for i, (t, l, p) in enumerate(heads))
    cover = f'<section class="cover"><div class="logo">{logo}<b>CADRUN</b></div><h2>Eğitim Kitabı</h2><p>Resimli ve videolu, başlangıçtan ileri seviyeye. 2B çizim, 3B tasarım, sac, montaj, teknik resim, analiz, CAM ve kalıp.</p><img src="k6-kalip.jpg"><footer>Sürüm {VERSION} · {n} video, {figures} resim · Özgür ve ücretsiz</footer></section>'
    open(f'{TMP}/k.html', 'w', encoding='utf8').write(f'<!doctype html><html lang="tr"><meta charset="utf8"><title>CADRUN Eğitim Kitabı</title><style>{css}</style><body>{cover}<nav><h2>İçindekiler</h2>{toc}</nav><main>{body}</main></body></html>')
    js = "const {chromium}=require('playwright');(async()=>{const b=await chromium.launch();const p=await b.newPage();await p.goto('file://%s/k.html');await p.setViewportSize({width:658,height:1000});if(await p.evaluate(()=>[...document.querySelectorAll('main *')].some(e=>e.getBoundingClientRect().right>innerWidth+3)))throw Error('Sayfadan geniş içerik var, baskı küçülür');await p.pdf({path:'%s/k.pdf',format:'A4',printBackground:true,preferCSSPageSize:true,tagged:true,outline:true,displayHeaderFooter:true,headerTemplate:'<span></span>',footerTemplate:'<div style=\"font:8px sans-serif;color:#8a94a3;width:100%%;padding:0 18mm;display:flex;justify-content:space-between\"><span>CADRUN Eğitim Kitabı</span><span class=pageNumber></span></div>'});await b.close()})()" % (TMP, TMP)
    subprocess.check_call(['node', '-e', js], cwd=R)
    r = PdfReader(f'{TMP}/k.pdf'); d = r.named_destinations; return r, d
r, d = page()
for i, h in enumerate(heads):
    k = next((x for x in (f'h{i}', f'/h{i}') if x in d), None); h[2] = r.get_destination_page_number(d[k]) + 1
page(); r = PdfReader(f'{TMP}/k.pdf'); w = PdfWriter(clone_from=r); w.add_metadata({'/Title': 'CADRUN Eğitim Kitabı', '/Author': 'CADRUN'}); w.compress_identical_objects(); w.write(OUT)
print(f'{len(r.pages)} pages, {figures} pictures, {n} videos, {os.path.getsize(OUT) / 1e6:.1f} MB; unused videos:', [k for k in TITLES if f'/{k}.mp4' not in body])
open(f'{TMP}/used', 'w').write(' '.join(sorted(used))); print(TMP)
