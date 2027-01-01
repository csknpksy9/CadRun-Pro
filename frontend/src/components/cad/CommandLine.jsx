import { useEffect, useRef, useState } from "react";
import { setState, useStore } from "@/cad/store";
import { onMenu } from "@/cad/theme";
import { TOUCH, useSmall } from "@/cad/touch";
import { Icon } from "./Icon";
import { cancel, submitText, respond, commandNames, resolveName, SELECT_HINT } from "@/cad/engine";
import { keyShown } from "@/i18n/answers";

// On a phone or tablet the drawing answers these; the field for typing stays away until it is asked for
const BY_HAND = new Set(["select", "pick", "place3d", "probe", "ink"]);
const MODES = [["2d", "2B", { mode: "2d", ribbon: "giris", area: "2d" }], ["3d", "3B", { mode: "3d", ribbon: "3b" }]];

const COLORS = { cmd: "#F0F6FC", echo: "#8C97A7", info: "#9DA7B3", warn: "#FFB300", err: "#FF6B6B", result: "#00E676" };

export const CommandLine = () => {
  const log = useStore((s) => s.log);
  const prompt = useStore((s) => s.prompt);
  const active = useStore((s) => s.activeCmd);
  const [val, setVal] = useState("");
  const [hist, setHist] = useState([]);
  const [hi, setHi] = useState(-1);
  const [tall, setTall] = useState(false);
  const ui = useStore((s) => s.ui), small = useSmall(), mode = useStore((s) => s.mode), aids = useStore((s) => !!s.aids), [typing, setTyping] = useState(false);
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

  const options = prompt?.options || [], busy = !!(active || prompt), field = typing || (prompt && !BY_HAND.has(prompt.kind)), last = log.findLast((l) => busy || !["echo", "cmd"].includes(l.k));
  const lines = (n) => log.slice(-n).map((l, i) => <div key={i} style={{ color: onMenu(COLORS[l.k], ui) }} translate={l.k === "echo" || l.k === "cmd" ? "no" : undefined} className="whitespace-pre-wrap">{l.t}</div>);
  const key = "flex h-[42px] shrink-0 items-center gap-1 rounded-md border px-3 text-[14px]";
  if (TOUCH) return (
    <div className="relative z-20 border-t border-[#2A313E] bg-[#181B22] text-[13px]" data-testid="command-line">
      <div ref={box} className={tall ? "max-h-[38dvh] overflow-y-auto border-b border-[#262C38] bg-[#0F1217] px-3 py-2 font-mono leading-[20px]" : "hidden"} data-testid="command-history" onClick={() => setTall(false)}>{lines(tall ? 200 : 12)}</div>
      {busy && !tall && ["err", "warn"].includes(last?.k) && <div className="truncate px-3 pt-1 text-[12px]" style={{ color: onMenu(COLORS[last.k], ui) }}>{last.t}</div>}
      {small && busy && <div className="px-3 pt-1.5 leading-[17px] text-[#64D2FF]" data-testid="command-prompt">{label}</div>}
      <div className="flex min-h-[50px] items-center gap-1.5 px-2 py-1">
        {!small && busy && <span className="max-w-[40%] px-1 leading-[16px] text-[#64D2FF]" data-testid="command-prompt">{label}</span>}
        {options.length > 0 && !(small && typing) && <span className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto">
          {options.map((o) => <button key={o.key} data-testid={`cmd-option-${o.key.toLowerCase()}`} onClick={() => respond({ type: "keyword", key: o.key })} className={`${key} border-[#FFB300]/40 text-[#FFB300] active:bg-[#FFB300]/20`}>{o.label}</button>)}
        </span>}
        {!field && <button data-testid="cmd-type" aria-label="Komut yaz" onClick={() => { setTyping(true); setTimeout(() => inp.current?.focus()); }} className={`${key} border-[#2F3746] text-[#9DA7B3]`}><Icon name="Keyboard" size={20} /></button>}
        <input ref={inp} data-testid="cmd-input" value={val} onChange={(e) => { setVal(e.target.value); prompt?.live?.(e.target.value); }} onKeyDown={onKeyDown} onFocus={() => setTyping(true)} onBlur={() => setTimeout(() => setTyping(false), 150)}
          tabIndex={field ? 0 : -1} spellCheck={false} autoComplete="off" autoCapitalize="off" enterKeyHint="done" placeholder={busy ? "Değer" : "Komut yazın (L, C, REC, TR, EXT, BOX...)"}
          className={`h-[42px] rounded-md border border-[#2F3746] bg-[#0F1217] px-2 font-mono text-[16px] outline-none placeholder:text-[#4C566A] ${field ? "min-w-[84px] flex-1" : "pointer-events-none absolute w-px opacity-0"} ${known ? "text-[#00E5FF]" : "text-[#F0F6FC]"}`} />
        {busy && !field && !options.length && <span className="flex-1" />}
        {busy ? <>
          <button data-testid="cmd-ok" aria-label="Tamam" onClick={() => send(val)} className={`${key} border-[#30D158]/60 text-[#30D158] active:bg-[#30D158]/20`}><Icon name="Check" size={19} />{!(small && options.length) && "Tamam"}</button>
          <button data-testid="cmd-cancel" aria-label="Vazgeç" onClick={() => { setVal(""); cancel(); }} className={`${key} border-[#FF6B6B]/60 text-[#FF6B6B] active:bg-[#FF6B6B]/20`}><Icon name="X" size={19} />{!(small && (options.length || field)) && "Vazgeç"}</button>
        </> : <>
          {!field && <button data-testid="command-history-toggle" onClick={() => setTall(!tall)} className="h-[42px] min-w-0 flex-1 truncate px-1 text-left text-[12.5px]" style={{ color: last && onMenu(COLORS[last.k], ui) }} translate={last && ["echo", "cmd"].includes(last.k) ? "no" : undefined}>{last?.t}</button>}
          {!(small && field) && <>
            <span className="flex shrink-0 overflow-hidden rounded-md border border-[#2F3746]">{MODES.map(([m, l, to]) => <button key={m} data-testid={`status-mode-${m}`} aria-pressed={mode === m} onClick={() => setState(to)} className={`h-[40px] w-[44px] text-[14px] font-semibold ${mode === m ? "bg-[#00E5FF]/20 text-[#00E5FF]" : "text-[#9DA7B3]"}`}>{l}</button>)}</span>
            <button data-testid="touch-aids" aria-label="Çizim yardımcıları" aria-expanded={aids} onClick={() => setState({ aids: !aids })} className={`${key} ${aids ? "border-[#00E5FF]/60 text-[#00E5FF]" : "border-[#2F3746] text-[#9DA7B3]"}`}><Icon name="Magnet" size={20} /></button>
          </>}
        </>}
      </div>
      {suggestions.length > 0 && <div className="absolute bottom-full left-2 flex max-w-[calc(100%-16px)] gap-1 overflow-x-auto rounded-md border border-[#2F3746] bg-[#1E222B] p-1 shadow-xl" data-testid="cmd-suggestions">
        {suggestions.map((n) => <button key={n} onClick={() => send(n)} className="h-[40px] shrink-0 rounded px-3 font-mono text-[#D1D7E0] active:bg-[#00E5FF]/15">{n}</button>)}
      </div>}
    </div>
  );

  return (
    <div className="z-20 flex flex-col border-t border-[#262C38] bg-[#0F1217] font-mono text-[12px] shadow-inner" data-testid="command-line">
      <div ref={box} className={`overflow-y-auto px-3 pt-1 leading-[18px] ${tall ? "h-[180px]" : "h-[58px]"}`} data-testid="command-history" onDoubleClick={() => setTall(!tall)}>
        {log.slice(tall ? -200 : -12).map((l, i) => <div key={i} style={{ color: onMenu(COLORS[l.k], ui) }} translate={l.k === "echo" || l.k === "cmd" ? "no" : undefined} className="whitespace-pre-wrap">{l.t}</div>)}
      </div>
      <div className="relative flex h-[30px] items-center gap-2 border-t border-[#1D222C] px-3">
        <button onClick={() => setTall(!tall)} className="text-[#5E6877] hover:text-[#00E5FF]" data-testid="command-history-toggle" title="Geçmişi genişlet">{tall ? "▾" : "▴"}</button>
        <span className="shrink-0 text-[#64D2FF]" data-testid="command-prompt">{label}{prompt?.options?.length ? "" : ":"}</span>
        {prompt?.options?.length > 0 && (
          <span className="flex shrink-0 items-center gap-1">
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
          className={`min-w-0 flex-1 bg-transparent outline-none placeholder:text-[#3C4554] ${known ? "text-[#00E5FF]" : "text-[#F0F6FC]"}`}
        />
        {suggestions.length > 0 && (
          <div className="absolute bottom-full left-[120px] rounded border border-[#2F3746] bg-[#1E222B] py-1 shadow-xl" data-testid="cmd-suggestions">
            {suggestions.map((s) => (
              <button key={s} onClick={() => send(s)} className="block w-full px-3 py-0.5 text-left text-[#D1D7E0] hover:bg-[#00E5FF]/15">{s}</button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
