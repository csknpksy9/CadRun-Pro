// The report of an analysis as one HTML file that opens anywhere and prints well.
import { modelName } from "./spaces";
import { evalFormula, namesOf, refName } from "./solid";
import { PROPS, RUBBER, material, stateOf } from "./materials";
import { LEVELS, OPTS, bare, boltsFit, flows, PAIR, TYPES, defOf, heldBy, loadFits, pours } from "./studies";
import { MELT, meltOf } from "./melts";
import { FLUID, fluidOf, pressure } from "./fluids";
import { ALLOY, castOf } from "./alloys";
import { FIELDS, LOW_IS_BAD, at, frameName, ramp, scaleOf, show, shown } from "./results";
import { locale } from "@/i18n";

const esc = (t) => String(t ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const table = (head, rows) => `<table><thead><tr>${head.map((h) => `<th>${esc(h)}</th>`).join("")}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join("")}</tr>`).join("")}</tbody></table>`;

// What an item says of itself: "1000 N, yüze dik"
export function itemText(doc, list, it) {
  const D = defOf(list, it), out = [];
  for (const d of D.params) {
    const v = it[d.k] ?? d.d;
    if (d.when && !d.when(it)) continue;
    if (d.t === "refs") out.push(it.refs?.length ? `${it.refs.length} ${it.refs.every((r) => r.f) ? "yüz" : it.refs.every((r) => r.e) ? "kenar" : "yer"}` : d.none || "yer seçilmemiş");
    else if (d.t === "dir") out.push(v ? `${d.l.toLowerCase()}: ${refName(v, doc)}` : d.none || "");
    else if (d.t === "sel") out.push(d.o.find(([k]) => k === v)?.[1] || v);
    else if (d.t === "bool") { if (v) out.push(d.l.toLowerCase()); } else if (v !== "" && v != null && !(d.t === "num" && v === 0 && it.kind !== "gate")) out.push(`${d.l}: ${typeof v === "number" ? show(v, 6) : v}`);
  }
  return out.filter(Boolean).join(", ");
}
// The headline numbers of a result: [label, value, unit]
export function headline(r) {
  const s = r.summary, L = [];
  if (r.type === "harmonic") L.push(["En çok titrediği frekans", show(s.at), "Hz"]);
  if (s.vm != null) L.push(["En yüksek gerilme (von Mises)", show(s.vm), "MPa"], ["En büyük yer değiştirme", show(s.disp), "mm"]);
  if (s.reached === false) L.push(["Taşınabilen yük payı", `%${show(s.share * 100, 3)}`, ""]);
  if (s.peeq != null) L.push(["En büyük kalıcı uzama", `%${show(s.peeq * 100, 3)}`, ""], ["Akan hacim", `%${show(s.yielded * 100, 3)}`, ""]);
  if (s.left != null) L.push(["Yük kalkınca kalan yer değiştirme", show(s.left), "mm"]);
  if (s.rubbed != null && s.rubbed > 0) L.push(["Sürtünmeyle taşınan kuvvet", show(s.rubbed), "N"]);
  if (r.type === "fill") L.push(["Dolum süresi", show(s.time, 3), "s"], ["Dolan hacim", `%${show(s.share * 100, 4)}`, ""], [s.lost != null ? "Yolluk başında gereken basınç" : "Girişte gereken basınç", show(s.pmax, 3), "MPa"], ...(s.lost != null ? [["Yollukta kaybolan basınç", show(s.lost, 3), "MPa"], ["Yolluktaki plastik", show(s.runner / 1000, 3), "cm³"]] : []), ["Dolum sonunda kalıbı açan kuvvet", show(s.clamp / 1000, 3), "kN"], ["Debi", show(s.rate, 3), "cm³/s"], ["Parçanın kütlesi", show(s.mass * 1000, 3), "g"], ["Et kalınlığı (en çok görülen)", show(s.walls[1], 3), "mm"], ...(s.cool != null ? [["Çıkarılabilir olduğu an", show(s.cool, 3), "s"]] : []), ...(s.hold != null ? [["Ütüleme basıncı", show(s.hold, 3), "MPa"], ["Ütüleme süresi", show(s.held, 3), "s"], ["Girişin donduğu an", show(s.shut, 3), "s"], ["Ütülemede eklenen plastik", show(s.added, 2), "g"]] : []), ...(s.shrink ? [["Ortalama çekme", `%${show(s.smaller, 2)}`, ""], ["Çekme, en az / en çok", `%${show(s.shrink[0], 2)} / %${show(s.shrink[2], 2)}`, ""], ["En büyük çarpılma", show(s.warp, 2), "mm"]] : []), ["Cephenin en düşük sıcaklığı", show(s.cold, 3), "°C"], ["Birleşme izi", String(s.welds.length), ""], ...(s.done ? [["Hava sıkışabilecek yer", String(s.traps.length), ""]] : []));
  if (r.type === "cast") L.push(["Dolum süresi", show(s.time, 3), "s"], ["Dolan hacim", `%${show(s.share * 100, 3)}`, ""], ["Girişte metalin hızı", show(s.gate, 3), "m/s"], ["Debi", show(s.rate, 3), "cm³/s"], ["Son katılaşma", show(s.last, 3), "s"], ["Dökülen metal", show(s.mass, 3), "kg"], ["Metali döküm sıcaklığına ısıtan enerji", show(s.heat, 3), "MJ"], ["Et kalınlığı (en çok görülen)", show(s.wall, 3), "mm"], ["Beslenemeyen sıcak nokta", String(s.hot.filter((q) => !q.fed).length), ""], ["Çekinti boşluğu, en çok", show(s.void / 1000, 2), "cm³"], ["Dolumda kapanan hava", String(s.air.length), ""]);
  if (r.type === "flow") { const [v, u] = pressure(s.loss); L.push(["Basınç kaybı", show(v, 3), u], ["Debi", show(s.through, 3), "L/dk"], ["En yüksek hız", show(s.vmax, 3), "m/s"], ["Akış biçimi", s.turb ? "Çalkantılı" : "Düzgün", ""], ["Reynolds sayısı", show(s.Re, 3), ""], ["Kayıp katsayısı ζ", show(s.zeta, 3), ""], ...(s.kv ? [["Kv değeri", show(s.kv, 3), "m³/h"]] : []), ["Kayba giden güç", show(s.power, 3), "W"], ["İçerideki hacim", show(s.volume / 1000, 3), "cm³"]); }
  if (r.type === "drop") L.push(["Çarpma hızı", show(s.speed), "m/s"], ["En büyük çarpma kuvveti", show(s.force), "N"], ["Yerde kalma süresi", show(s.touch), "ms"], ["Geri sıçrama hızı", show(Math.max(0, s.back)), "m/s"]);
  if (s.fos != null) L.push([s.peeq != null ? "Kopmaya göre en düşük emniyet" : "En düşük emniyet katsayısı", shown("fos", s.fos), ""]);
  if (s.stretch != null) L.push(["Kauçuğun en büyük uzaması", `%${show(s.stretch, 3)}`, ""]);
  if (s.bolts) { const b = s.bolts.reduce((a, q) => (q.fos < a.fos ? q : a)); L.push(["En zorlanan cıvata", `${b.name}: ${show(b.n)}`, "N"], ["Cıvata emniyeti", shown("fos", b.fos), ""]); }
  if (s.life != null) L.push(["En kısa ömür", shown("life", s.life), s.life < 1e12 ? "çevrim" : ""], ["Yorulma emniyeti", shown("fsafe", s.fsafe), ""]);
  if (r.type === "modal") L.push(["İlk titreşim frekansı", show(s.hz[0]), "Hz"]);
  if (s.factors) L.push(["Burkulma katsayısı", show(s.factors[0]), ""]);
  if (r.type === "thermal") L.push(["En yüksek sıcaklık", show(s.tmax), "°C"], ["En düşük sıcaklık", show(s.tmin), "°C"]);
  return L;
}
export function reportHtml({ doc, bodies, study, r, shots, stale }) {
  const s = r.summary, used = [...new Set(bodies.map((b) => b.mat))], size = LEVELS.find(([k]) => k === (study.mesh.level || "medium"))[1];
  const srcs = used.map((m) => [m, stateOf(doc, m)]).filter((q) => q[1]).map(([m, t]) => `${m}: ${t}`);
  const legend = (q) => {
    const sc = scaleOf(r, q.key, q.view.frame, q.view), n = q.view.bands || 12, C = ramp(q.view.ramp, n, LOW_IS_BAD.has(q.key)), [label, unit] = FIELDS[q.key];
    return `<div class="legend"><b>${esc(label)}${unit ? ` (${esc(unit)})` : ""}</b>${C.map((c, i) => `<div><i style="background:rgb(${c.join()})"></i>${esc(shown(q.key, at((i + 1) / n, sc)))}</div>`).reverse().join("")}<div><i></i>${esc(shown(q.key, sc.lo))}</div></div>`;
  };
  const items = (list) => (study[list] || []).filter((q) => !q.skip && (list !== "loads" || loadFits(study.type, q.kind)));
  const opts = OPTS[study.type].filter((d) => !d.when || d.when(study.opts)).map((d) => { const v = study.opts[d.k] ?? d.d; if (d.of) return [d.l, show(+(v == null || v === "" ? d.of(study.opts)[d.k] : v), 6)]; if (d.k === "large" && s.stretch != null) return [d.l, "Evet (kauçuk)"]; return [d.l, d.t === "sel" ? d.o.find(([k]) => k === String(v))?.[1] ?? v : d.t === "bool" ? (v ? "Evet" : "Hayır") : d.t === "heat" ? doc.studies.find((q) => q.id === v)?.name || "Yok" : show(+v, 6)]; });
  const o = study.opts, bend = o.large && !o.shell && !o.beam && study.type === "static", yields = o.plastic && !o.shell && !o.beam && ["static", "drop"].includes(study.type);
  const meet = bodies.length > 1 && !o.shell && !o.beam && study.type !== "drop" && !bare(study.type), touch = study.type === "static" && meet && (study.contact === "contact" || items("pairs").some((q) => q.kind === "contact"));
  const turned = s.reactions?.some((q) => q.m);
  const bolts = boltsFit(study) ? items("bolts") : [];
  const plastic = () => { const metal = study.type === "cast", wet = flows(study.type), m = metal ? castOf(o) : wet ? fluidOf(o) : meltOf(o); return `<h2>${metal ? "Alaşım" : wet ? "Akışkan" : "Plastik"}</h2>${table(["Özellik", m.label], (metal ? ALLOY : wet ? FLUID : MELT).map(([k, l]) => [l, show(+evalFormula(m[k], namesOf(doc)), 5)]))}`; };
  const where = (L) => L.map((v) => show(v, 4)).join(" / ");
  const how = o.beam ? "Doğrusal, küçük yer değiştirmeli kiriş (Timoshenko)" : `${study.type === "drop" ? "Zamana göre adım adım" : bend || yields || s.stretch != null || bolts.length ? "Yükü adım adım artıran" : touch ? "Temaslı" : "Doğrusal"}, ${yields ? "kalıcı şekil değiştirmeli, " : ""}${bend || s.stretch != null ? "büyük" : "küçük"} yer değiştirmeli`;
  return `<!doctype html><html lang="tr"><head><meta charset="utf-8"><title>${esc(modelName(doc))}: ${esc(study.name)}</title><style>
