// Choosing a thread of a standard: its family, then its size. Other pitches of metric threads can be typed.
import { useState } from "react";
import { FAMILIES, coreOf, familiesFor, sizesOf, threadOf } from "@/cad/threads";
import { log } from "@/cad/store";
import { fmt } from "@/cad/geom";
import { inCls } from "./PanelBits";

export const ThreadPick = ({ id, value, inner = null, onChange, none = "Yok", cls = inCls }) => {
  const t = threadOf(value), fam = t?.f || "", sizes = fam ? sizesOf(fam, inner) : [], [typing, setTyping] = useState(false);
  const typed = (raw) => { setTyping(false); if (!raw.trim() || raw === t?.n) return; const x = threadOf(raw); if (x && familiesFor(inner).includes(x.f)) onChange(x.n); else log(`"${raw}" anlaşılamadı. Örnek: G 3/8, M10×1, 1/4-20 UNC, NPT 1/2, Tr 20×4`, "err"); };
  return (
    <div className="flex flex-col gap-1">
      <select data-testid={`${id}-family`} value={fam} onChange={(e) => { const L = e.target.value ? sizesOf(e.target.value, inner) : [], near = t && L.reduce((a, b) => (Math.abs(b.d - t.d) < Math.abs(a.d - t.d) ? b : a)); onChange((near || L.find((q) => q.d >= 9.5) || L[0])?.n || ""); }} className={cls}>
        <option value="">{none}</option>{familiesFor(inner).map((f) => <option key={f} value={f}>{FAMILIES[f].l}</option>)}
      </select>
      {t && !typing && <select data-testid={id} value={t.n} onChange={(e) => (e.target.value === "?" ? setTyping(true) : onChange(e.target.value))} className={cls}>
        {!sizes.some((q) => q.n === t.n) && <option value={t.n}>{t.n}</option>}{sizes.map((q) => <option key={q.n} value={q.n}>{q.n}</option>)}{["M", "MF", "Tr"].includes(fam) && <option value="?">Başka hatve yaz…</option>}
      </select>}
      {typing && <input autoFocus data-testid={`${id}-text`} defaultValue={t?.n || ""} onBlur={(e) => typed(e.target.value)} onKeyDown={(e) => { e.stopPropagation(); if (e.key === "Enter") e.currentTarget.blur(); }} className={`${cls} px-1.5 font-mono`} />}
      {t && <span className="text-[10.5px] text-[#8C97A7]" data-testid={`${id}-info`}>{`Ø${fmt(t.d, 3)}, hatve ${fmt(t.P, 3)}, ${t.a}°${inner === false ? "" : `, diş dibi Ø${fmt(coreOf(t), 2)}, matkap Ø${fmt(t.drill, 2)}`}`}</span>}
    </div>
  );
};
