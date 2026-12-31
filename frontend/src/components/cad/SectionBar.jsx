// The section of the model: its kind, where the plane lies, and what is kept of it.
import { useStore, setState } from "@/cad/store";
import { run } from "@/cad/engine";
import { STD_FRAMES } from "@/cad/solid";
import { KINDS, kindOf, midOf, reachOf } from "@/cad/section3d";
import { changeSection as put, dropSaved, lean, openSaved, setKind, setPlane } from "@/cad/commandsSection";
import { Icon } from "./Icon";
import { NumIn } from "./PanelBits";

const btn = "rounded border border-[#2B3240] px-1.5 py-0.5 hover:border-[#00E5FF] hover:text-white", on = "border-[#D08A4A] bg-[#D08A4A]/20 text-white";
const Num = ({ l, id, v, set, w = "w-14", min = -Infinity }) => (
  <label className="flex items-center gap-1 whitespace-nowrap"><span className="text-[#8C97A7]">{l}</span>
    <span className={w}><NumIn testid={id} value={v} onChange={(t) => { const x = +String(t).replace(",", "."); if (!Number.isFinite(x) || x < min || !String(t).trim()) return false; set(x); return undefined; }} /></span></label>
);

export const SectionBar = () => {
  const q = useStore((s) => s.section), bodies = useStore((s) => s.bodies), saved = useStore((s) => s.doc.sections), results = useStore((s) => !!s.sim.view), asked = useStore((s) => !!s.prompt);
  if (!q || !bodies.length) return null;
  const kind = results ? "full" : q.kind || "full", R = reachOf(bodies, q.F), [a, b] = R[2], deep = b - a, ways = { x: 0, y: 1 }[q.along || "x"], step = (v) => (v / 200 || 1), sg = q.flip ? -1 : 1;
  const legs = kind === "step" ? Array.from({ length: q.line.length / 2 }, (_, i) => i) : [];
  const leg = (i, k, v) => put({ line: q.line.map((p, j) => (k ? (j >> 1 === i ? [p[0], v] : p) : j === 2 * i + 1 || j === 2 * i + 2 ? [v, p[1]] : p)) });
  const more = () => { const L = q.line, [x0, w] = L[L.length - 2], x1 = Math.max(L[L.length - 1][0], R[ways][1]), m = (Math.max(x0, R[ways][0]) + x1) / 2; put({ line: [...L.slice(0, -1), [m, w], [m, w - (sg * deep) / 8], [x1, w - (sg * deep) / 8]] }); };
  const [, C, D] = kind === "aligned" ? q.line : [], angle = C && +((Math.atan2(D[1] - C[1], Math.abs(D[0] - C[0]) < 1e-9 ? 0 : Math.abs(D[0] - C[0])) * 180) / Math.PI).toFixed(3);
  const bend = (deg) => { const l = Math.hypot(D[0] - C[0], D[1] - C[1]), t = D[0] < C[0] ? -1 : 1, r = (deg * Math.PI) / 180; put({ line: [q.line[0], C, [C[0] + t * l * Math.cos(r), C[1] + l * Math.sin(r)]] }); };
  const shut = <button className={btn} data-testid="section-close" onClick={() => setState({ section: null })}>Kapat</button>;
  return (
    <div className={`absolute top-10 z-10 flex rounded ${results ? "left-1/2 -translate-x-1/2 items-center" : "left-2 max-h-[calc(100%-5rem)] w-[236px] flex-col gap-2 overflow-y-auto"} border border-[#2B3240] bg-[#171B23]/95 px-2 py-1.5 text-[11px] text-[#C9D1D9]`} data-testid="section-bar">
      {!results && <div className="flex items-center justify-between"><span className="font-semibold text-[#D08A4A]">{kindOf(q).l}</span>{shut}</div>}
      {!results && <div className="grid grid-cols-2 gap-1">
        {KINDS.map((x) => <button key={x.k} data-testid={`section-kind-${x.k}`} title={x.tip} aria-pressed={x.k === kind} className={`flex items-center gap-1 ${btn} ${x.k === kind ? on : ""}`} onClick={() => setKind(x.k)}><Icon name={x.icon} size={13} className="shrink-0" /><span className="truncate">{x.label}</span></button>)}
      </div>}
      <div className={`flex items-center gap-1.5 ${results ? "" : "flex-wrap border-t border-[#2B3240] pt-2"}`}>
        {results && <span className="text-[#D08A4A]">Kesit</span>}
        {[["YZ", "Sağ"], ["XZ", "Ön"], ["XY", "Üst"]].map(([k, l]) => <button key={k} data-testid={`section-${k}`} className={btn} onClick={() => setPlane({ ...STD_FRAMES[k], o: midOf(bodies) })}>{l}</button>)}
        <button className={btn} data-testid="section-plane" title="Modelden bir düzlem veya düz yüz seçin" onClick={() => run("SECTIONPLANE")}>Düzlem seç</button>
        <input type="range" data-testid="section-range" aria-label="Düzlemin yeri" min={a} max={b} step={step(deep)} value={q.d} onChange={(e) => put({ d: +e.target.value })} className={results ? "w-40" : "w-full"} />
        <span className="w-16"><NumIn testid="section-d" value={q.d} onChange={(v) => { const x = +String(v).replace(",", "."); if (!Number.isFinite(x)) return false; put({ d: x }); return undefined; }} /></span>
        <Num l="Eğim °" id="section-tilt" w="w-11" v={q.tilt || 0} set={(v) => lean({ tilt: v })} /><Num l="Dönme °" id="section-turn" w="w-11" v={q.turn || 0} set={(v) => lean({ turn: v })} />
        <button className={btn} data-testid="section-flip" onClick={() => put({ flip: !q.flip })}>Ters çevir</button>
        {results && shut}
      </div>
      {!results && <div className="flex flex-wrap items-center gap-1.5 border-t border-[#2B3240] pt-2">
        <button className={`${btn} text-[#D08A4A]`} data-testid="section-pass" title="Delik, mil veya köşe tıklayın: kesit oradan geçer" onClick={() => run("SECTIONPASS")}>{kind === "local" ? "Yerini tıkla" : kind === "step" || kind === "aligned" ? "Geçeceği yerleri tıkla" : "Delikten geçir"}</button>
        {["half", "corner", "step", "aligned"].includes(kind) && <button className={btn} data-testid="section-along" onClick={() => put({ along: q.along === "y" ? "x" : "y", line: null })}>Yönü değiştir</button>}
        {["half", "corner"].includes(kind) && <><Num l={ways ? "Üstte" : "Yanda"} id="section-c" v={q.c[ways]} set={(v) => put({ c: q.c.map((x, i) => (i === ways ? v : x)) })} /><button className={btn} data-testid="section-side" onClick={() => put({ side: -q.side })}>Öbür yan</button></>}
        {kind === "corner" && <button className={btn} data-testid="section-side2" onClick={() => put({ side2: -q.side2 })}>Alt / üst</button>}
        {legs.map((i) => <span key={i} className="flex items-center gap-1 rounded bg-[#0F1217] px-1">{i > 0 && <Num l="Yeri" id={`section-break-${i}`} w="w-12" v={q.line[2 * i][0]} set={(v) => leg(i - 1, 0, v)} />}<Num l={`${i + 1}. kademe`} id={`section-leg-${i}`} w="w-12" v={q.line[2 * i][1]} set={(v) => leg(i, 1, v)} /></span>)}
        {kind === "step" && <><button className={btn} data-testid="section-leg-add" title="Kademe ekle" onClick={more}>+</button>{legs.length > 2 && <button className={btn} data-testid="section-leg-drop" title="Son kademeyi çıkar" onClick={() => put({ line: [...q.line.slice(0, -3), [q.line[q.line.length - 1][0], q.line[q.line.length - 4][1]]] })}>−</button>}</>}
        {kind === "aligned" && <Num l="Açı °" id="section-angle" v={angle} set={bend} />}
        {kind === "local" && <><button className={btn} data-testid="section-round" onClick={() => put({ round: !q.round })}>{q.round ? "Daire" : "Dikdörtgen"}</button><Num l={q.round ? "Çap" : "En"} id="section-w" min={0.001} v={q.size[0]} set={(v) => put({ size: [v, q.size[1]] })} />{!q.round && <Num l="Boy" id="section-h" min={0.001} v={q.size[1]} set={(v) => put({ size: [q.size[0], v] })} />}</>}
        {kind === "slice" && <Num l="Kalınlık" id="section-t" min={0.0001} v={q.t} set={(v) => put({ t: v })} />}
        <span className="w-full border-t border-[#2B3240]" />
        <button className={`${btn} ${q.whole.length ? on : ""}`} data-testid="section-whole" title="Mil, cıvata gibi parçalar kesitte bütün kalabilir" onClick={() => run("SECTIONWHOLE")}>Kesilmeyecekler{q.whole.length ? ` (${q.whole.length})` : ""}</button>
        <button className={`${btn} ${q.hatch !== false ? on : ""}`} data-testid="section-hatch" aria-pressed={q.hatch !== false} onClick={() => put({ hatch: q.hatch === false })}>Tarama</button>
        {kind !== "corner" && <button className={`${btn} text-[#FFD60A]`} data-testid="section-drawing" title="Bu kesiti paftada görünüş olarak açar" onClick={() => run("SECTIONTODRAWING")}>Teknik Resme Aktar</button>}
        <button className={btn} data-testid="section-save" title="Kesiti dosyayla birlikte saklar" onClick={() => run("SECTIONSAVE")}>Kaydet</button>
        {saved?.length > 0 && <select data-testid="section-saved" aria-label="Kayıtlı kesitler" value={q.id || ""} disabled={asked} onChange={(e) => openSaved(e.target.value)} className="h-[22px] rounded border border-[#2F3746] bg-[#0F1217]"><option value="">Yeni kesit</option>{saved.map((x) => <option key={x.id} value={x.id}>{`${x.name}: `}{kindOf(x).l}</option>)}</select>}
        {q.id && <button className={btn} data-testid="section-delete" onClick={() => dropSaved(q.id)}>Sil</button>}
      </div>}
    </div>
  );
};
