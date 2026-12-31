// The top row on a phone: every menu behind one button, the work areas as pictures, and what is needed most often.
import { useState } from "react";
import { MENUS } from "@/cad/menus";
import { AREAS, itemsOf, menusOf } from "@/cad/areas";
import { goArea } from "@/cad/tabs";
import { onMenu } from "@/cad/theme";
import { run } from "@/cad/engine";
import { setState, useStore } from "@/cad/store";
import { Icon } from "./Icon";

const Key = ({ id, icon, label, on, onClick }) => (
  <button data-testid={id} aria-label={label} title={label} aria-pressed={on} onClick={onClick} className={`grid h-[40px] w-[38px] shrink-0 place-items-center rounded ${on ? "bg-[#00E5FF]/20 text-[#00E5FF]" : "text-[#C9D1D9] active:bg-[#2A313E]"}`}><Icon name={icon} size={20} /></button>
);

export const SmallBar = () => {
  const [open, setOpen] = useState(false), [menu, setMenu] = useState(null);
  const area = useStore((s) => s.area), allTabs = useStore((s) => s.allTabs), sketch = useStore((s) => s.doc.space?.kind === "sketch"), mode = useStore((s) => s.mode), ui = useStore((s) => s.ui), panel = useStore((s) => !!s.panel);
  const exec = (c) => { setOpen(false); run(c); };
  return (
    <div className="relative z-40 flex h-[42px] select-none items-center gap-0.5 border-b border-[#2B3240] bg-[#1E222B] px-1 text-[#D1D7E0]" data-testid="small-bar">
      <Key id="small-menu" icon={open ? "X" : "Menu"} label="Menüler" on={open} onClick={() => setOpen(!open)} />
      <nav aria-label="Çalışma alanları" className="flex min-w-0 flex-1 items-center gap-0.5 overflow-x-auto [scrollbar-width:none]">
        {AREAS.map((a) => {
          const on = a.id === area, color = onMenu(a.color, ui);
          return (
            <button key={a.id} data-testid={`area-${a.id}`} aria-label={a.label} aria-pressed={on} onClick={() => goArea(a.id)} style={on ? { color, borderColor: color, background: `${a.color}22` } : undefined}
              className={`flex h-[34px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded border px-2 text-[12.5px] font-semibold ${on ? "" : "border-transparent text-[#9DA7B3]"}`}>
              <Icon name={a.icon} size={18} />{on && a.label}
            </button>
          );
        })}
      </nav>
      <Key id="small-undo" icon="Undo2" label="Geri Al" onClick={() => run("U")} />
      <Key id="small-save" icon="Save" label="Kaydet" onClick={() => run("QSAVE")} />
      <Key id="small-panel" icon="PanelRight" label="Özellikler" on={panel} onClick={() => setState({ panel: !panel })} />
      {open && (
        <div data-testid="small-menus" className="fixed inset-x-0 bottom-0 top-[calc(42px+var(--safe-area-inset-top,env(safe-area-inset-top,0px)))] z-50 overflow-y-auto overscroll-contain bg-[#1E222B] pb-6 text-[14px]">
          {menusOf(MENUS, { area, allTabs, sketch }).map((m) => (
            <div key={m.id} className="border-b border-[#2B3240]">
              <button data-testid={`menu-${m.id}`} aria-expanded={menu === m.id} onClick={() => setMenu(menu === m.id ? null : m.id)} className="flex h-[46px] w-full items-center justify-between px-4 text-left font-semibold">{m.label}<Icon name={menu === m.id ? "ChevronUp" : "ChevronDown"} size={16} /></button>
              {menu === m.id && <div className="bg-[#1A1E27] py-1" data-testid={`menu-${m.id}-dropdown`}>
                {itemsOf(m, mode, allTabs).map((it, i) => (it === "-" ? <div key={i} className="my-1 h-px bg-[#2F3746]" /> : (
                  <button key={i} onClick={() => exec(it.c)} className={`flex min-h-[42px] w-full items-center px-6 text-left active:bg-[#00E5FF]/15 ${it.strong ? "font-semibold text-[#00E5FF]" : ""}`}>{it.l}</button>
                )))}
              </div>}
            </div>
          ))}
          <button data-testid="small-projects" onClick={() => exec("PROJECTS")} className="flex h-[46px] w-full items-center gap-2 px-4 text-left font-semibold"><Icon name="Cloud" size={16} />Projelerim</button>
        </div>
      )}
    </div>
  );
};
