// What lies over the drawing on a phone or tablet: a button that shows everything, what can be done with the chosen thing, and what fingers do.
import { useEffect, useState } from "react";
import { run } from "@/cad/engine";
import { editFeature } from "@/cad/editmodel";
import { setState, useStore } from "@/cad/store";
import { dropFeature } from "./FeaturePanel";
import { Icon } from "./Icon";

export const Aside = () => (
  <button data-testid="touch-fit" aria-label="Tümünü göster" onClick={() => run("ZE")} className="absolute bottom-3 right-3 z-20 grid h-[46px] w-[46px] place-items-center rounded-full border border-[#3A4355] bg-[#1E222B]/90 text-[#C9D1D9] shadow-lg active:bg-[#00E5FF]/25"><Icon name="Maximize" size={21} /></button>
);

const Act = ({ id, icon, label, onClick, red }) => (
  <button data-testid={`picked-${id}`} onClick={onClick} className={`flex h-[52px] min-w-[58px] shrink-0 flex-col items-center justify-center gap-0.5 rounded-md px-1.5 text-[11px] active:bg-[#00E5FF]/25 ${red ? "text-[#FF6B6B]" : "text-[#E0E6ED]"}`}><Icon name={icon} size={21} />{label}</button>
);
export const PickedBar = () => {
  const mode = useStore((s) => s.mode), n = useStore((s) => s.selection.length), f = useStore((s) => s.selectedFeature), busy = useStore((s) => !!s.activeCmd || !!s.prompt || !!s.edit3d), panel = useStore((s) => !!s.panel);
  const flat = mode === "2d" && n > 0, solid = mode === "3d" && f;
  if (busy || panel || (!flat && !solid)) return null;
  return (
    <div data-testid="picked-bar" className="absolute bottom-3 left-1/2 z-20 flex max-w-[calc(100%-132px)] -translate-x-1/2 items-center overflow-x-auto rounded-lg border border-[#3A4355] bg-[#1E222B]/95 px-1 shadow-xl">
      {flat ? <>
        <Act id="erase" icon="Trash2" label="Sil" red onClick={() => run("ERASE")} />
        <Act id="move" icon="Move" label="Taşı" onClick={() => run("MOVE")} />
        <Act id="copy" icon="Copy" label="Kopyala" onClick={() => run("COPY")} />
        <Act id="rotate" icon="RotateCw" label="Döndür" onClick={() => run("ROTATE")} />
        <Act id="mirror" icon="FlipHorizontal2" label="Aynala" onClick={() => run("MIRROR")} />
        <Act id="scale" icon="Scaling" label="Ölçekle" onClick={() => run("SCALE")} />
      </> : <>
        <Act id="sizes" icon="Ruler" label="Ölçüler" onClick={() => editFeature(f)} />
        <Act id="drop" icon="Trash2" label="Sil" red onClick={() => dropFeature(f)} />
      </>}
      <Act id="props" icon="SlidersHorizontal" label="Özellikler" onClick={() => setState({ panel: true })} />
      <Act id="none" icon="X" label="Bırak" onClick={() => setState({ selection: [], selectedFeature: null, selectedBody: null, pick3d: [] })} />
    </div>
  );
};

// Shown until it is closed, once for the drawing and once for the model
const KEY = "cadrun.touchHint";
const read = () => { try { return localStorage.getItem(KEY) || ""; } catch { return ""; } };
export const TouchHint = () => {
  const mode = useStore((s) => s.mode), start = useStore((s) => s.dialog === "start"), busy = useStore((s) => !!s.prompt || s.selection.length > 0 || !!s.selectedFeature), [seen, setSeen] = useState(read);
  useEffect(() => { try { if (seen) localStorage.setItem(KEY, seen); } catch { /* shown again next time */ } }, [seen]);
  if (start || busy || seen.includes(mode)) return null;
  return (
    <button data-testid="touch-hint" onClick={() => setSeen(seen + mode)} className="absolute bottom-3 left-3 z-20 flex max-w-[min(360px,calc(100%-84px))] items-start gap-2 rounded-lg border border-[#3A4355] bg-[#1E222B]/95 px-3 py-2 text-left text-[12.5px] leading-[18px] text-[#C9D1D9] shadow-lg">
      <span>{mode === "3d" ? "Bir parmak döndürür, iki parmak kaydırır ve yakınlaştırır. Seçmek için dokunun, ölçüleri için çift dokunun." : "Bir ya da iki parmakla kaydırın, iki parmakla yakınlaştırın. Seçmek için dokunun; pencereyle seçmek için basılı tutup sürükleyin."}</span>
      <Icon name="X" size={18} className="shrink-0" />
    </button>
  );
};

// A file that is being opened, and why one could not be: on a computer the command line says it
export const OpenNote = () => {
  const o = useStore((s) => s.opening);
  if (!o) return null;
  return (
    <div role={o.error ? "alertdialog" : "status"} data-testid="open-note" className="absolute left-1/2 top-1/2 z-40 w-max max-w-[min(420px,92%)] -translate-x-1/2 -translate-y-1/2 rounded-xl border border-[#3A4355] bg-[#1E222B] p-4 text-[14px] leading-[20px] text-[#E0E6ED] shadow-2xl">
      {o.error ? <>
        <div className="font-semibold text-white">Dosya açılamadı</div>
        <div className="mt-1.5 max-h-[40vh] overflow-y-auto break-words text-[#FFB4B4]">{o.error}</div>
        <button data-testid="open-note-ok" onClick={() => setState({ opening: null })} className="mt-3 h-[44px] w-full rounded-lg bg-[#00E5FF] font-semibold text-[#0B0D12]">Tamam</button>
      </> : <div className="flex items-center gap-3">
        <span className="h-6 w-6 shrink-0 animate-spin rounded-full border-2 border-[#3A4355] border-t-[#00E5FF]" />
        <div className="min-w-0"><div className="break-words font-semibold text-white">{o.name} açılıyor</div><div className="text-[12.5px] text-[#9AA5B4]">Büyük dosyalar birkaç dakika sürebilir. CADRUN açık kalsın.</div></div>
      </div>}
    </div>
  );
};
