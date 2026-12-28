// The part that a die is made for, and the strip with its stations, in the window of the calculation
import { run } from "@/cad/engine";
import { setState } from "@/cad/store";
import { readInto } from "@/cad/commandsDie";
import { boxOfPts, moved, points } from "@/cad/dieshape";

const pathOf = (loop) => `M${points(loop, 6).map(([x, y]) => `${x.toFixed(2)} ${(-y).toFixed(2)}`).join("L")}Z`;
const size = (v) => String(+v.toFixed(2)).replace(".", ",");
export const PartField = ({ part, id }) => {
  const b = boxOfPts(points(part.loops[0], 6)), w = b[2] - b[0], h = b[3] - b[1], m = Math.max(w, h) * 0.06;
  return (
    <div className="mb-2 rounded border border-[#2F3746] bg-[#151820] p-2" data-testid="die-part">
      <svg viewBox={`${b[0] - m} ${-b[3] - m} ${w + 2 * m} ${h + 2 * m}`} className="h-[96px] w-full" role="img" aria-label={`Kesilecek parça ${size(w)} × ${size(h)} mm`}><path d={part.loops.map(pathOf).join("")} fill="#2B3444" fillRule="evenodd" stroke="#8FB7E0" strokeWidth="1.2" vectorEffect="non-scaling-stroke" /></svg>
      <div className="mt-1 flex items-center gap-2"><span className="min-w-0 flex-1 truncate text-[#C9D1D9]" title={part.name}>{part.name}<span className="text-[#8C97A7]"> · {size(w)} × {size(h)} mm, {part.loops.length - 1} delik</span></span>
        <button data-testid="die-read" title="3B modeldeki sac parça ya da 2B çizimde seçili kapalı çizgiler" className="h-6 shrink-0 rounded border border-[#00E5FF] px-2 text-[11px] text-white" onClick={() => { readInto(id); setState({ dialog: null }); run("DIEREAD"); }}>Modelden oku</button></div>
    </div>
  );
};
export const StripPicture = ({ s }) => {
  const { lay, N, at, stop, pilots, xm, LP, WP, cop } = s, set = (loop, i) => pathOf(moved(loop, lay.th, [lay.o[0] + i * lay.step, lay.o[1]])), X0 = Math.min(xm - LP / 2, -lay.step), X1 = Math.max(xm + LP / 2, (N + 1) * lay.step + lay.w / 2), m = (X1 - X0) * 0.03, u = (X1 - X0) / 440, fine = { vectorEffect: "non-scaling-stroke" };
  const gone = []; for (let i = 0; i <= N + 1; i++) { if (i >= N) gone.push([set(at.outer, i), i === N]); at.holes.forEach((h) => { if (i >= h.st && i < N) gone.push([set(h.loop, i), i === h.st]); }); }
  return (
    <div className="mb-3" data-testid="die-strip"><div className="text-[11px] text-[#8C97A7]">Bant yerleşimi ve istasyonlar (besleme soldan sağa)</div>
      <svg viewBox={`${X0 - m} ${-WP / 2 - m} ${X1 - X0 + 2 * m} ${WP + 2 * m}`} className="max-h-[230px] w-full" role="img" aria-label={`Bant ${size(lay.B)} mm, adım ${size(lay.step)} mm, ${N + 1} istasyon`}>
        <rect x={xm - LP / 2} y={-WP / 2} width={LP} height={WP} fill="none" stroke="#5E6877" strokeDasharray="6 4" {...fine} />
        <rect x={X0} y={-lay.B / 2} width={X1 - X0} height={lay.B} fill="#2B3444" stroke="#8C97A7" {...fine} />
        {gone.map(([d, now], i) => <path key={i} d={d} fill={now ? "#1F5F7A" : "#0F1217"} stroke={now ? "#00E5FF" : "#5E6877"} {...fine} />)}
        <circle cx={stop.x} cy={-stop.y} r={stop.rh} fill="#ffb300" />
        {pilots.map((p, i) => <circle key={i} cx={p.c[0]} cy={-p.c[1]} r={p.d / 2} fill="#7fb0a0" />)}
        <path d={`M${cop[0] - 6 * u} ${-cop[1]}h${12 * u}M${cop[0]} ${-cop[1] - 6 * u}v${12 * u}`} stroke="#FF6B6B" strokeWidth="1.6" {...fine} />
      </svg>
      <div className="flex flex-wrap gap-x-4 text-[11px] text-[#8C97A7]">{[["#00E5FF", "Bu vuruşta kesilen"], ["#ffb300", "Dayama pimi"], ...(pilots.length ? [["#7fb0a0", "Arama pimi"]] : []), ["#FF6B6B", "Basınç merkezi (sap)"], ["#5E6877", "Dişi plaka"]].map(([c, l]) => <span key={l} className="flex items-center gap-1"><span className="inline-block h-2 w-2 rounded-full" style={{ background: c }} />{l}</span>)}</div>
    </div>
  );
};
