import { Download, ExternalLink, ShieldCheck, Terminal, Link2 } from 'lucide-react';
import { triggerFileDownload } from '../utils/format';

interface WindowsSetupViewProps {
  onNotify: (tone: 'success' | 'info' | 'error', title: string, description?: string) => void;
}

export function WindowsSetupView({ onNotify }: WindowsSetupViewProps) {
  const handleDownload = (url: string, fileName: string, label: string) => {
    triggerFileDownload(url, fileName);
    onNotify('success', `Downloaded ${fileName}`, label);
  };

  return (
    <div className="space-y-8 max-w-4xl">
      <div className="space-y-1.5">
        <p className="text-[13.5px] text-[#AEB4C0] max-w-2xl leading-relaxed">
          Connect to any VPN Gate location on Windows 11 with OpenVPN in one tap. Choose a sanitized
          profile directly from the Locations list, or run the lightweight companion script to ping
          every relay from your own PC and ISP.
        </p>
      </div>

      {/* Step 1: OpenVPN Client */}
      <section className="rounded-xl border border-white/[0.08] bg-[#222328] p-5 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="min-w-0">
            <h2 className="text-[16px] font-semibold text-white">1. Install OpenVPN for Windows 11</h2>
            <p className="mt-1 text-[13px] text-[#9DA2AE] leading-relaxed">
              Install OpenVPN Connect (modern Fluent app) or OpenVPN Community GUI so Windows 11 can
              open and connect <span className="font-mono text-[#D6DAE2]">.ovpn</span> profiles directly.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <a
              href="https://openvpn.net/client/"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#60CDFF] px-4 py-2 text-[13px] font-semibold text-[#041D2A] hover:bg-[#7ED7FF] transition-colors whitespace-nowrap"
            >
              <span>OpenVPN Connect</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
            <a
              href="https://openvpn.net/community-downloads/"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.12] bg-white/[0.04] px-3.5 py-2 text-[13px] font-medium text-[#E5E8EF] hover:bg-white/[0.09] transition-colors whitespace-nowrap"
            >
              <span>OpenVPN GUI</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
        </div>
      </section>

      {/* Step 2: Local Windows 11 Companion */}
      <section className="rounded-xl border border-white/[0.08] bg-[#222328] p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
          <div className="min-w-0">
            <h2 className="text-[16px] font-semibold text-white">
              2. Download Windows 11 Auto-Pinger Companion
            </h2>
            <p className="mt-1 text-[13px] text-[#9DA2AE] leading-relaxed max-w-2xl">
              Because browsers measure latency from the server host, running this small PowerShell
              companion on your Windows 11 PC pings VPN Gate relays directly from your real home
              network, sorts them fastest-first, sanitizes the OpenVPN file, and connects immediately.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 pt-1">
          <button
            type="button"
            onClick={() =>
              handleDownload(
                '/api/windows/companion.ps1',
                'GateShift-Windows11-AutoConnect.ps1',
                'Save in the same folder as Run-GateShift-Win11.cmd.'
              )
            }
            className="inline-flex items-center gap-2 rounded-lg bg-white/[0.09] px-4 py-2.5 text-[13px] font-medium text-white hover:bg-white/[0.15] transition-colors cursor-pointer whitespace-nowrap"
          >
            <Download className="w-4 h-4 text-[#60CDFF]" />
            <span>GateShift-Windows11-AutoConnect.ps1</span>
          </button>

          <button
            type="button"
            onClick={() =>
              handleDownload(
                '/api/windows/run-companion.cmd',
                'Run-GateShift-Win11.cmd',
                'Double-click this file after placing both scripts in one folder.'
              )
            }
            className="inline-flex items-center gap-2 rounded-lg border border-white/[0.12] bg-white/[0.04] px-4 py-2.5 text-[13px] font-medium text-[#E5E8EF] hover:bg-white/[0.09] transition-colors cursor-pointer whitespace-nowrap"
          >
            <Terminal className="w-4 h-4 text-[#B9BFCB]" />
            <span>Run-GateShift-Win11.cmd</span>
          </button>
        </div>

        <ol className="list-decimal list-inside space-y-1.5 text-[12.5px] text-[#AEB4C0] pt-2 border-t border-white/[0.07]">
          <li>Download both files above into the same folder on Windows 11.</li>
          <li>Double-click <span className="font-mono text-[#E2E5EC]">Run-GateShift-Win11.cmd</span>.</li>
          <li>Press Enter to connect directly to the #1 lowest-ping relay from your PC, or enter a row number.</li>
        </ol>
      </section>

      {/* Step 3: Optional Custom Protocol Handler */}
      <section className="rounded-xl border border-white/[0.08] bg-[#222328] p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="min-w-0">
            <h2 className="text-[16px] font-semibold text-white">
              3. Optional: Enable One-Tap Browser Protocol URI
            </h2>
            <p className="mt-1 text-[13px] text-[#9DA2AE] leading-relaxed max-w-2xl">
              Registers the per-user <span className="font-mono text-[#D6DAE2]">vpngate-ovpn://</span>{' '}
              handler under <span className="font-mono text-[#D6DAE2]">HKCU</span> (no administrator
              rights required). Once installed, switch your Connect action in Settings to{' '}
              <span className="text-[#E5E8EF]">Protocol URI</span> so clicking Connect launches
              OpenVPN straight from this browser tab.
            </p>
          </div>
          <button
            type="button"
            onClick={() =>
              handleDownload(
                '/api/windows/register-protocol.ps1',
                'Install-GateShift-Protocol.ps1',
                'Right-click and select Run with PowerShell to register vpngate-ovpn://.'
              )
            }
            className="inline-flex items-center gap-2 rounded-lg border border-white/[0.12] bg-white/[0.05] px-4 py-2.5 text-[13px] font-medium text-[#F5F6F8] hover:bg-white/[0.1] transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Link2 className="w-4 h-4 text-[#60CDFF]" />
            <span>Download Installer</span>
          </button>
        </div>

        <div className="flex items-start gap-2.5 border-t border-white/[0.07] pt-3.5 text-[12.5px] text-[#B6C2B5]">
          <ShieldCheck className="w-4 h-4 text-[#6CCB5F] shrink-0 mt-0.5" />
          <p className="leading-relaxed">
            Every generated profile strips script-execution directives (such as{' '}
            <span className="font-mono text-[#E2E5EC]">up</span>,{' '}
            <span className="font-mono text-[#E2E5EC]">down</span>,{' '}
            <span className="font-mono text-[#E2E5EC]">plugin</span>, and{' '}
            <span className="font-mono text-[#E2E5EC]">script-security</span>) and adds Windows 11
            OpenVPN 2.6 cipher fallback settings automatically.
          </p>
        </div>
      </section>
    </div>
  );
}
