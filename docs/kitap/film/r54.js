const { film } = require('./lib');
film('q1', async (h) => { const { t, S, p } = h; const T = async () => (await p.evaluate(() => document.querySelector('[data-testid=cam-op-props]').innerText.replace(/\n/g, ' '))).match(/Süre [^.]*?m\b/)?.[0];
  await h.load('govde-cam.cadrun'); await h.id('area-cam'); await h.iso(3); await S(1500); await h.id('cam-op-row-1'); await S(700); console.log('Ø16', await T());
  const sel = p.locator('[data-testid=cam-op-props] select'); const n = await sel.count(); for (let i = 0; i < n; i++) console.log(i, await sel.nth(i).getAttribute('data-testid'), (await sel.nth(i).locator('option').allInnerTexts()).join('/').slice(0, 200));
  const pick = async (re) => { for (let i = 0; i < await sel.count(); i++) { const o = (await sel.nth(i).locator('option').allInnerTexts()).find((x) => re.test(x)); if (o) { await sel.nth(i).selectOption({ label: o }); await S(3500); await h.idle(); return o; } } };
  console.log(await pick(/^Trokoidal/), await T()); console.log((await p.locator('[data-testid=cam-op-props]').innerText()).replace(/\n/g, ' ').slice(0, 200), (await p.locator('[data-testid=cam-op-props] input').evaluateAll((L) => L.map((e) => e.value || e.placeholder))).join(' | ')); await h.shot('54-troch');
  console.log(await pick(/^Kontura paralel/), await T()); console.log(await pick(/Parmak freze Ø12/), await T(), (await p.locator('[data-testid=cam-op-props] input').evaluateAll((L) => L.map((e) => e.value || e.placeholder))).join(' | '));
});
