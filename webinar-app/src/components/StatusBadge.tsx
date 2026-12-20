import type { WebinarStatus } from "@/lib/types";

const styles: Record<WebinarStatus, string> = {
  draft: "bg-slate-700/50 text-slate-300 border-slate-600",
  published: "bg-indigo-500/10 text-indigo-400 border-indigo-500/30",
  live: "bg-emerald-500/10 text-emerald-400 border-emerald-500/30",
  ended: "bg-rose-500/10 text-rose-400 border-rose-500/30",
};

export default function StatusBadge({ status }: { status: WebinarStatus }) {
  return (
    <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium capitalize ${styles[status]}`}>
      {status === "live" && (
        <span className="mr-1.5 inline-flex h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
      )}
      {status}
    </span>
  );
}