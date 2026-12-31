const { film } = require('./lib');
film('v06', async (h) => { const { t, esc, S, say, p } = h;
  await h.load('plaka.cadrun'); await t('ZE', 'ZOOMOUT', 'ZOOMOUT'); await S(300); await h.cal(); await h.rec();
  await say('Bir cıvata başı: altıgen ve daire'); await t('POL', '6', '190,40', 'I', '8'); console.log(await h.log(4)); await esc(); await t('C', '190,40', '7'); await S(400);
  await say('B: iki nesneyi "civata" adlı blok yap'); await t('B', 'civata', '190,40'); console.log(await h.log(3)); await t('W', '180,30', '200,50', ''); console.log(await h.log(3)); await esc(); await S(400);
  await say('I: bloğu dört deliğe yerleştir'); for (const q of ['15,15', '105,15', '15,65', '105,65']) { await h.cmd('I', 'civata', q); await h.cmd('', '', ''); console.log((await h.log(3)).slice(-200)); await esc(); } await S(500); await h.shot('06-blok');
  await say('PLOT: kâğıt, ölçek ve antet; sonra PDF kaydet'); await t('PLOT'); await S(1300); await h.box('06-baski'); await S(1300); await esc();
});
