// The language of the interface; it changes at once and is kept for the next start.
import { DialogContent } from "@/components/ui/dialog";
import { LANGS, setLang, tr, useLang } from "@/i18n";
import { getState, log, setState, untouched } from "@/cad/store";
import { DLG, Head } from "./DraftDialogs";

// A drawing nobody has touched yet carries the name the program gave it; it comes along
const change = async (k) => {
  const old = tr("Çizim1");
  await setLang(k);
  const { doc, tabs, activeTab } = getState();
  if (untouched() && doc.name === old) setState({ doc: { ...doc, name: tr("Çizim1") }, tabs: tabs.map((t) => (t.id === activeTab ? { ...t, name: tr("Çizim1") } : t)) });
};
const choose = (k) => change(k).catch((e) => log(`Dil yüklenemedi: ${e.message}`, "err"));

export const LangPick = ({ className = "" }) => {
  const now = useLang();
  return (
    <div className={`flex gap-1 ${className}`} role="group" aria-label="Arayüz dili" data-testid="lang-pick">
      {LANGS.map(([k, l]) => (
        <button key={k} lang={k} translate="no" data-testid={`lang-${k}`} aria-pressed={now === k} onClick={() => choose(k)}
          className={`h-7 flex-1 rounded border px-2.5 text-[12px] ${now === k ? "border-[#00E5FF] text-[#00E5FF]" : "border-[#3E485C] text-[#C9D1D9] hover:border-[#8C97A7]"}`}>{l}</button>
      ))}
    </div>
  );
};
export const LangDialog = () => (
  <DialogContent className={`${DLG} max-w-[420px]`} data-testid="lang-modal">
    <Head title="Arayüz dili">Seçiminiz hemen uygulanır ve program yeniden açıldığında da kalır. Komut adları ve çizim dosyaları değişmez.</Head>
    <LangPick />
  </DialogContent>
);
