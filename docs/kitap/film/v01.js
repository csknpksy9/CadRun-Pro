const { film } = require('./lib');
film('v01', async (h) => { const { t, esc, S, say, p } = h;
  await h.shot('01-baslangic'); await h.rec();
  await say('Program açılınca ne yapacağınızı sorar'); await S(1800);
  await say('Dili buradan seçersiniz: Türkçe, İngilizce, Almanca'); await h.go(720, 250); await S(1500);
  await say('Düz çizim için 2B Çizim'); await h.id('start-flat'); await S(900);
  await say('Her iş, sorusunu alttaki komut satırında sorar'); await t('L', '0,0', '100,0', '100,60', ''); await h.fit(); await S(900);
  await say('Boş satırda Enter son komutu yeniler, Esc vazgeçer'); await t(''); await S(700); await esc(); await S(500);
  await say('Fare tekerleği yakınlaştırır, orta tuş kaydırır'); await h.zoom(3, 600, 400); await h.zoom(-3, 600, 400); await h.drag(600, 400, 700, 450, { button: 'middle' }); await t('ZE');
  await say('Çalışma alanı değişince menüler de değişir'); for (const a of ['3d', 'resim', 'cae', 'cam', '2d']) { await h.id('area-' + a).catch(() => console.log('no area', a)); await S(1300); }
  console.log(await p.evaluate(() => [...document.querySelectorAll('[data-testid^=area],[data-testid*=tabs],[data-testid^=ribbon-tab]')].map((e) => e.dataset.testid).join()));
  await say('Az kullanılan sekmeler Sekmeler düğmesinden açılır'); await h.btn('Sekmeler'); await S(1200); await h.shot('01-sekmeler'); await S(700); await esc();
  await say('F1 bütün komutları listeler'); await p.keyboard.press('F1'); await S(1500); await h.shot('01-yardim'); await esc();
  await say('Yaptığınızı Ctrl+S ile .cadrun dosyası olarak saklayın'); await S(1800);
});
