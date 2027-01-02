import { useEffect, useRef } from "react";
import { getState } from "@/cad/store";
import { drawEntity, makeView } from "@/cad/render2d";
import { entBox } from "@/cad/geom";

// A drawing symbol as it will look, as large as the room allows
export const SymbolPreview = ({ sym, tall = 170 }) => {
  const cv = useRef(null);
  useEffect(() => {
    let live = true;
    const draw = () => {
      const c = cv.current;
      if (!live || !c) return;
      const r = window.devicePixelRatio || 1, w = c.clientWidth, h = c.clientHeight, ctx = c.getContext("2d"), doc = getState().doc;
      c.width = w * r; c.height = h * r; ctx.scale(r, r);
      ctx.fillStyle = "#0B0D10"; ctx.fillRect(0, 0, w, h);
      if (!sym) return;
      const e = { type: "sym", th: 2.5, layer: "0", p: [0, 0], q: sym.kind === "cut" ? [60, 0] : [18, 14], ...sym }, b = entBox(e);
      drawEntity(ctx, makeView((b[0] + b[2]) / 2, (b[1] + b[3]) / 2, Math.min((w - 40) / (b[2] - b[0]), (h - 30) / (b[3] - b[1]), 9), w, h), doc, e, { color: "#E6EDF3", dash: sym.kind === "cut" ? [18, 4, 4, 4] : [], width: 1.3 });
    };
    draw(); document.fonts.load("10px osifont").then(draw);
    return () => { live = false; };
  }, [sym]);
  return <canvas ref={cv} style={{ height: tall }} className="w-full rounded border border-[#2F3746]" data-testid="sym-preview" />;
};
