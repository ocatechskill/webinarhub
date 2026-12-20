"use client";

import { useEffect, useMemo, useState } from "react";
import {
  ArcElement,
  CategoryScale,
  Chart as ChartJS,
  Filler,
  Legend,
  LineElement,
  LinearScale,
  PointElement,
  Tooltip,
} from "chart.js";
import { Doughnut, Line } from "react-chartjs-2";
import { getWebinarAnalytics } from "@/lib/store";
import { formatNaira } from "@/lib/format";
import type { WebinarAnalyticsData } from "@/lib/types";

ChartJS.register(
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  ArcElement,
  Tooltip,
  Legend,
  Filler
);

const tickColor = "#64748b";
const gridColor = "rgba(51,65,85,0.4)";

export default function WebinarAnalytics({ webinarId }: { webinarId: string }) {
  const [data, setData] = useState<WebinarAnalyticsData | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      const a = await getWebinarAnalytics(webinarId);
      if (!a) {
        setError(
          "Analytics unavailable — run migration 0004_analytics.sql in Supabase (or you may not have access to this webinar)."
        );
        return;
      }
      setData(a);
    })().catch((e) => setError(e instanceof Error ? e.message : "Failed to load analytics."));
  }, [webinarId]);

  const lineData = useMemo(() => {
    if (!data) return null;
    return {
      labels: data.claims_by_day.map((d) => d.date.slice(5)), // MM-DD
      datasets: [
        {
          label: "Tickets claimed",
          data: data.claims_by_day.map((d) => d.count),
          borderColor: "#818cf8",
          backgroundColor: "rgba(129,140,248,0.15)",
          fill: true,
          tension: 0.3,
          yAxisID: "y",
        },
        {
          label: "Revenue (₦)",
          data: data.revenue_by_day.map((d) => d.kobo / 100),
          borderColor: "#34d399",
          backgroundColor: "rgba(52,211,153,0.08)",
          fill: false,
          tension: 0.3,
          yAxisID: "y1",
        },
      ],
    };
  }, [data]);

  const doughnutData = useMemo(() => {
    if (!data || data.tickets_by_type.length === 0) return null;
    return {
      labels: data.tickets_by_type.map((t) => t.name),
      datasets: [
        {
          data: data.tickets_by_type.map((t) => t.sold),
          backgroundColor: ["#818cf8", "#34d399", "#fbbf24", "#f472b6", "#38bdf8"],
          borderColor: "#0f172a",
          borderWidth: 2,
        },
      ],
    };
  }, [data]);

  if (error) {
    return (
      <section className="mb-6 rounded-xl border border-slate-800 bg-slate-900 p-6">
        <h2 className="mb-2 font-semibold text-white">Analytics</h2>
        <p className="text-sm text-slate-500">{error}</p>
      </section>
    );
  }

  if (!data) {
    return (
      <section className="mb-6 rounded-xl border border-slate-800 bg-slate-900 p-6">
        <h2 className="mb-2 font-semibold text-white">Analytics</h2>
        <p className="text-sm text-slate-500">Loading charts…</p>
      </section>
    );
  }

  const t = data.totals;
  const isEmpty = t.tickets === 0 && data.views === 0;

  return (
    <section className="mb-6 rounded-xl border border-slate-800 bg-slate-900 p-6">
      <h2 className="mb-4 font-semibold text-white">Analytics (last 30 days)</h2>

      {/* Stat cards */}
      <div className="mb-6 grid gap-3 sm:grid-cols-4">
        {[
          { label: "Page views", value: String(data.views), color: "text-white" },
          { label: "Conversion", value: `${t.conversion_pct}%`, color: "text-indigo-400" },
          { label: "Revenue (paid)", value: formatNaira(t.revenue_kobo / 100), color: "text-emerald-400" },
          { label: "Refunded / pending", value: `${t.refunded} / ${t.pending}`, color: "text-amber-400" },
        ].map((c) => (
          <div key={c.label} className="rounded-lg border border-slate-800 bg-slate-950 p-3">
            <p className="text-xs text-slate-500">{c.label}</p>
            <p className={`mt-0.5 text-xl font-bold ${c.color}`}>{c.value}</p>
          </div>
        ))}
      </div>

      {isEmpty ? (
        <p className="rounded-lg border border-dashed border-slate-700 p-6 text-center text-sm text-slate-500">
          No activity yet — share the public page to start collecting views and tickets.
        </p>
      ) : (
        <div className="grid gap-6 lg:grid-cols-[1fr_260px]">
          {/* Line chart */}
          <div>
            <p className="mb-2 text-sm text-slate-400">Claims &amp; revenue by day</p>
            <div className="h-64">
              {lineData && (
                <Line
                  data={lineData}
                  options={{
                    responsive: true,
                    maintainAspectRatio: false,
                    interaction: { mode: "index", intersect: false },
                    plugins: {
                      legend: { labels: { color: tickColor, boxWidth: 12 } },
                    },
                    scales: {
                      x: { ticks: { color: tickColor, maxTicksLimit: 10 }, grid: { color: gridColor } },
                      y: {
                        beginAtZero: true,
                        ticks: { color: tickColor, precision: 0 },
                        grid: { color: gridColor },
                        title: { display: true, text: "Tickets", color: tickColor },
                      },
                      y1: {
                        beginAtZero: true,
                        position: "right",
                        ticks: { color: tickColor },
                        grid: { drawOnChartArea: false },
                        title: { display: true, text: "₦", color: tickColor },
                      },
                    },
                  }}
                />
              )}
            </div>
          </div>

          {/* Doughnut */}
          <div>
            <p className="mb-2 text-sm text-slate-400">Tickets by type</p>
            <div className="h-64 grid place-items-center">
              {doughnutData ? (
                <div className="h-52 w-52">
                  <Doughnut
                    data={doughnutData}
                    options={{
                      responsive: true,
                      maintainAspectRatio: false,
                      plugins: { legend: { position: "bottom", labels: { color: tickColor, boxWidth: 12 } } },
                      cutout: "55%",
                    }}
                  />
                </div>
              ) : (
                <p className="text-sm text-slate-600">No ticket types</p>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}