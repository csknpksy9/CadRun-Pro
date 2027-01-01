const { film } = require('./lib'), K = process.argv[2];
film('s1' + K, async (h) => { const { t, S, p } = h, txt = () => p.evaluate(() => (document.body.innerText.match(/ANALİZ\n[\s\S]{0,1500}/) || [''])[0].replace(/\n+/g, ' / '));
  await h.load('govde.cadrun'); await h.id('area-cae'); await h.id('ribbon-tab-sim'); await h.iso(3);
  await h.cmd('SIMNEW'); await S(900); await h.on('[role=dialog] >> text=Statik dayanım'); await S(700); await p.locator('[data-testid^="sim-mat-"]').first().selectOption({ label: 'S355 çelik' }); await S(500);
  await h.cmd('SIMFIXED'); if (K !== 'civata') { await h.turn(0, -330); await S(500); await h.pick(60, 72, 0); } else { await h.turn(0, -330); await S(500); for (const q of [[18.1, 18.1, 1.8], [108.1, 18.1, 1.8], [18.1, 68.1, 1.8], [108.1, 68.1, 1.8]]) await h.pick(...q); await h.shot('50-sec'); console.log(await h.log(3)); } await h.cmd(''); console.log(await h.log(3)); await h.iso(3);
  await h.cmd('SIMFORCE'); await h.pick(40, 40, 35); await h.cmd('', '5000', 'X'); await S(500); await h.shot('50-' + K + 'kosul');
  const run = async (n) => { await h.cmd('SIMRUN'); await S(1500); for (let i = 0; i < 110; i++) { if (/eleman,.*MPa|tamamlanamadı/.test(await h.log(5))) break; await S(500); } console.log(n, await h.log(4)); };
  if (!['alt','civata'].includes(K)) await p.locator('[data-testid=sim-level]').selectOption(K.startsWith('s') ? 'size' : K); if (K.startsWith('s')) { await p.fill('[data-testid=sim-size]', K.slice(1)); await p.keyboard.press('Enter'); await S(300); } await run(K); await S(700); await h.shot('50-' + K); console.log(K, (await txt()).match(/Ağ hatası.*?Hesap süresi \/ [^/]*/)?.[0], (await txt()).match(/Ankastre 1 tepkisi[^a-zA-ZğĞ]*/)?.[0]);
});
