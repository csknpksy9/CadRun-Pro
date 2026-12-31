const { film } = require('./lib'), { die } = require('./die');
film('v31', async (h) => { const { S } = h; let first = true;
  for (const [f, c, k, s] of [['sise', 'MOULDBLOW', 'k7', 'Şişirme Kalıbı: şişe'], ['tepsi', 'MOULDVACUUM', 'k8', 'Vakum Kalıbı: tepsi'], ['profil', 'DIEEXTRUDE', 'kc', 'Ekstrüzyon Kalıbı: açık profil'], ['kutuprofil', 'DIEPORTHOLE', 'kd', 'Köprülü Kalıp: kutu profil'], ['toz', 'DIEPOWDER', 'ke', 'Toz Presleme: flanşlı burç']]) { await h.load(f + '.cadrun'); await h.iso(3); if (first) { await h.id('ribbon-tab-kalip'); await h.rec(); first = false; } await h.shot(`31-${f}`); await die(h, null, c, k, s, { film: 1 }); await S(400); }
});
