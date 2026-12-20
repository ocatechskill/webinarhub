"use client";

import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth";
import { createWebinar, ensureOrg } from "@/lib/store";
import WebinarForm from "@/components/WebinarForm";

export default function NewWebinarPage() {
  const { user, ready } = useAuth();
  const router = useRouter();

  if (!ready || !user) return null;

  return (
    <div className="mx-auto max-w-3xl px-4 py-10">
      <h1 className="mb-6 text-3xl font-bold text-white">Create a webinar</h1>
      <WebinarForm
        submitLabel="Save as draft"
        onSubmit={async (input) => {
          try {
            const org = await ensureOrg();
            const w = await createWebinar({ orgId: org.id, ...input });
            router.push(`/webinars/${w.id}`);
          } catch (e) {
            alert(e instanceof Error ? e.message : "Failed to create webinar.");
          }
        }}
      />
    </div>
  );
}