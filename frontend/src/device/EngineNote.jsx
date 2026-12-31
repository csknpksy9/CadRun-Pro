// While the engine of a phone or tablet starts: how far it is. Drawing in 2D works meanwhile.
import { useEffect, useState } from "react";
import { engine } from "./engine";

export default function EngineNote() {
  const [s, set] = useState({ ...engine.state });
  useEffect(() => engine.listen(set), []);
  if (s.ready) return null;
  return (
    <div role="status" data-testid="engine-note" className="pointer-events-none absolute left-1/2 top-2 z-20 w-max max-w-[92%] -translate-x-1/2 rounded-md border border-[#2F3746] bg-[#1E222B]/95 px-3 py-1.5 text-center text-[12px] text-[#D1D7E0] shadow-lg">
      {s.error ? <span className="text-[#FF6B6B]">3B motoru başlatılamadı: {s.error}. Açık öteki uygulamaları kapatıp yeniden deneyin.</span> : <>
        3B motoru hazırlanıyor. 2B çizim hemen kullanılabilir.
        <div className="mt-1 h-1 overflow-hidden rounded bg-[#2F3746]"><div className="h-full bg-[#00E5FF] transition-all duration-700" style={{ width: `${15 + s.step * 20}%` }} /></div>
      </>}
    </div>
  );
}
