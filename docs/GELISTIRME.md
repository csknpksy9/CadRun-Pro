# Geliştirme

## Kaynak koddan çalıştırma

Gerekenler: Python 3.13, Node.js (22 serisinde 22.22.2 ve sonrası ya da 24.15.0 ve sonrası; daha eskisinde `yarn install` durur), Yarn 1.

```bash
python3 -m venv .venv
.venv/bin/pip install -r backend/requirements.txt      # Windows: .venv\Scripts\pip
cd frontend && yarn install && yarn build && cd ..
cd backend && ../.venv/bin/uvicorn server:app --port 8001
```

SolidWorks, CATIA ve NX dosyalarını açmak için ek olarak Rust 1.89 veya sonrasıyla `sh backend/cadmpeg.sh` çalıştırın (15-30 dakika sürer). Windows kurulumunda bu parça hazırdır.

Linux'ta analiz ağı için ek olarak `libglu1-mesa libxft2 libxcursor1 libxinerama1` paketleri gerekir.

Ardından http://localhost:8001 adresini açın.

Arayüzü geliştirirken sunucuyu açık bırakıp `frontend` klasöründe `yarn start` çalıştırın (http://localhost:3000). Arayüz Vite ile derlenir, testleri Vitest ile çalışır; ikisinin ayarı `frontend/vite.config.mjs` içindedir.

## Masaüstü programını derleme

Aynı arayüz ve 3B motoru tek bir pencerede, internetsiz çalışır (`desktop/main.py`). Windows kurulum dosyasını GitHub Actions'taki `windows` işi üretir ve kurup dener. Windows 10/11 ve WebView2 gerekir; WebView2, Windows 11 ile birlikte gelir.

Mac paketini `macos` işi Apple Silicon üzerinde üretir, disk görüntüsünden kurar ve macOS 15 ile 26'da dener. macOS'a özgü kod `desktop/mac.py` ve `frontend/src/cad/mac.js` içindedir. macOS penceresinde uzaktan denetim kapısı olmadığından deneme, yalnız `CADRUN_DEBUG_PORT` verildiğinde açılan `desktop/mac_trial.py` üzerinden yürür.

Linux paketlerini (`.deb` ve AppImage) `linux` işi Ubuntu 22.04 üzerinde üretir; Ubuntu 24.04 ve 26.04'te kurup dener, Debian 12 ve Fedora'da açar. Pencere Qt WebEngine ile çizilir. Linux'a özgü kod `desktop/linux.py`, paketleme `desktop/linux-package.sh` içindedir. Pencere bir ekran kartı sürücüsü yüzünden boş kalırsa program bunu görür, kartı pencere için kullanmadan yeniden açılır ve bunu `~/.local/share/CADRUN/graphics.txt` dosyasında o sürüm için hatırlar.

Telefon ve tablet paketini `mobile` işi üretir: motor WebAssembly'ye derlenir, Android paketi sanal telefonda, iOS projesi sanal iPhone'da denenir. Kendiniz derlemek için: [mobile/README.md](../mobile/README.md). `backend` içine yazılan kod orada da çalışmalıdır: iş parçacığı, alt süreç ve `mobile/engine/engine.lock.json` dışında paket kullanılamaz.

Programın ve WebView2'nin hangi adreslere bağlandığını `ag-denetimi` işi (elle başlatılır) son yayımlanan paketlerle ölçer: Windows'ta `desktop/net_audit.py`, Linux ve Mac'te `desktop/net_audit_unix.sh`.

Sürüm numaralarının anlamı ve her sürümün getirdikleri: [SURUMLER.md](../SURUMLER.md).

Kendiniz derlemek için, `frontend` klasöründe `yarn build` çalıştırdıktan sonra:

```bash
pip install -r desktop/requirements.txt
pyinstaller desktop/cadrun.spec      # sonuç: dist/CADRUN, Mac'te dist/CADRUN.app
bash desktop/linux-package.sh         # yalnız Linux: dist/ içinde .deb ve AppImage
```

Sürümler elle yayımlanmaz. Ana daldaki bir değişikliğin `windows`, `macos` ve `linux` çalışmaları (varsa `mobile` da) geçince `yayim` işi hepsini aynı anda tek sürüm olarak çıkarır; kuralları `.github/yayim.py` içindedir. Biri geçmezse hiçbiri çıkmaz. Bir değişiklik Mac sırasında beklerken yenisi gelirse onun yerine yenisi çıkar ve ikisini de içerir. Yalnız belge ya da deneme değişmişse yeni sürüm çıkmaz.

Acil bir düzeltmede `yayim` elle, `windows` çalışmasının numarası ve "hemen" seçeneğiyle başlatılır: hazır paketler hemen çıkar, ötekiler geçince eklenir. Ciddi hatası bilinen ama paketleri hazırlanan bir değişiklik `.github/yayim-tutulan.txt` dosyasına yazılır ve yayımlanmaz.

## Eğitim kitabı ve videoları

Kitabın metni `docs/kitap/metin` içindedir, resimleri ve videoları ise ana dalı büyütmemek için `videolar` dalındadır. Metin değişince kitap yeniden üretilir (Python'da `markdown`, `pypdf`, `pillow`; ayrıca Playwright ve ffmpeg gerekir):

```bash
git clone --depth 1 -b videolar https://github.com/csknpksy9/CadRun-Pro /tmp/videolar
python docs/kitap/uret.py /tmp/videolar/resimler /tmp/videolar frontend/public/manual/cadrun-tr.pdf
```

Kısa kılavuzlar (İngilizce, Almanca, İspanyolca) bir belgeden PDF olarak dışa aktarılır. Resimleri `docs/kitap/kisa.py` yeniler; yalnız onlarda geçen resimleri `docs/kitap/film/kisa.js` çeker.

`docs/kitap/film` videoları çeken betiklerdir: programı 8001 numaralı bağlantı noktasında kendisi kullanır, resimleri ve kareleri kaydeder, `film.py` alt yazılı videoya çevirir. 3B noktaya tıklayan betikler için `Viewport3D.jsx` içinde kamera kurulduktan sonra `window.__cam = [camera, renderer]` yazan geçici bir derleme gerekir. Örnek parçaların hepsi kitap için çizilmiştir; başkasının dosyası kullanılmaz.

## İsteğe bağlı bulut kaydı

Program bu ayarlar olmadan da çalışır; çizimler tarayıcıda saklanır ve `.cadrun` olarak indirilir. Google ile giriş ve bulut projeleri için `backend/.env` dosyasına şunlar yazılır:

```
MONGO_URL=...
DB_NAME=cadrun
CLERK_PUBLISHABLE_KEY=...
CLERK_SECRET_KEY=...
```

`DB_NAME` yazılmazsa projeler `cadrun` adlı veritabanında tutulur; projeleri eski `opencad` adında duran bir sunucu onları orada kullanmayı sürdürür.

Arayüz sunucudan ayrı bir adreste duruyorsa o adres `CORS_ORIGINS` ile bildirilir; bildirilmeyen sitelerin istekleri reddedilir.

## Testler

```bash
cd frontend && yarn lint && CI=true yarn test
cd backend && ../.venv/bin/python -m pytest     # sunucu 8001 portunda açıkken
```

Kalıp dosyaları (`frontend/src/cad/die*.js`, `mould*.js`) Prettier ile biçimlenir: her satırda tek ifade, en çok 120 karakter. Değiştirdikten sonra `frontend` içinde `npx prettier@3 --write src/cad/die*.js src/cad/mould*.js`.

## Arayüz metinleri ve diller

Kaynak kodda metinler Türkçe yazılır; komutlar ve dosyalar da Türkçe metinleri kullanır. İngilizce ve Almanca, metin ekrana çıkarken `frontend/src/i18n` içindeki `en.json` ve `de.json` sözlüklerinden konur. Yeni bir metin ekledikten sonra:

```bash
cd frontend && node scripts/texts.mjs            # çevirisi eksik ve artık kullanılmayan metinleri listeler
cd frontend && node scripts/texts.mjs --prune    # kullanılmayanları siler
```

Eksik metinleri iki sözlüğe de ekleyin; `{0}` gibi boşluklar çeviride de bulunmalıdır. Eksik kalırsa `src/i18n/i18n.test.js` hata verir. Kullanıcının yazdığı adların çevrilmemesi için öğeye `translate="no"` verin.

## Klasörler

- `frontend/src/cad`: çizim çekirdeği, komutlar, dosya okuma ve yazma
- `backend`: OpenCASCADE ile katı model, STEP/IGES/DXF okuma, 3B modelden 2B görünüş ve kesit çıkarma, analiz (`simulate.py`, `fem.py`, `meshing.py`, `nonlinear.py`, `thin.py`, `shells.py`, `impact.py`)
- `backend/cam`: takım yolları (freze, torna) ve kumandaların G-kodu çıktısı
- `dwg`: DWG dosyalarını DXF'e ve geri çeviren Rust kodu, derlenmişi `frontend/public/dwg` içinde
- `mobile`: Android ve iOS projeleri, motorun cihaz için derlenmesi; sayfadaki karşılığı `frontend/src/device` ve `frontend/src/cad/touch.js`
- `desktop`: masaüstü penceresi, kurulum dosyası ve paket denemesi
