"use client";

import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useAuth } from "@/lib/auth";
import { getWebinar, updateWebinar } from "@/lib/store";
import type { Webinar } from "@/lib/types";
import WebinarForm from "@/components/WebinarForm";

export default function EditWebinarPage() {
  const { user, ready } = useAuth();
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const [webinar, setWebinar] = useState<Webinar | null>(null);

  useEffect(() => {
    if (ready && !user) router.replace("/auth/login");
    if (params.id) setWebinar(getWebinar(params.id) ?? null);
  }, [ready, user, params.id, router]);

  if (!ready || !user) return null;

  if (!webinar) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-20 text-center text-slate-400">
        Webinar not found.{" "}
        <button onClick={() => router.push("/webinars")} className="text-indigo-400 hover:underline">
          Back to dashboard
        </button>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl px-4 py-10">
      <h1 className="mb-6 text-3xl font-bold text-white">Edit webinar</h1>
      <WebinarForm
        initial={webinar}
        submitLabel="Save changes"
        onSubmit={(input) => {
          updateWebinar(webinar.id, input);
          router.push(`/webinars/${webinar.id}`);
        }}
      />
    </div>
  );
}