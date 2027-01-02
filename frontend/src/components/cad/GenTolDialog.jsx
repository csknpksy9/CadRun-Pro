import { useMemo, useRef, useState } from "react";
import { DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { getState, setEntities, setState } from "@/cad/store";
import { CLASSES, keepTable, keptTable, startRows } from "@/cad/gentol";
import { placeTable } from "@/cad/commandsCallout";
import { layoutSheet, layoutsOf } from "@/cad/spaces";
import { word } from "@/i18n";
import { SymbolPreview } from "./SymbolPreview";

const INPUT = "h-7 w-full min-w-0 rounded border border-[#2F3746] bg-[#0B0D10] px-1.5 text-[12px] text-[#E6EDF3] outline-none focus:border-[#00E5FF]", PLAIN = "h-7 rounded border border-[#3E485C] px-2 text-[12px] hover:border-[#00E5FF]";
const SIGNS = ["⌓", "⌖", "⏥", "⊥", "∥", "◎", "↗", "Ø", "±", "Ra "];
// The longest side of what the drawing measures, so that the table ends where the part ends
const longest = (doc) => { const L = doc.entities.filter((e) => e.type === "dim" && e.p1 && ["linear", "aligned"].includes(e.kind)).map((e) => Math.hypot(e.p2[0] - e.p1[0], e.p2[1] - e.p1[1]) / (e.vs || 1)); return L.length ? Math.max(...L) : 400; };
const lettersOf = (doc) => { const L = [...new Set(doc.entities.filter((e) => e.type === "sym" && e.kind === "datum" && /^[A-Z]$/.test(e.letter || "")).map((e) => e.letter))].sort().slice(0, 3); return L.length ? L : ["A", "B", "C"]; };

// The table of general tolerances: rows that the person fills in, starting from a class of ISO 2768-1
export const GenTolDialog = () => {
  const { symId, doc } = getState(), own = doc.entities.find((e) => e.id === symId), sheet = doc.space?.kind === "layout" ? layoutSheet(doc, layoutsOf(doc).find((l) => l.id === doc.space.id)) : doc.sheet;
  const [cls, setCls] = useState(() => /2768-?\s*([fmcv])/i.exec(sheet?.tol || "")?.[1].toLowerCase() || "m"), fresh = (c) => startRows(c, longest(doc), lettersOf(doc), word);
  const [t, setT] = useState(() => own ? { title: own.title || "", head: own.head, rows: own.rows, cols: own.cols || 1 } : keptTable() || { title: word("Genel toleranslar"), head: [word("Unsur"), `${word("Tolerans")} (mm)`], rows: fresh(cls) });
  const [keep, setKeep] = useState(!own), last = useRef(null), rows = t.rows, set = (L) => setT((x) => ({ ...x, rows: L })), patch = (i, k, v) => set(rows.map((r, j) => (j === i ? { ...r, [k]: v } : r)));
  const swap = (i, d) => { const L = [...rows], j = i + d; if (j < 0 || j >= L.length) return; [L[i], L[j]] = [L[j], L[i]]; set(L); };
  const real = useMemo(() => ({ ...t, rows: t.rows.filter((r) => r.g?.trim() || r.n?.trim() || r.v?.trim()) }), [t]), sym = useMemo(() => (real.rows.length ? { kind: "gentol", ...real } : null), [real]);
  const sign = (s) => { const q = last.current; if (!q) return; const el = q.el, a = el.selectionStart ?? el.value.length, v = el.value.slice(0, a) + s + el.value.slice(el.selectionEnd ?? a); patch(q.i, "v", v); requestAnimationFrame(() => { el.focus(); el.setSelectionRange(a + s.length, a + s.length); }); };
  const ok = () => {
    if (!sym) return; if (keep) keepTable(real);
    if (!own) return placeTable(real);
    setEntities((l) => l.map((e) => (e.id === symId ? { ...e, ...real } : e))); setState({ dialog: null, symId: null });
  };
  return (
    <DialogContent className="max-h-[92vh] max-w-[900px] gap-3 overflow-y-auto border-[#2F3746] bg-[#151A22] text-[#E6EDF3]" data-testid="gentol-modal">
      <DialogHeader><DialogTitle className="text-[14px] text-white">Genel tolerans tablosu</DialogTitle><DialogDescription className="text-[11px] text-[#8C97A7]">Başlangıç değerleri öneridir, bütün satırları kendi değerlerinizle değiştirebilirsiniz. İşaretle başlayan değer çerçeveye döner, örneğin: ⌓ 0,5 A B C</DialogDescription></DialogHeader>
      <div className="grid gap-3 md:grid-cols-[1.35fr_1fr]">
        <div className="flex min-w-0 flex-col gap-2">
          <div className="flex flex-wrap items-end gap-2">
            <label className="flex min-w-[140px] flex-1 flex-col gap-1 text-[11px] text-[#8C97A7]">Başlık<input data-testid="gentol-title" value={t.title} onChange={(e) => setT({ ...t, title: e.target.value })} className={INPUT} /></label>
            <label className="flex flex-col gap-1 text-[11px] text-[#8C97A7]">ISO 2768 sınıfı<select data-testid="gentol-class" value={cls} onChange={(e) => setCls(e.target.value)} className={INPUT}>{CLASSES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
            <label className="flex flex-col gap-1 text-[11px] text-[#8C97A7]">Yan yana bölüm<select data-testid="gentol-cols" value={t.cols || 1} onChange={(e) => setT({ ...t, cols: +e.target.value })} className={INPUT}>{[1, 2, 3, 4].map((n) => <option key={n} value={n}>{n}</option>)}</select></label>
            <button data-testid="gentol-fill" onClick={() => set(fresh(cls))} className={PLAIN}>Sınıftan doldur</button>
          </div>
          <div className="flex flex-wrap items-center gap-1 text-[11px] text-[#8C97A7]">{SIGNS.map((s) => <button key={s} data-testid={`gentol-sign-${s.trim()}`} onMouseDown={(e) => e.preventDefault()} onClick={() => sign(s)} className="h-7 min-w-7 rounded border border-[#3E485C] px-1.5 font-[osifont] text-[14px] text-[#E6EDF3] hover:border-[#00E5FF]">{s}</button>)}<span>tolerans kutusuna işaret ekler</span></div>
          <div className="grid grid-cols-[1.2fr_1.2fr_1fr_auto] gap-1 text-[11px] text-[#8C97A7]"><span>Grup</span><span>Unsur ya da ölçü aralığı</span><span>Tolerans</span><span className="w-[84px]" /></div>
          <div className="flex max-h-[46vh] flex-col gap-1 overflow-y-auto pr-1" data-testid="gentol-rows">
            {rows.map((r, i) => (
              <div key={i} className="grid grid-cols-[1.2fr_1.2fr_1fr_auto] gap-1">
                <input data-testid={`gentol-g-${i}`} value={r.g || ""} onChange={(e) => patch(i, "g", e.target.value)} className={INPUT} />
                <input data-testid={`gentol-n-${i}`} value={r.n || ""} onChange={(e) => patch(i, "n", e.target.value)} className={INPUT} />
                <input data-testid={`gentol-v-${i}`} value={r.v || ""} onFocus={(e) => { last.current = { i, el: e.target }; }} onChange={(e) => patch(i, "v", e.target.value)} className={INPUT} />
                <span className="flex gap-0.5">{[["↑", "Yukarı", () => swap(i, -1)], ["↓", "Aşağı", () => swap(i, 1)], ["×", "Satırı sil", () => set(rows.filter((_, j) => j !== i))]].map(([s, l, f]) => <button key={l} title={l} aria-label={l} onClick={f} className="h-7 w-7 rounded border border-[#2F3746] text-[12px] hover:border-[#00E5FF]">{s}</button>)}</span>
              </div>
            ))}
          </div>
          <button data-testid="gentol-add" onClick={() => set([...rows, { g: rows[rows.length - 1]?.g || "", n: "", v: "" }])} className={PLAIN}>Satır ekle</button>
        </div>
        <div className="flex min-w-0 flex-col gap-2">
          <SymbolPreview sym={sym} tall={420} />
          <label className="flex items-center gap-2 text-[11.5px] text-[#8C97A7]"><input type="checkbox" data-testid="gentol-keep" checked={keep} onChange={(e) => setKeep(e.target.checked)} />Yeni tablolar bu değerlerle başlasın</label>
          <button data-testid="gentol-ok" disabled={!sym} onClick={ok} className="h-8 rounded bg-[#00E5FF] text-[12px] font-semibold text-[#0B0D10] hover:bg-[#5cefff] disabled:opacity-40">{own ? "Kaydet" : "Çizime yerleştir"}</button>
        </div>
      </div>
    </DialogContent>
  );
};
