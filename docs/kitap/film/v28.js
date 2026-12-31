const { film } = require('./lib'), { die } = require('./die');
film('v28', async (h) => { const { t, S, say } = h;
  await h.load('ubraket.cadrun'); await h.iso(3); await h.id('ribbon-tab-kalip'); await h.shot('28-ubraket'); await h.rec();
  await die(h, null, 'DIEBEND', 'k3', 'Bükme Kalıbı: bükümler modelden okunur', { film: 1 }); await S(700);
  await h.load('ubraket.cadrun'); await die(h, null, 'DIEPROG', 'k4', 'Bükmeli Adımlı Kalıp: aynı parça bantta biter', { film: 1 }); await S(700);
  await h.load('kap.cadrun'); await h.iso(3); await h.shot('28-kap'); await die(h, null, 'DIEDRAW', 'k5', 'Çekme Kalıbı: silindirik kap', { film: 1 }); await say('Ortadan kesit: SECTION3D'); await t('SECTION3D', 'Y'); await S(1300); await h.shot('28-kesit'); await S(700);
});
