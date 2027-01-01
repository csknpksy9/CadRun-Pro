const { film } = require('./lib');
film('v39', async (h) => { const { t, S, say, p } = h;
  await h.load('dokum.cadrun'); await h.iso(3); await h.id('area-cae'); await h.id('ribbon-tab-sim'); await h.rec();
  await say('Yeni Analiz: Metal döküm'); await t('SIMNEW'); await S(900); await h.on('[role=dialog] >> text=Metal döküm'); await S(900);
  await say('Yolluk Girişi: metalin parçaya girdiği yere tıkla, çapı 16 mm'); await t('SIMGATE'); await h.pick(-45, 0, 25); await S(300); await t('16'); await S(500); await h.shot('39-giris');
  await say('Seçenekler: döküm yöntemi kokil, alaşım listeden'); const s = p.locator('select').filter({ hasText: /Kokil/ }).first(); await s.scrollIntoViewIfNeeded(); const o = (await s.locator('option').allInnerTexts()).find((x) => /Kokil/.test(x)); await s.selectOption({ label: o }); await S(1200); await h.shot('39-secenek');
  await say('Çöz: önce kalıp dolar, sonra metal donar'); await t('SIMRUN'); await h.wait(async () => !!await p.$('[data-testid=result-field]'), 400000); console.log(await h.log(14)); await S(1200); await h.shot('39-sonuc');
  const keys = await p.locator('[data-testid=result-field] option').evaluateAll((L) => L.map((e) => e.value + '=' + e.text)); console.log(keys.join(' | ')); console.log((await h.text()).match(/Sonuç\n[\s\S]{0,1300}/)?.[0].replace(/\n+/g, ' / ')); const fr = await p.locator('[data-testid=result-frame] option').allInnerTexts(); console.log(fr.join(' | ').slice(0, 600));
  await say('Canlandır: metal ağırlığıyla düşer ve alttan dolar'); await h.id('result-anim'); await S(7000); await h.shot('39-dolum'); await h.id('result-anim').catch(() => {});
  for (const [re, cap, key] of [[/Katılaşma/, 'Katılaşma anı: en son donan yer çekinti boşluğu adayıdır', '39-katilasma'], [/cephe/i, 'Cephe sıcaklığı: soğuk kalan yerde birleşme izi olur', '39-cephe']]) { const k = keys.find((x) => re.test(x)); if (!k) { console.log('YOK', String(re)); continue; } await say(cap); await p.locator('[data-testid=result-field]').selectOption(k.split('=')[0]); await S(1800); await h.shot(key); await S(800); }
  await say('SECTION3D: içeride kalan sıcak noktayı kesitte gör'); await t('SECTION3D', 'Y'); await S(1600); await h.shot('39-kesit'); await S(900);
});
