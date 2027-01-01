const { film } = require('./lib');
film('v21', async (h) => { const { t, esc, S, say, p } = h;
  await h.id('start-part'); await S(700); await h.id('area-cae'); await h.rec();
  await say('Projelerim: hazır makine ve tahrik projeleri'); await t('MACHPROJECTS'); await S(1300); await h.box('21-projeler'); await S(700); await esc();
  await say('Mengene: değerleri yaz, Modeli oluştur'); await t('MACHVISE'); await S(1200); await h.box('21-mengene', '[data-testid=machine-modal]'); await h.id('mach-build'); await S(4000); await h.idle(); await S(1000); await h.iso(3); await h.shot('21-model'); await h.turn(160, 40); await S(600);
  await say('Teknik Resim: bütün parçaların paftaları hazır gelir'); await t('MACHDRAWING'); await h.wait(async () => /pafta hazır/.test(await p.locator('[data-testid=command-line]').innerText()), 240000); await h.idle(); await S(2500); console.log(await h.log(4)); await t('ZE'); await S(900); await h.shot('21-pafta');
});
