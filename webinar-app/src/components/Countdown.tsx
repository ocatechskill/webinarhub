"use client";

import { useEffect, useState } from "react";

function parts(target: number) {
  const diff = Math.max(0, target - Date.now());
  const d = Math.floor(diff / 86_400_000);
  const h = Math.floor((diff % 86_400_000) / 3_600_000);
  const m = Math.floor((diff % 3_600_000) / 60_000);
  const s = Math.floor((diff % 60_000) / 1000);
  return { d, h, m, s, done: diff === 0 };
}

export default function Countdown({ iso }: { iso: string }) {
  const [p, setP] = useState(() => parts(new Date(iso).getTime()));

  useEffect(() => {
    const t = setInterval(() => setP(parts(new Date(iso).getTime())), 1000);
    return () => clearInterval(t);
  }, [iso]);

  if (p.done) {
    return (
      <div className="inline-flex items-center gap-2 rounded-lg bg-emerald-500/10 px-4 py-2 text-emerald-400">
        <span className="relative flex h-2.5 w-2.5">
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
          <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-emerald-500" />
        </span>
        The stream is live — join now!
      </div>
    );
  }

  const cell = (v: number, label: string) => (
    <div className="flex flex-col items-center rounded-lg bg-slate-800/80 px-3 py-2 min-w-[64px]">
      <span className="text-2xl font-bold tabular-nums text-white">{String(v).padStart(2, "0")}</span>
      <span className="text-[10px] uppercase tracking-wider text-slate-400">{label}</span>
    </div>
  );

  return (
    <div className="flex gap-2">
      {cell(p.d, "days")}
      {cell(p.h, "hrs")}
      {cell(p.m, "min")}
      {cell(p.s, "sec")}
    </div>
  );
}