const { film } = require('./lib');
film('v23', async (h) => { const { t, esc, S, say, p } = h;
  await h.load('govde-statik.cadrun'); await h.id('area-cae'); await h.id('ribbon-tab-sim'); await h.iso(3); await h.rec();
  await say('Yeni analiz: Doğal frekans'); await t('SIMNEW'); await S(700); await h.on('[role=dialog] >> text=frekans'); await S(800); console.log((await h.text()).match(/ANALİZ[\s\S]{0,900}/)?.[0]); await h.shot('23-t1');
  await say('Aynı mesnet: alt yüz sabit'); await t('SIMFIXED'); await h.turn(0, -330); await S(600); await h.pick(60, 72, 0); await h.cmd(''); await h.iso(3);
  await say('Çöz'); await t('SIMRUN'); await h.saw(/Hz|tamamlanamadı/, 120000); console.log(await h.log(5)); await S(1000); await h.shot('23-frekans');
  await say('Isı analizi: sıcak yüz ve taşınım'); await t('SIMNEW'); await S(700); await h.on('[role=dialog] >> text=/^Isı/'); await S(800); await t('SIMTFIX'); console.log(await h.log(3)); await h.pick(40, 40, 35); await h.cmd(''); console.log(await h.log(3)); await t('120'); console.log(await h.log(3)); await t('SIMCONV'); await h.pick(20, 40, 15); await h.cmd(''); console.log(await h.log(4)); await t('25', '20'); console.log(await h.log(4)); await t('SIMRUN'); await h.saw(/°C.*°C|tamamlanamadı/, 60000); console.log(await h.log(5)); await h.shot('23-isi');
});
