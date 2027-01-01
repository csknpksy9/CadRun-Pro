const { film } = require('./lib'), { die } = require('./die');
film('v43', async (h) => { const { t, S, say, p } = h;
  await h.load('dokum.cadrun'); await h.iso(3); await h.id('ribbon-tab-kalip'); await h.rec();
  await die(h, null, 'DIETILT', 'kh', 'Devirmeli Döküm: metal yatan kalıbın potasına dökülür', { film: 1, set: async () => { const x = await p.locator('[data-testid=machine-modal]').innerText(); require('fs').writeFileSync('/tmp/kh.txt', x); await p.mouse.move(800, 600); await p.mouse.wheel(0, 500); await S(1300); await h.shot('43-asagi'); await p.mouse.wheel(0, -900); await S(500); } });
  await say('Kalıp dikildikçe metal geniş ağızdan sakin akar'); await h.turn(160, 30); await S(900); await h.shot('43-montaj');
  await say('SECTION3D: pota, geniş ağız ve boşluk'); await t('SECTION3D', 'Y'); await S(700); await h.id('section-YZ'); await S(500); await h.id('section-flip'); await S(600); await h.drag(1100, 680, 1030, 665); await S(700); await t('ZE'); await S(1600); await h.shot('43-kesit'); await S(900);
});
