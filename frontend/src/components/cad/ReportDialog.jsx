// "Sorun Bildir": shows what the journal holds before anybody gets it. The user saves or copies it, and hands it on.
import { useEffect, useState } from "react";
import { DialogContent } from "@/components/ui/dialog";
import { getState } from "@/cad/store";
import { download } from "@/cad/io";
import { head, read } from "@/cad/journal";
import { lang, tr } from "@/i18n";
import { DLG, Head, MAIN, PLAIN } from "./DraftDialogs";

const counts = () => { const { doc, bodies, tabs } = getState(); return { [tr("Çizim nesnesi")]: doc.entities.length, [tr("Model adımı")]: doc.features.length, [tr("Gövde")]: bodies.length, [tr("Açık sekme")]: tabs.length }; };
const day = () => { const d = new Date(), two = (n) => String(n).padStart(2, "0"); return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}-${two(d.getHours())}${two(d.getMinutes())}`; };

export const ReportBody = () => {
  const [about, setAbout] = useState(""), [body, setBody] = useState(null), [told, setTold] = useState("");
  const api = window.pywebview?.api, desktop = !!api?.journal_show;
  useEffect(() => { let here = true; read().then(({ text }) => here && setBody(`${head({ lang: lang(), counts: counts() })}\n\n${text.trim()}\n`)); return () => { here = false; }; }, []);
  const whole = () => `${about.trim() ? `${about.trim()}\n\n` : ""}${body}`;
  const save = async () => { const p = await download(whole(), `cadrun-gunluk-${day()}.txt`, "text/plain"); if (p) setTold("Günlük kaydedildi. Bu dosyayı bize iletebilirsiniz."); };
  const copy = async () => {
    try { await navigator.clipboard.writeText(whole()); setTold("Günlük panoya kopyalandı."); } catch (e) { setTold("Panoya kopyalanamadı. Dosya olarak kaydedin."); }
  };
  const show = async (where) => { const r = await api.journal_show(where, process.env.REACT_APP_VERSION); if (r?.error) setTold("Açılamadı. Adres: github.com/csknpksy9/CadRun-Pro/issues"); };
  return (
    <div className="flex min-w-0 flex-col gap-3 text-[12px]">
      <label className="flex flex-col gap-1 text-[11px] text-[#8C97A7]">Ne yapıyordunuz, ne oldu? (isteğe bağlı)
        <textarea data-testid="report-about" rows={3} value={about} onChange={(e) => setAbout(e.target.value)} className="w-full rounded border border-[#2F3746] bg-[#0F1217] px-2 py-1.5 text-[12px] text-[#E6EDF3] outline-none focus:border-[#00E5FF]" />
      </label>
      <div className="flex min-w-0 flex-col gap-1">
        <span className="text-[11px] text-[#8C97A7]">Paylaşılacak günlüğün tamamı</span>
        <pre data-testid="report-text" translate="no" tabIndex={0} className="h-[230px] overflow-auto whitespace-pre-wrap break-words rounded border border-[#2F3746] bg-[#0F1217] p-2 font-mono text-[11px] leading-relaxed text-[#C9D1D9]">{body ?? "…"}</pre>
      </div>
      <p className="text-[11.5px] leading-relaxed text-[#8C97A7]">Günlükte kullanılan komutlar, hata iletileri, program sürümü ve bilgisayarın teknik bilgileri bulunur. Dosya ve parça adları, klasörler, adınız ve çiziminizin içeriği yazılmaz; yerlerinde … görünür. Günlük siz paylaşmadıkça bilgisayarınızdan çıkmaz.</p>
      {told && <p role="status" data-testid="report-told" className="text-[12px] text-[#00E676]">{told}</p>}
      <div className="flex flex-wrap items-center gap-2">
        <button data-testid="report-save" disabled={!body} onClick={save} className={MAIN}>Dosya olarak kaydet</button>
        <button data-testid="report-copy" disabled={!body} onClick={copy} className={PLAIN}>Kopyala</button>
        {desktop && <button data-testid="report-github" onClick={() => show("github")} className={PLAIN}>GitHub'da bildir</button>}
        {desktop && <button data-testid="report-folder" onClick={() => show("folder")} className={PLAIN}>Günlük klasörünü aç</button>}
      </div>
      {desktop && <p className="text-[11px] text-[#8C97A7]">GitHub sayfası tarayıcınızda açılır ve herkese açıktır. Kaydettiğiniz dosyayı oraya sürükleyip bırakın.</p>}
    </div>
  );
};
export const ReportDialog = () => (
  <DialogContent className={`${DLG} max-w-[640px]`} data-testid="report-modal">
    <Head title="Sorun Bildir">Program, yapılan işlemleri ve oluşan hataları bu cihazda bir günlüğe yazar. Günlüğü bize iletirseniz sorunun nerede oluştuğunu görebiliriz.</Head>
    <ReportBody />
  </DialogContent>
);
