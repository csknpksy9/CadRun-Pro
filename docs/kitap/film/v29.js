const { film } = require('./lib'), { die } = require('./die');
film('v29', async (h) => { const { t, S, say, p } = h;
  await h.load('kutukapak.cadrun'); await h.iso(3); await h.id('ribbon-tab-kalip'); await h.shot('29-parca'); await h.rec();
  await say('Önce parçayı denetle. DRAFTANALYSIS: kalıptan çıkma eğimi'); await t('DRAFTANALYSIS'); await h.cmd('Z'); await S(1500); await h.idle(); console.log(await h.log(3)); await h.shot('29-egim'); await h.esc(); await h.id('analysis-close').catch(() => console.log('no close'));
  await die(h, null, 'MOULD', 'k6', 'Enjeksiyon Kalıbı: plastik, göz sayısı, yolluk ve iticiler', { film: 1, set: async () => { await S(900); await p.mouse.move(800, 600); await p.mouse.wheel(0, 420); await S(1300); await h.shot('29-sonuc'); await p.mouse.wheel(0, -900); await S(400); } });
  await say('SECTION3D ile kalıbın içi'); await t('SECTION3D', 'Y'); await S(1500); await h.shot('29-kesit'); await S(1200); await t('SECTION3D');
  await say('EXPLODEVIEW: plakalar, lokmalar, iticiler'); await t('EXPLODEVIEW', '1'); await S(1500); await h.iso(1); await h.shot('29-patlat'); await h.turn(160, 30); await S(900);
});
