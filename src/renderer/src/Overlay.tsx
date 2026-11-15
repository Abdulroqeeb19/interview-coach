export function Overlay() {
  return (
    <div className="h-full w-full select-none p-2">
      <div className="flex h-full w-full flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#0b0d10]/95 text-zinc-100 shadow-[0_16px_48px_rgba(0,0,0,0.55)] [-webkit-app-region:drag]">
        <header className="flex items-center gap-2 px-4 pt-3">
          <span className="size-2 shrink-0 rounded-full bg-[#7cffb2] shadow-[0_0_8px_#7cffb2]" />
          <span className="text-[10.5px] font-semibold uppercase tracking-[0.16em] text-zinc-400">
            Interview Coach
          </span>
          <span className="ml-auto rounded-full border border-white/10 px-2 py-0.5 text-[10px] text-zinc-400">
            Preview
          </span>
        </header>

        <div className="flex min-h-0 flex-1 flex-col px-4 pt-2">
          <p className="text-[11px] text-zinc-500">Waiting for meeting audio…</p>
          <p className="mt-2 text-[16.5px] font-semibold leading-snug text-white">
            I've run this exact playbook twice.
          </p>
          <ul className="mt-1.5 space-y-1 text-[13.5px] leading-snug text-zinc-300">
            <li>• Led a three-person team through a six-week migration with zero downtime.</li>
            <li>• Cut deploy time from 40 minutes to 6, then wrote the runbook the team still uses.</li>
            <li>• Happy to walk through the trade-offs I got wrong the first time.</li>
          </ul>
        </div>

        <footer className="flex items-center justify-between px-4 pb-2 text-[10px] text-zinc-500">
          <span>Ctrl+Shift+Space hide</span>
          <span>Ctrl+Shift+M click-through</span>
        </footer>
      </div>
    </div>
  );
}
