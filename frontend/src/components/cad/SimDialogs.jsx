// Choosing the kind of a new study, and the table of material values.
import { useCallback, useState } from "react";
import { DialogContent } from "@/components/ui/dialog";
import { commit, setState, useStore } from "@/cad/store";
import { TYPES } from "@/cad/studies";
import { activeStudy, addStudy } from "@/cad/commandsSim";
import { MATERIALS } from "@/cad/featuredefs";
import { curveText, material, materialNames, propsOf, pullText, readCurve, readPull, readSn, sourceOf, setMaterial, snText } from "@/cad/materials";
import { DLG, Head, MAIN } from "./DraftDialogs";
import { Cell } from "./ParamDialog";
import { Icon } from "./Icon";

export const StudyDialog = () => (
  <DialogContent className={`${DLG} max-w-[560px]`} data-testid="study-modal">
    <Head title="Yeni analiz">Ne öğrenmek istediğinizi seçin. Aynı modelde istediğiniz kadar analiz açabilirsiniz.</Head>
    <div className="grid grid-cols-2 gap-2">
      {Object.entries(TYPES).map(([k, t]) => (
        <button key={k} data-testid={`study-${k}`} onClick={() => { setState({ dialog: null }); addStudy(k); }} className="flex items-start gap-2.5 rounded border border-[#2F3746] bg-[#0F1217] p-2.5 text-left hover:border-[#00E5FF]">
          <Icon name={t.icon} size={20} className="mt-0.5 shrink-0 text-[#00E5FF]" />
          <span><span className="block text-[12.5px] font-semibold text-white">{t.label}</span><span className="block text-[11px] leading-snug text-[#8C97A7]">{t.text}</span></span>
        </button>
      ))}
    </div>
  </DialogContent>
);

