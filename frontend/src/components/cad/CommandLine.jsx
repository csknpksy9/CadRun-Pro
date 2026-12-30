import { useEffect, useRef, useState } from "react";
import { useStore } from "@/cad/store";
import { onMenu } from "@/cad/theme";
import { useSmall } from "@/cad/touch";
import { Icon } from "./Icon";
import { cancel, submitText, respond, commandNames, resolveName, SELECT_HINT } from "@/cad/engine";
import { keyShown } from "@/i18n/answers";

const COLORS = { cmd: "#F0F6FC", echo: "#8C97A7", info: "#9DA7B3", warn: "#FFB300", err: "#FF6B6B", result: "#00E676" };

export const CommandLine = () => {
  const log = useStore((s) => s.log);
  const prompt = useStore((s) => s.prompt);
  const active = useStore((s) => s.activeCmd);
  const [val, setVal] = useState("");
  const [hist, setHist] = useState([]);
  const [hi, setHi] = useState(-1);
  const [tall, setTall] = useState(false);
  const ui = useStore((s) => s.ui), small = useSmall();
  const inp = useRef(null), box = useRef(null);

  useEffect(() => { if (box.current) box.current.scrollTop = box.current.scrollHeight; }, [log, tall]);
  useEffect(() => {
    const onKey = (e) => {
      const t = e.target;
      if (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key.length === 1 && e.key !== " ") { inp.current?.focus(); }
      else if ((e.key === "Enter" || e.key === " ") && !document.querySelector("[role=dialog]")) { e.preventDefault(); submitText(""); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const suggestions = !active && val.length >= 1 ? commandNames().filter((n) => n.startsWith(val.toUpperCase())).slice(0, 6) : [];
  const send = (v) => {
    if (v.trim()) setHist((h) => [...h.slice(-50), v]);
    setHi(-1);
    setVal("");
    submitText(v);
  };
  const onKeyDown = (e) => {
    if (e.key === "Enter" || (e.key === " " && prompt?.kind !== "text")) { e.preventDefault(); send(val); }
    else if (e.key === "Escape") { setVal(""); inp.current.blur(); }
    else if (e.key === "ArrowUp" && hist.length) { e.preventDefault(); const i = hi < 0 ? hist.length - 1 : Math.max(0, hi - 1); setHi(i); setVal(hist[i]); }
    else if (e.key === "ArrowDown" && hi >= 0) { e.preventDefault(); const i = hi + 1; if (i >= hist.length) { setHi(-1); setVal(""); } else { setHi(i); setVal(hist[i]); } }
    else if (e.key === "Tab" && suggestions[0]) { e.preventDefault(); setVal(suggestions[0]); }
  };
  const label = prompt ? prompt.msg : "Komut";
  const known = !active && val && resolveName(val);

  return (
    <div className="z-20 flex flex-col border-t border-[#262C38] bg-[#0F1217] font-mono text-[12px] shadow-inner" data-testid="command-line">
      <div ref={box} className={`overflow-y-auto px-3 pt-1 leading-[18px] ${tall ? "h-[180px]" : small ? "h-[22px]" : "h-[58px]"}`} data-testid="command-history" onDoubleClick={() => setTall(!tall)}>
        {log.slice(tall ? -200 : -12).map((l, i) => <div key={i} style={{ color: onMenu(COLORS[l.k], ui) }} translate={l.k === "echo" || l.k === "cmd" ? "no" : undefined} className="whitespace-pre-wrap">{l.t}</div>)}
      </div>
      <div className={`relative flex border-t border-[#1D222C] ${small ? "flex-wrap items-center gap-x-2 gap-y-1 px-2 py-1" : "h-[30px] items-center gap-2 px-3"}`}>
        <button onClick={() => setTall(!tall)} className="text-[#5E6877] hover:text-[#00E5FF]" data-testid="command-history-toggle" title="Geçmişi genişlet">{tall ? "▾" : "▴"}</button>
        <span className={`text-[#64D2FF] ${small ? (prompt ? "min-w-0 flex-1 basis-[80%]" : "") : "shrink-0"}`} data-testid="command-prompt">{label}{prompt?.options?.length ? "" : ":"}</span>
        {prompt?.options?.length > 0 && (
          <span className={small ? "option-row flex w-full items-center gap-1 overflow-x-auto whitespace-nowrap" : "flex shrink-0 items-center gap-1"}>
            [{prompt.options.map((o, i) => (
              <button key={o.key} data-testid={`cmd-option-${o.key.toLowerCase()}`} onClick={() => respond({ type: "keyword", key: o.key })}
                className="rounded px-1 text-[#FFB300] transition-colors hover:bg-[#FFB300]/15">
                <span>{o.label}</span><span translate="no"> ({keyShown(o)})</span>{i < prompt.options.length - 1 ? " /" : ""}
              </button>
            ))}]:
          </span>
        )}
        <input
          ref={inp}
          data-testid="cmd-input"
          value={val}
          onChange={(e) => { setVal(e.target.value); prompt?.live?.(e.target.value); }}
          onKeyDown={onKeyDown}
          spellCheck={false}
          autoComplete="off"
          placeholder={prompt ? (prompt.kind === "select" ? SELECT_HINT : "") : "Komut yazın (L, C, REC, TR, EXT, BOX...)"}
          className={`min-w-0 flex-1 bg-transparent outline-none placeholder:text-[#3C4554] ${small ? "h-[36px] rounded border border-[#2F3746] px-2 text-[15px]" : ""} ${known ? "text-[#00E5FF]" : "text-[#F0F6FC]"}`}
        />
        {small && (active || prompt) && <>
          <button data-testid="cmd-ok" onClick={() => send(val)} className="flex h-[36px] items-center gap-1 rounded border border-[#30D158]/60 px-3 font-sans text-[13px] text-[#30D158] active:bg-[#30D158]/20"><Icon name="Check" size={16} />Tamam</button>
          <button data-testid="cmd-cancel" onClick={() => { setVal(""); cancel(); }} className="flex h-[36px] items-center gap-1 rounded border border-[#FF6B6B]/60 px-3 font-sans text-[13px] text-[#FF6B6B] active:bg-[#FF6B6B]/20"><Icon name="X" size={16} />Vazgeç</button>
        </>}
        {suggestions.length > 0 && (
          <div className="absolute bottom-full left-2 sm:left-[120px] rounded border border-[#2F3746] bg-[#1E222B] py-1 shadow-xl" data-testid="cmd-suggestions">
            {suggestions.map((s) => (
              <button key={s} onClick={() => send(s)} className="block w-full px-3 py-0.5 text-left text-[#D1D7E0] hover:bg-[#00E5FF]/15">{s}</button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
