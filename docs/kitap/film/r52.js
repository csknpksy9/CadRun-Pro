const { film } = require('./lib');
film('q2', async (h) => { const { t, S, p } = h; const H = process.argv[2];
  await h.load('govde-statik.cadrun'); await h.id('area-3d').catch(() => {}); await h.id('tree-item-3'); await S(600); const I = p.locator('input'); const L = await I.evaluateAll((a) => a.map((e, i) => i + ':' + e.dataset.testid + '=' + e.value)); console.log(L.join(' | ').slice(0, 900));
  const k = await I.evaluateAll((a) => a.findIndex((e) => e.value === '20')); await I.nth(k).fill(H); await p.keyboard.press('Enter'); await S(500); await h.idle(); console.log(await h.log(3)); await h.iso(3); await h.shot('52-' + H);
  await h.id('area-cae'); await h.id('ribbon-tab-sim'); await h.cmd('SIMNEW'); await S(700); await h.on('[role=dialog] >> text=frekans'); await S(700); await h.cmd('SIMFIXED'); await h.turn(0, -330); await S(600); await h.pick(60, 72, 0); await h.cmd(''); await h.iso(3); await h.cmd('SIMRUN'); await h.saw(/Hz|tamamlanamadı/, 80000); console.log('FREQ', H, await h.log(5));
});
