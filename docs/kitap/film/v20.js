const { film } = require('./lib');
film('v20', async (h) => { const { t, esc, S, say, p } = h;
  await h.id('start-part'); await S(700); await h.id('area-cae'); await S(700); await h.shot('20-alan'); await h.rec();
  await say('Makine Elemanları > Mil: kademe, yatak ve yükleri yaz'); await t('MACHSHAFT'); await S(1200); await h.box('20-mil', '[data-testid=machine-modal]'); await p.mouse.move(700, 600); await p.mouse.wheel(0, 500); await S(900); await h.shot('20-diyagram');
  await say('Uygunsa Modeli oluştur'); await h.id('mach-build'); await S(2500); await h.idle(); await h.iso(1); await h.shot('20-milmodel'); await S(700);
  await say('Dişli çifti: MACHGEAR'); await t('MACHGEAR'); await S(1000); await h.box('20-disli', '[data-testid=machine-modal]'); await h.id('mach-build'); await S(3000); await h.idle(); await h.iso(1); await h.shot('20-disliler');
});