export const MaterialDialog = () => {
  const doc = useStore((s) => s.doc), bodies = useStore((s) => s.bodies), study = useStore(activeStudy), first = bodies.map((b) => doc.mats?.[b.src || b.id]).find(Boolean) || "Çelik";
  const seen = useCallback((e) => e?.scrollIntoView?.({ block: "nearest" }), []);
  const [name, setName] = useState(first), [error, setError] = useState(null), names = materialNames(doc), m = material(doc, name) || {}, own = !(name in MATERIALS), changed = !own && !!doc.matprops?.[name];
  const put = (k, raw) => {
    const v = raw.trim() === "" ? 0 : +raw.replace(",", ".");
    if (!Number.isFinite(v) || v < 0) { setError(`"${raw}" anlaşılamadı`); return true; }
    if (k === "nu" && v >= 0.5) { setError("Poisson oranı 0,5'ten küçük olmalı"); return true; }
    setError(null); commit((d) => setMaterial(d, name, { [k]: v })); return false;
  };
  const copy = () => { let n = `${name} (benim)`; for (let i = 2; names.includes(n); i++) n = `${name} (benim ${i})`; commit((d) => setMaterial(d, n, m)); setName(n); };
  const rename = (n) => { if (names.includes(n)) { setError(`"${n}" adında bir malzeme var`); return true; } commit((d) => { const { [name]: v, ...rest } = d.matprops; return { ...d, matprops: { ...rest, [n]: v }, mats: Object.fromEntries(Object.entries(d.mats || {}).map(([k, x]) => [k, x === name ? n : x])) }; }); setName(n); setError(null); return false; };
  const back = () => { commit((d) => { const { [name]: gone, ...rest } = d.matprops; return { ...d, matprops: rest }; }); if (own) setName("Çelik"); };
  const give = () => { commit((d) => ({ ...d, mats: { ...d.mats, ...Object.fromEntries(bodies.filter((b) => b.solid && !study?.off?.includes(b.id)).map((b) => [b.src || b.id, name])) } })); setState({ dialog: null }); };
  const used = own && Object.values(doc.mats || {}).includes(name);
  return (
    <DialogContent className={`${DLG} max-w-[620px]`} data-testid="materials-modal">
      <Head title="Malzemeler">Hazır değerler oda sıcaklığı içindir; kaynağı olanlarda altta yazar, ötekiler tipik değerdir. Elinizde üreticinin sertifikası varsa değerleri buradan değiştirin; bu çizimle birlikte kaydedilir.</Head>
      <div className="grid grid-cols-[190px_1fr] gap-3">
        <div className="max-h-[380px] overflow-y-auto rounded border border-[#2F3746] bg-[#0F1217] py-1">
          {names.map((n) => <button key={n} ref={n === name ? seen : undefined} data-testid={`mat-${n}`} onClick={() => { setName(n); setError(null); }} className={`block w-full truncate px-2.5 py-[3px] text-left text-[12px] ${n === name ? "bg-[#00E5FF]/15 text-white" : "hover:bg-[#232936]"}`}>{n}{doc.matprops?.[n] ? " •" : ""}</button>)}
        </div>
        <div className="space-y-1">
          {own && <label className="grid grid-cols-[170px_1fr] items-center gap-2 text-[11.5px]"><span className="text-[#8C97A7]">Ad</span><Cell id="matprop-name" value={name} onChange={rename} /></label>}
          {propsOf(m).map(([k, l, u]) => <label key={k} className="grid grid-cols-[170px_1fr] items-center gap-2 text-[11.5px]"><span className="text-[#8C97A7]">{l}{u && ` (${u})`}</span><Cell id={`matprop-${k}`} value={m[k] ? String(m[k]) : ""} onChange={(v) => put(k, v)} /></label>)}
          {!!m.rubber && <label className="grid grid-cols-[170px_1fr] items-center gap-2 text-[11.5px]"><span className="text-[#8C97A7]" title="Uzama (%) ve ilk kesite göre gerilme (MPa) çiftleri. Varsa sertlik ve C sabitleri yerine bu eğri kullanılır">Çekme eğrisi (% MPa; …)</span><Cell id="matprop-pull" value={pullText(m.pull)} onChange={(v) => { const pull = readPull(v); if (!pull) { setError("Örnek: 20 0,5; 100 1,6; 200 2,7 (uzama ve gerilme artmalı)"); return true; } setError(null); commit((d) => setMaterial(d, name, { pull })); return false; }} /></label>}
          {!m.rubber && <><label className="grid grid-cols-[170px_1fr] items-center gap-2 text-[11.5px]"><span className="text-[#8C97A7]" title="Çevrim sayısı ve gerilme genliği çiftleri; tam değişken yük için">Yorulma eğrisi (çevrim MPa; …)</span><Cell id="matprop-sn" value={snText(m.sn)} onChange={(v) => { const sn = readSn(v); if (!sn) { setError("Örnek: 1000 324; 1e6 180 (çevrim artarken gerilme düşmeli)"); return true; } setError(null); commit((d) => setMaterial(d, name, { sn })); return false; }} /></label>
          <label className="grid grid-cols-[170px_1fr] items-center gap-2 text-[11.5px]"><span className="text-[#8C97A7]" title="Kalıcı uzama (%) ve gerilme (MPa) çiftleri. Boşsa akmadan çekme dayanımına, kopma uzamasına kadar düz bir çizgi kullanılır">Akma eğrisi (% MPa; …)</span><Cell id="matprop-curve" value={curveText(m.curve)} onChange={(v) => { const curve = readCurve(v); if (!curve) { setError("Örnek: 0 235; 2 300; 15 360 (0 ile başlar, uzama artarken gerilme düşmez)"); return true; } setError(null); commit((d) => setMaterial(d, name, { curve })); return false; }} /></label>
          <label className="grid grid-cols-[170px_1fr] items-center gap-2 text-[11.5px]"><span className="text-[#8C97A7]">Gevrek (kırılır, akmaz)</span><input type="checkbox" className="justify-self-start" data-testid="matprop-brittle" checked={!!m.brittle} onChange={(e) => commit((d) => setMaterial(d, name, { brittle: e.target.checked ? 1 : 0 }))} /></label></>}
          <label className="grid grid-cols-[170px_1fr] items-center gap-2 text-[11.5px]"><span className="text-[#8C97A7]" title="Çok uzayıp geri dönen malzeme. Önce çekme eğrisi, yoksa C sabitleri, o da yoksa Shore A sertliği kullanılır">Kauçuk gibi (çok uzar)</span><input type="checkbox" className="justify-self-start" data-testid="matprop-rubber" checked={!!m.rubber} onChange={(e) => commit((d) => setMaterial(d, name, { rubber: e.target.checked ? 1 : 0, ...(e.target.checked && !(m.shore || m.c10) ? { shore: 60, nu: 0.4995 } : !e.target.checked && m.nu > 0.49 ? { nu: 0.3 } : {}) }))} /></label>
          <p className="text-[11px] leading-snug text-[#8C97A7]" data-testid="mat-source">{sourceOf(doc, name) ? `Kaynak: ${sourceOf(doc, name)}. Isıl değerler ve yorulma eğrisi tipiktir.` : "Tipik değerler; belirli bir kaynağı yok."}</p>
          {error && <p className="rounded bg-[#3A1518] px-2 py-1 text-[11px] text-[#FFB4B4]" data-testid="materials-error">{error}</p>}
          <div className="flex gap-3 pt-1 text-[11px] text-[#5AB0FF]"><button data-testid="mat-copy" onClick={copy} className="hover:text-[#00E5FF]">Kopyasından yeni malzeme</button>{(changed || (own && !used)) && <button data-testid="mat-back" onClick={back} className="hover:text-[#00E5FF]">{own ? "Bu malzemeyi sil" : "Hazır değerlere dön"}</button>}</div>
        </div>
      </div>
      <button data-testid="mat-give" disabled={!bodies.some((b) => b.solid)} onClick={give} className={`${MAIN} justify-self-end`}>Bütün gövdelere ver</button>
    </DialogContent>
  );
};
