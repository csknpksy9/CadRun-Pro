// die.js name file CMD : opens the calculation of a die and builds it (for the stills of the die chapters)
const { film } = require('./lib');
exports.die = async (h, file, cmd, key, say1, o = {}) => { const { S, p } = h;
  if (file) { if (o.next) await h.cmd('CLOSEALLSTART').catch(() => {}); await h.load(file); await h.iso(3); }
  if (say1) await h.say(say1);
  await h.cmd(cmd); await h.wait(async () => (await p.$('[data-testid=machine-modal]')) || /err|okunamadı|yapılamaz|değil/.test(await h.log(1)), 60000); await S(900); console.log(cmd, (await h.log(2)));
  if (o.set) await o.set(h);
  await h.box(`${key}-hesap`, '[data-testid=machine-modal]'); await S(o.film ? 1200 : 0);
  await h.id('mach-build'); await S(1500); await h.idle(); await h.wait(async () => !await p.$('[data-testid=machine-modal]'), 100000); await S(1500); await h.idle(); await h.iso(3); await h.shot(`${key}-kalip`); console.log((await h.log(4)).slice(-300)); };
if (require.main === module) { const [, , key, file, cmd] = process.argv; film(key, async (h) => exports.die(h, file, cmd, key)); }
