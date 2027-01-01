// When drawing the window itself fails: instead of an empty page, what happened and the journal to hand on.
import { Component } from "react";
import { fault } from "@/cad/journal";
import { runtime } from "@/cad/store";
import { ReportBody } from "@/components/cad/ReportDialog";

export class Broken extends Component {
  state = { broken: false };
  static getDerivedStateFromError() { return { broken: true }; }
  componentDidCatch(e) { runtime.broken = true; fault(e, "ekran"); }
  render() {
    if (!this.state.broken) return this.props.children;
    return (
      <div role="alert" data-testid="broken" className="flex h-screen items-start justify-center overflow-auto bg-[#0B0D10] p-6 text-[#D1D7E0]">
        <div className="flex w-full max-w-[640px] flex-col gap-4">
          <h1 className="text-[18px] font-semibold text-white">Ekran bir hata yüzünden çizilemedi</h1>
          <p className="text-[12.5px] leading-relaxed">Programı yeniden başlattığınızda kaydedilmemiş çalışmanız başlangıç ekranında sunulur.</p>
          <button data-testid="broken-again" onClick={() => window.location.reload()} className="h-9 self-start rounded bg-[#00E5FF] px-4 text-[13px] font-semibold text-[#0B0D10] hover:bg-[#5cefff]">Programı yeniden başlat</button>
          <ReportBody />
        </div>
      </div>
    );
  }
}
