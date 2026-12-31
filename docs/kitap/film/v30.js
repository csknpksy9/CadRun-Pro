const { film } = require('./lib'), { die } = require('./die');
film('v30', async (h) => { const { t, S, say } = h;
  await h.load('dokum.cadrun'); await h.iso(3); await h.id('ribbon-tab-kalip'); await h.shot('30-dokum'); await h.rec();
  await die(h, null, 'DIECAST', 'k9', 'Basınçlı Döküm: alüminyum kapak', { film: 1 }); await t('SECTION3D', 'Y'); await S(1300); await h.shot('30-kesit'); await t('SECTION3D'); 
  await h.load('dokum.cadrun'); await die(h, null, 'DIEGRAVITY', 'ka', 'Aynı parça için kokil döküm kalıbı', { film: 1 });
  await h.load('dokum.cadrun'); await die(h, null, 'DIELOWPRESSURE', 'kf', 'Alçak basınçlı döküm kalıbı', { film: 1 });
  await h.load('kolt.cadrun'); await h.iso(3); await h.shot('30-kol'); await die(h, null, 'DIEFORGE', 'kb', 'Dövme Kalıbı: eğimli kol', { film: 1 });
  await die(h, null, 'DIETRIM', 'kg', 'Çapak Kesme: ölçüler dövme kalıbından alınır', { film: 1 });
});
