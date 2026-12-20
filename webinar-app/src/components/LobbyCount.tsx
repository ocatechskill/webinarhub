"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";

interface Props {
  webinarId: string;
  startsAt: string; // ISO
  durationMin: number;
  /** Attendees pass their name to be counted in presence; organizers omit it. */
  trackAs?: string;
}

/**
 * Live lobby headcount via Supabase Realtime presence.
 * Self-gating: only subscribes during the lobby window (15 min before start
 * until end), re-checks every 60s, and unsubscribes on unmount — this keeps
 * us well inside the free-tier realtime message budget.
 */
export default function LobbyCount({ webinarId, startsAt, durationMin, trackAs }: Props) {
  const [count, setCount] = useState<number | null>(null);

  useEffect(() => {
    const start = new Date(startsAt).getTime();
    const end = start + durationMin * 60_000;
    const lobbyOpen = start - 15 * 60_000;

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let ch: any = null;

    function connect() {
      const now = Date.now();
      if (now < lobbyOpen || now > end) {
        if (ch) {
          supabase.removeChannel(ch);
          ch = null;
        }
        setCount(null);
        return;
      }
      if (ch) return; // already subscribed
      ch = supabase.channel(`webinar:${webinarId}:lobby`);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      ch.on("presence", { event: "sync" }, () => {
        setCount(Object.keys(ch.presenceState()).length);
      });
      ch.subscribe(async (status: string) => {
        if (status === "SUBSCRIBED" && trackAs && ch) {
          await ch.track({ name: trackAs });
        }
      });
    }

    connect();
    const tick = setInterval(connect, 60_000);
    return () => {
      clearInterval(tick);
      if (ch) supabase.removeChannel(ch);
    };
  }, [webinarId, startsAt, durationMin, trackAs]);

  if (count === null) return null;

  return (
    <span className="inline-flex items-center gap-2 rounded-full border border-indigo-500/30 bg-indigo-500/10 px-3 py-1 text-sm text-indigo-300">
      <span className="relative flex h-2 w-2">
        <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-indigo-400 opacity-75" />
        <span className="relative inline-flex h-2 w-2 rounded-full bg-indigo-500" />
      </span>
      👥 {count} in the lobby
    </span>
  );
}