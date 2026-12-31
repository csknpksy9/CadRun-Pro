const { film } = require('./lib');
film('v34a', async (h) => { const { t, S, esc, p } = h;
  await h.load('govde.cadrun'); await h.iso(3); await h.turn(0, -330); await S(600); await h.pick(60, 72, 0); await S(600); await h.btn('Bu yüze çiz'); await S(900); await t('ZE'); await h.shot('34-t0'); await t('C', '60,-40', '22'); await h.shot('34-t1'); await t('EXTRUDECUT', '4'); await h.idle(); await S(900); await h.shot('34-t2'); console.log(await h.log(4)); await h.iso(3); await h.save('govde2.cadrun');
});
