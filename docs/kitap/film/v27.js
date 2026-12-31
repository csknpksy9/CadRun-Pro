const { film } = require('./lib'), { die } = require('./die');
film('v27', async (h) => { const { t, esc, S, say, p } = h;
  await h.load('levha.cadrun'); await h.iso(3); await h.id('ribbon-tab-kalip'); await h.shot('27-parca'); await h.rec(); await S(600);
  await die(h, null, 'DIECUT', 'k1', 'Kesme Kalıbı: parça modelden okunur, banda yerleştirilir', { film: 1, set: async () => { await S(1200); await p.mouse.move(800, 600); await p.mouse.wheel(0, 420); await S(1200); await h.shot('27-sonuc'); await p.mouse.wheel(0, -900); await S(400); await h.on('[data-testid=machine-modal] >> text=Hesap adımları'); await S(900); await h.shot('27-adimlar'); await h.on('[data-testid=machine-modal] >> text=Sonuç'); await S(300); } });
  await say('EXPLODEVIEW: kalıbın parçalarını ayırarak gör'); await t('EXPLODEVIEW', '1'); await S(1500); await h.iso(1); await h.shot('27-patlat'); await h.turn(160, 30); await S(700); await t('EXPLODEVIEW'); await S(700);
  await say('MACHDRAWING: bütün parçaların teknik resimleri'); await t('MACHDRAWING'); await S(3000); await h.saw(/pafta hazır/, 140000); console.log(await h.log(2)); await S(1200); await t('ZE'); await S(900); await h.shot('27-pafta'); await S(700);
});
