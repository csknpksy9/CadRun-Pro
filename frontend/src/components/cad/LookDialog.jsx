// Colours of the drawing area and of the menus, the grid and the arrows; every change shows at once.
import { useStore } from "@/cad/store";
import { BACKS, setLook } from "@/cad/theme";
import { DialogContent } from "@/components/ui/dialog";
import { DLG, Head } from "./DraftDialogs";

const Title = ({ children }) => <div className="text-[11px] font-semibold text-[#8C97A7]">{children}</div>;
const frame = (on) => (on ? "border-[#00E5FF] text-[#00E5FF]" : "border-[#3E485C] text-[#C9D1D9] hover:border-[#8C97A7]");

export const LookDialog = () => {
  const back = useStore((s) => s.back), ui = useStore((s) => s.ui), grid = useStore((s) => s.grid), arrows = useStore((s) => s.arrows), own = back && !BACKS.some(([k]) => k === back);
  return (
    <DialogContent className={`${DLG} max-w-[460px]`} data-testid="look-modal">
      <Head title="Ekran renkleri">Seçimleriniz hemen uygulanır ve program yeniden açıldığında da kalır. Çıktıyı ve kaydedilen çizimi değiştirmez.</Head>
      <Title>Çizim alanının arka planı</Title>
      <div className="grid grid-cols-4 gap-2">
        {BACKS.map(([k, l, c]) => (
          <button key={l} data-testid={`look-back-${k.slice(1) || "dark"}`} aria-pressed={back === k} onClick={() => setLook({ back: k })} className={`flex flex-col gap-1 rounded border p-1 text-[11px] ${frame(back === k)}`}>
            <span className="h-9 w-full rounded-sm border border-[#3E485C]" style={{ background: c }} />{l}
          </button>
        ))}
      </div>
      <label className={`flex w-fit cursor-pointer items-center gap-2 rounded border px-2 py-1 text-[11.5px] ${frame(own)}`}>
        <input type="color" data-testid="look-back-own" value={back || "#12161f"} onChange={(e) => setLook({ back: e.target.value })} className="h-5 w-8 cursor-pointer bg-transparent" />Başka bir renk seç
      </label>
      <Title>Menüler ve paneller</Title>
      <div className="flex gap-2">
        {[["dark", "Koyu"], ["light", "Açık renk"]].map(([k, l]) => <button key={k} data-testid={`look-ui-${k}`} aria-pressed={ui === k} onClick={() => setLook({ ui: k })} className={`h-8 flex-1 rounded border text-[12px] ${frame(ui === k)}`}>{l}</button>)}
      </div>
      <Title>Çizim alanında göster</Title>
      <div className="flex gap-6 text-[11.5px]">
        <label className="flex items-center gap-2"><input type="checkbox" data-testid="look-grid" checked={grid} onChange={(e) => setLook({ grid: e.target.checked })} />Izgara</label>
        <label className="flex items-center gap-2"><input type="checkbox" data-testid="look-arrows" checked={arrows} onChange={(e) => setLook({ arrows: e.target.checked })} />Koordinat okları (3B)</label>
      </div>
    </DialogContent>
  );
};