body{font:14px/1.5 system-ui,"Segoe UI",sans-serif;color:#1b2230;max-width:960px;margin:32px auto;padding:0 20px}h1{font-size:24px;margin:0}h2{font-size:17px;margin:28px 0 8px;border-bottom:1px solid #d5dae2;padding-bottom:4px}
table{border-collapse:collapse;width:100%;font-size:13px;margin:6px 0}th,td{border-bottom:1px solid #e3e7ed;padding:5px 8px;text-align:left}th{color:#5a6474;font-weight:600}.key{display:flex;flex-wrap:wrap;gap:12px;margin:14px 0}.key div{border:1px solid #d5dae2;border-radius:6px;padding:8px 14px}.key span{display:block;font-size:12px;color:#5a6474}.key b{font-size:20px}
figure{margin:14px 0;display:flex;gap:14px;align-items:center;break-inside:avoid;flex-wrap:wrap}figure img{width:720px;max-width:100%;border-radius:4px}figcaption{width:100%;font-weight:600}.legend{font-size:12px}.legend i{display:inline-block;width:20px;height:14px;margin-right:6px;vertical-align:-2px}.legend b{display:block;max-width:180px;margin-bottom:4px}.note{background:#fff6e0;border-left:3px solid #e0a000;padding:6px 10px;margin:6px 0}@media print{body{margin:0}}
</style></head><body><h1>${esc(study.name)}</h1><p>${esc(modelName(doc))} · ${esc(TYPES[study.type].label)} · ${new Date().toLocaleString(locale())}</p>
${stale ? '<p class="note">Model veya analiz bu sonuçtan sonra değişti. Rapordaki sayılar eski duruma aittir.</p>' : ""}
<div class="key">${headline(r).map(([l, v, u]) => `<div><span>${esc(l)}</span><b>${esc(v)}</b> ${esc(u)}</div>`).join("")}</div>
${(r.notes || []).map((n) => `<p class="note">${esc(n)}</p>`).join("")}
<h2>Sonuç görüntüleri</h2>${shots.map((q) => `<figure><figcaption>${esc(FIELDS[q.key][0])}${q.frame ? `, ${esc(q.frame)}` : ""}</figcaption><img src="${q.src}" alt="">${r.type === "modal" || r.type === "buckling" ? "" : legend(q)}</figure>`).join("")}
${r.type === "modal" ? `<h2>Titreşim biçimleri</h2>${table(["Biçim", "Frekans (Hz)", "Kütle payı X", "Kütle payı Y", "Kütle payı Z"], r.frames.map((f, i) => [i + 1, show(f.value, 5), ...f.part.map((p) => `%${show(+(p * 100).toFixed(1))}`)]))}` : ""}
${r.type === "buckling" ? `<h2>Burkulma katsayıları</h2>${table(["Biçim", "Yük katsayısı"], r.frames.map((f, i) => [i + 1, show(f.value, 5)]))}<p>Katsayı, uygulanan yükün kaç katında burkulmanın başlayacağını söyler. Kusursuz geometri varsayıldığı için gerçek parça daha erken burkulur.</p>` : ""}
${s.welds?.length ? `<h2>Birleşme izleri</h2>${table(["İz", "Uzunluk (mm)", "Karşılaşma açısı (°)", "Sıcaklık (°C)"], s.welds.map((w, i) => [i + 1, show(w.length, 3), show(w.angle, 3), show(w.temp, 3)]))}<p>İki akışın karşılaştığı yerlerdir. Açı küçüldükçe ve sıcaklık düştükçe iz belirginleşir ve zayıflar; yük taşıyan veya görünen yüzeylere düşmesin.</p>` : ""}
${s.traps?.length ? `<h2>Hava sıkışabilecek yerler</h2>${table(["Yer", "X / Y / Z (mm)", "Dolma anı (s)"], s.traps.map((w, i) => [i + 1, where(w.at), show(w.time, 3)]))}<p>Çevresinden sonra dolan yerlerdir; hava tahliyesi buralara konur. Ayırma yüzeyindeyse açıklık çoğu zaman yeter.</p>` : ""}
${s.hot?.length ? `<h2>Sıcak noktalar</h2>${table(["Yer", "X / Y / Z (mm)", "Katılaşma anı (s)", "Besleme", "Çekinti, en çok (cm³)"], s.hot.map((w, i) => [i + 1, where(w.at), show(w.time, 3), w.fed ? "Girişten beslenir" : "Beslenemez", show(w.void / 1000, 2)]))}<p>Çevresinden sonra donan yerlerdir. Besleyici buralara konur ve parçadan sonra katılaşmalıdır; kalın yeri inceltmek veya soğutucu koymak da sıcak noktayı giderir.</p>` : ""}
${s.air?.length ? `<h2>Dolumda kapanan hava</h2>${table(["Yer", "X / Y / Z (mm)", "Hacim (cm³)", "An (s)"], s.air.map((w, i) => [i + 1, where(w.at), show(w.size / 1000, 2), show(w.time, 3)]))}<p>Metalin çevresini kapattığı boşluklardır; hava tahliyesi veya daha sakin dolum gerekir.</p>` : ""}
${s.ports ? `<h2>Ağızlar</h2>${table(["Ağız", "Yönü", "Debi (L/dk)", "Hız (m/s)", "Basınç (bar)", "Toplam basınç (bar)"], s.ports.map((w) => [w.name, w.q > 0 ? "Giriyor" : "Çıkıyor", show(Math.abs(w.q), 3), show(Math.abs(w.v), 3), show(w.p, 3), show(w.total, 3)]))}<p>Toplam basınç, hızın taşıdığı basıncı da içerir. Basınç kaybı, giriş ve çıkıştaki toplam basınçların farkıdır. Kv, 1 bar kayıpta saatte geçen suyun metreküpüdür.</p>` : ""}
${s.sprue ? `<h2>Düşey yolluk</h2>${table(["Üstten derinlik (mm)", "Hız (m/s)", "Çap (mm)"], s.sprue.map((w) => [show(w.h, 3), show(w.v, 3), show(w.d, 3)]))}<p>Aşağı indikçe hızlanan metal incelir; yolluk bu çaplarla daralmazsa içine hava emer. Hız v = √(2gh), kayıpsız.</p>` : ""}
${s.members ? `<h2>Kirişler</h2>${table(["Eleman", "Profil", "Boy (mm)", "Eksenel (N)", "Kesme (N)", "Eğilme (N·m)", "Burulma (N·m)", "Gerilme (MPa)", "Emniyet"], s.members.map((b) => [bodies.find((q) => q.b.id === b.id)?.b.name || b.name, b.sec, show(b.l), show(b.n), show(b.v), show(b.m), show(b.t), show(b.vm), b.fos == null ? "-" : shown("fos", b.fos)]))}<p>Her sütun, o elemandaki en büyük değerdir.</p>` : ""}
${s.bolts ? `<h2>Cıvatalar</h2>${table(["Cıvata", "Ölçü", "Ön yük (N)", "Yük altında (N)", "Kesme (N)", "Eğilme (N·m)", "Gerilme (MPa)", "Emniyet"], s.bolts.map((b) => [b.name, `M${b.d}${b.tap ? ", dişli deliğe" : ", somunlu"}`, show(b.pre), show(b.n), show(b.v), show(b.m / 1000), show(b.vm), shown("fos", b.fos)]))}<p>Emniyet akma sınırına göredir; diş kökündeki yorulma ve dişlerin sıyrılması ayrıca denetlenmelidir.</p>` : ""}
${!s.members && s.bodies?.length > 1 ? `<h2>Gövdeler</h2>${table(["Gövde", "Gerilme (MPa)", "Yer değiştirme (mm)", "Emniyet"], s.bodies.map((b) => [bodies.find((q) => q.b.id === b.id)?.b.name || b.id, show(b.vm), show(b.disp), b.fos == null ? "-" : shown("fos", b.fos)]))}` : ""}
${s.reactions?.length ? `<h2>Mesnet tepkileri (N${turned ? ", N·m" : ""})</h2>${table(["Mesnet", "X", "Y", "Z", "Bileşke", ...(turned ? ["Moment X", "Moment Y", "Moment Z"] : [])], s.reactions.map((q) => [q.name, ...q.f.map((v) => show(v)), show(Math.hypot(...q.f)), ...(turned ? (q.m || [0, 0, 0]).map((v) => show(v / 1000)) : [])]))}` : ""}
${bare(study.type) ? plastic() : `<h2>Malzemeler</h2>${table(["Özellik", ...used], [...PROPS, ...RUBBER.filter(([k]) => !PROPS.some((p) => p[0] === k))].filter(([k]) => used.some((m) => material(doc, m)?.[k])).map(([k, l, u]) => [`${l}${u ? ` (${u})` : ""}`, ...used.map((m) => show(material(doc, m)?.[k] || null))]))}<p>${bodies.map((q) => `${esc(q.b.name)}: ${esc(q.mat)}`).join("; ")}</p>`}
${srcs.length ? `<p>Değerler: ${srcs.map(esc).join("; ")}</p>` : ""}
${heldBy(study.type) && items("fixtures").length ? `<h2>Mesnetler</h2>${table(["Ad", "Tür", "Ayrıntı"], items("fixtures").map((q) => [q.name, defOf("fixtures", q).label, itemText(doc, "fixtures", q)]))}` : ""}
${items("loads").length ? `<h2>${flows(study.type) ? "Girişler ve çıkışlar" : pours(study.type) ? "Yolluk girişleri" : "Yükler"}</h2>${table(["Ad", "Tür", "Ayrıntı"], items("loads").map((q) => [q.name, defOf("loads", q).label, itemText(doc, "loads", q)]))}` : ""}
${bolts.length ? `<h2>Cıvata bağlantıları</h2>${table(["Ad", "Ayrıntı"], bolts.map((q) => [q.name, itemText(doc, "bolts", q)]))}` : ""}
${meet ? `<h2>Parçalar arası</h2>${table(["Ad", "Ayrıntı"], [["Değen yüzler", `${PAIR.params[1].o.find(([k]) => k === study.contact)?.[1]}${touch && study.contact === "contact" ? `, sürtünme katsayısı ${show(evalFormula(study.mu ?? 0, namesOf(doc)))}` : ""}`], ...items("pairs").map((q) => [q.name, itemText(doc, "pairs", q)])])}` : ""}
<h2>Ağ ve hesap</h2>${table(["", ""], [["Eleman", `${s.elements.toLocaleString(locale())} ${flows(study.type) ? "küp" : s.beam ? "iki düğümlü kiriş" : s.thick ? "üç düğümlü kabuk üçgeni" : "on düğümlü dörtyüzlü"}`], ...(flows(study.type) ? [] : [["Düğüm", s.nodes.toLocaleString(locale())]]), ["Sıklık", `${s.beam ? "" : `${size}, `}ortalama boy ${show(s.size, 3)} mm`], ["Hacim / kütle", `${show(s.volume, 5)} mm³ / ${show(s.mass)} kg`], ...(s.error != null && !s.beam ? [["Tahmini gerilme hatası", `%${show(s.error * 100, 2)}`]] : []), ...opts])}
<p>${flows(study.type) ? "Boşluk küplere bölünmüş, sürekli ve sıkışmayan akış çözülmüştür; çalkantılı akışta k-ε modeli ve duvar yasası kullanılır. Akışın zamanla değişmesi, köpürme, ısı geçişi ve parçanın esnemesi katılmaz. Dirsek, daralma ve genişlemede kayıp bilinen değerlere %30 içinde, dar delikli plakada %25 kadar düşük çıkmıştır. Önemli seçimleri ölçümle doğrulayın." : study.type === "cast" ? "Parça küplere bölünmüş, metalin akışı ağırlığı ve hızıyla, katılaşması gizli ısısıyla çözülmüştür. Havanın karşı basıncı, yolluktaki kayıplar, iç köşelerde kalıbın daha çok ısınması ve katılaşırken metalin çekilmesi katılmaz. Hazır alaşım değerleri ve kalıba ısı geçişi yaygın değerlerdir. Kalıp imalatından önce deneme dökümüyle doğrulayın." : study.type === "fill" ? "Dolum, ince duvarlar boyunca akan eriyik için çözülmüştür: kalınlık boyunca sıcaklık, donma ve kaymayla ısınma hesaba katılır; giriş ve memedeki kayıplar katılmaz. Çekme, her yerin katılaşırken taşıdığı basınçtan bulunur; çarpılma yalnız bu çekmenin yerden yere farkından doğar. Kalıbın iki yarısının farklı sıcaklığı, elyaf yönü ve köşelerin kapanması çarpılmaya katılmaz. Soğuma, bütün kalıp yüzeyi aynı sıcaklıkta sayılarak bulunur. Hazır plastik değerleri örnek türlere aittir; elinizdeki türün değerlerini üreticisinden alıp girin. Kalıp imalatından önce deneme basımıyla doğrulayın." : `${how} sonlu eleman hesabı. Hazır malzeme değerleri tipik ya da en az değerlerdir; elinizdeki malzemenin sertifikası varsa onu kullanın. Can güvenliğini ilgilendiren tasarımlarda sonuç, yetkili bir mühendis tarafından ve deneyle doğrulanmalıdır.`}</p></body></html>`;
}
