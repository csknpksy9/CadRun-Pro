const { film } = require('./lib');
film('v32', async (h) => { const { t, esc, S, say, p } = h;
  await h.load('govde.cadrun'); await h.iso(3); await h.rec();
  await say('EXPORT: biçim seçerek kaydet'); await t('EXPORT'); await S(1000); await h.box('32-disa', '[data-testid=export-modal]'); await S(900); await esc();
  await say('EXPORTSTEP: başka 3B programlar için STEP'); const [d] = await Promise.all([p.waitForEvent('download'), h.cmd('EXPORTSTEP')]); await d.saveAs(__dirname + '/dosya/govde.step'); await S(600); console.log(await h.log(3));
  await say('Dosyayı aç: STEP katı gövde olarak gelir'); const [c] = await Promise.all([p.waitForEvent('filechooser'), h.cmd('OPEN')]); await c.setFiles(__dirname + '/dosya/govde.step'); await S(1500); await h.idle(); console.log(await h.log(4)); await h.iso(3); await h.shot('32-step');
  await say('MASSPROP: hacim aynı mı, birim doğru mu?'); await t('MASSPROP'); await S(900); await h.shot('32-hacim'); await S(600); await esc();
  await say('2B çizim DXF ve DWG olarak da verilir'); await h.load('plaka.cadrun'); await t('ZE'); const [e] = await Promise.all([p.waitForEvent('download'), h.cmd('EXPORTDXF')]).catch((x) => { console.log(x.message.slice(0, 80)); return []; }); console.log(await h.log(3)); await S(900); await h.shot('32-dxf');
});
