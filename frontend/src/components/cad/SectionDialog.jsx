// Settings of a section view: its name, which bodies stay whole, and whether what lies behind the plane is shown.
import { useState } from "react";
import { DialogContent } from "@/components/ui/dialog";
import { getState, setState, useStore } from "@/cad/store";
import { bodiesOf, editSection, turned } from "@/cad/commandsView";
import { SECTION_NAMES } from "@/cad/sections";
import { DLG, Head, MAIN, PLAIN, inputCls } from "./DraftDialogs";

export const SectionDialog = () => {
  const id = useStore((s) => s.sectionOf), v = useStore((s) => s.doc.entities.find((e) => e.kind === "view" && e.view === id)), kind = v?.slice ? "slice" : v?.cut?.kind || "full";
  const [L] = useState(() => (v ? bodiesOf(v) : [])), [whole, setWhole] = useState(() => new Set(v?.whole || [])), [label, setLabel] = useState(v?.label || ""), [bare, setBare] = useState(!!v?.slice), [busy, setBusy] = useState(false);
  if (!v) return null;
  const close = () => setState({ dialog: null, sectionOf: null }), flip = (k) => setWhole((s) => { const n = new Set(s); if (!n.delete(k)) n.add(k); return n; });
  const save = async (patch) => { setBusy(true); const ok = await editSection(id, patch); setBusy(false); if (ok && getState().dialog === "section") close(); };
  const plain = Array.isArray(v.cut) || ["full", "slice"].includes(v.cut?.kind);
  return (
    <DialogContent className={`${DLG} max-w-[420px]`} data-testid="section-modal">
      <Head title="Kesit Ayarları">{SECTION_NAMES[kind]}</Head>
      <div className="space-y-2.5 text-[12px]">
        {v.label != null && <label className="flex flex-col gap-0.5 text-[10.5px] text-[#8C97A7]">Görünüşün adı<input data-testid="section-label" value={label} onChange={(e) => setLabel(e.target.value)} className={inputCls} /></label>}
        {plain && <label className="flex items-center gap-2"><input type="checkbox" data-testid="section-bare" checked={bare} onChange={(e) => setBare(e.target.checked)} />Yalnız kesilen yüzey (arkadakiler çizilmesin)</label>}
        {L.length > 1 && <div>
          <div className="mb-1 text-[11px] text-[#8C97A7]">Kesilmeden bütün görünecek parçalar. Mil, cıvata, pim ve kama boyuna kesilmez (ISO 128-3).</div>
          <div className="max-h-[240px] space-y-1 overflow-y-auto rounded border border-[#2F3746] p-2">{L.map((b) => <label key={b.id} className="flex items-center gap-2"><input type="checkbox" data-testid={`section-whole-${b.id}`} checked={whole.has(b.id)} onChange={() => flip(b.id)} /><span translate="no">{b.name}</span></label>)}</div>
        </div>}
      </div>
      <div className="flex gap-2">
        <button data-testid="section-ok" disabled={busy} className={MAIN} onClick={() => save({ whole: whole.size ? [...whole] : undefined, ...(v.label != null ? { label } : {}), ...(plain ? { slice: bare || undefined } : {}) })}>Uygula</button>
        {kind === "local" && <button data-testid="section-drop" disabled={busy} className={PLAIN} onClick={() => save({ cut: undefined })}>Kısmi kesiti kaldır</button>}
        {kind !== "local" && <button data-testid="section-turn" disabled={busy} className={PLAIN} onClick={() => save(turned(v))}>180° çevir</button>}
        <button className={PLAIN} onClick={close}>Vazgeç</button>
      </div>
    </DialogContent>
  );
};
