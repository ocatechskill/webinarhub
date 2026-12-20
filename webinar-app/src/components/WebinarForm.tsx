"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { parseYouTubeId } from "@/lib/youtube";
import { uploadCover } from "@/lib/storage";
import type { Speaker, TicketType, Webinar } from "@/lib/types";
import { uidSafe } from "@/lib/ids";

interface Props {
  initial?: Webinar;
  orgId?: string;
  onSubmit: (input: {
    title: string;
    description: string;
    startsAt: string;
    durationMin: number;
    speakers: Speaker[];
    ticketTypes: TicketType[];
    youtubeVideoId: string | null;
    coverImage: string | null;
  }) => void | Promise<void>;
  submitLabel: string;
}

export default function WebinarForm({ initial, orgId, onSubmit, submitLabel }: Props) {
  const router = useRouter();
  const [title, setTitle] = useState(initial?.title ?? "");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [startsAt, setStartsAt] = useState(
    initial ? initial.startsAt.slice(0, 16) : ""
  );
  const [durationMin, setDurationMin] = useState(initial?.durationMin ?? 60);
  const [speakers, setSpeakers] = useState<Speaker[]>(initial?.speakers ?? []);
  const [ticketTypes, setTicketTypes] = useState<TicketType[]>(
    initial?.ticketTypes ?? [
      { id: uidSafe(), name: "General Admission", price: 0, capacity: 500, sold: 0 },
    ]
  );
  const [youtubeUrl, setYoutubeUrl] = useState(
    initial?.youtubeVideoId ? `https://youtu.be/${initial.youtubeVideoId}` : ""
  );
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [coverPreview, setCoverPreview] = useState<string | null>(initial?.coverImage ?? null);
  const [coverError, setCoverError] = useState<string | null>(null);

  function addSpeaker() {
    setSpeakers((s) => [...s, { id: uidSafe(), name: "", title: "", bio: "" }]);
  }
  function updateSpeaker(id: string, patch: Partial<Speaker>) {
    setSpeakers((s) => s.map((sp) => (sp.id === id ? { ...sp, ...patch } : sp)));
  }
  function removeSpeaker(id: string) {
    setSpeakers((s) => s.filter((sp) => sp.id !== id));
  }

  function addTicketType() {
    setTicketTypes((t) => [
      ...t,
      { id: uidSafe(), name: "Ticket", price: 0, capacity: 100, sold: 0 },
    ]);
  }
  function updateTicketType(id: string, patch: Partial<TicketType>) {
    setTicketTypes((t) => t.map((tt) => (tt.id === id ? { ...tt, ...patch } : tt)));
  }
  function removeTicketType(id: string) {
    setTicketTypes((t) => t.filter((tt) => tt.id !== id));
  }

  function pickCover(file: File | null) {
    setCoverError(null);
    if (!file) {
      setCoverFile(null);
      return;
    }
    if (!file.type.startsWith("image/")) {
      setCoverError("Cover must be an image (PNG/JPG/WebP).");
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setCoverError(`Cover must be under 2MB (got ${(file.size / 1024 / 1024).toFixed(1)}MB).`);
      return;
    }
    setCoverFile(file);
    setCoverPreview(URL.createObjectURL(file));
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    let youtubeVideoId: string | null = null;
    if (youtubeUrl.trim()) {
      youtubeVideoId = parseYouTubeId(youtubeUrl);
      if (!youtubeVideoId) {
        alert("Couldn't read a YouTube video id from that URL. Paste the full link from YouTube Studio.");
        return;
      }
    }

    // Upload a new cover if one was picked (storage bucket: covers)
    let coverImage: string | null = initial?.coverImage ?? null;
    if (coverFile) {
      if (!orgId) {
        alert("Cover upload needs an organization — try again in a moment.");
        return;
      }
      try {
        coverImage = await uploadCover(orgId, coverFile);
      } catch (err) {
        alert(err instanceof Error ? err.message : "Cover upload failed.");
        return;
      }
    }

    await onSubmit({
      title: title.trim(),
      description: description.trim(),
      startsAt: new Date(startsAt).toISOString(),
      durationMin,
      speakers: speakers.filter((s) => s.name.trim()),
      ticketTypes,
      youtubeVideoId,
      coverImage,
    });
  }

  const inputCls =
    "w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-white outline-none focus:border-indigo-500";

  return (
    <form onSubmit={submit} className="space-y-8">
      {/* Details */}
      <section className="rounded-xl border border-slate-800 bg-slate-900 p-6">
        <h2 className="mb-4 font-semibold text-white">1 · Details</h2>
        <div className="space-y-4">
          <div>
            <label className="mb-1 block text-sm text-slate-300">Title</label>
            <input required value={title} onChange={(e) => setTitle(e.target.value)} className={inputCls} placeholder="My awesome webinar" />
          </div>
          <div>
            <label className="mb-1 block text-sm text-slate-300">Description</label>
            <textarea required rows={4} value={description} onChange={(e) => setDescription(e.target.value)} className={inputCls} placeholder="What will attendees learn?" />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-sm text-slate-300">Starts at</label>
              <input required type="datetime-local" value={startsAt} onChange={(e) => setStartsAt(e.target.value)} className={inputCls} />
            </div>
            <div>
              <label className="mb-1 block text-sm text-slate-300">Duration (minutes)</label>
              <input required type="number" min={15} max={720} value={durationMin} onChange={(e) => setDurationMin(Number(e.target.value))} className={inputCls} />
            </div>
          </div>

          {/* Cover image */}
          <div>
            <label className="mb-1 block text-sm text-slate-300">Cover image (optional)</label>
            <div className="flex flex-wrap items-center gap-4">
              {coverPreview ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={coverPreview}
                  alt="Cover preview"
                  className="h-24 w-44 rounded-lg border border-slate-700 object-cover"
                />
              ) : (
                <div className="grid h-24 w-44 place-items-center rounded-lg border border-dashed border-slate-700 text-xs text-slate-600">
                  No cover
                </div>
              )}
              <div className="space-y-2">
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => pickCover(e.target.files?.[0] ?? null)}
                  className="block text-sm text-slate-400 file:mr-3 file:rounded-md file:border-0 file:bg-slate-800 file:px-3 file:py-1.5 file:text-sm file:text-slate-200 hover:file:bg-slate-700"
                />
                {coverPreview && (
                  <button
                    type="button"
                    onClick={() => {
                      setCoverFile(null);
                      setCoverPreview(null);
                      setCoverError(null);
                    }}
                    className="block text-xs text-rose-400 hover:underline"
                  >
                    Remove cover
                  </button>
                )}
                <p className="text-xs text-slate-600">PNG/JPG/WebP up to 2MB · shown on the public page and landing cards.</p>
              </div>
            </div>
            {coverError && <p className="mt-2 text-sm text-rose-400">{coverError}</p>}
          </div>
        </div>
      </section>

      {/* Speakers */}
      <section className="rounded-xl border border-slate-800 bg-slate-900 p-6">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="font-semibold text-white">2 · Speakers</h2>
          <button type="button" onClick={addSpeaker} className="rounded-md border border-slate-700 px-3 py-1.5 text-sm text-slate-300 hover:bg-slate-800">
            + Add speaker
          </button>
        </div>
        {speakers.length === 0 && (
          <p className="text-sm text-slate-500">No speakers yet — optional for now.</p>
        )}
        <div className="space-y-4">
          {speakers.map((sp, i) => (
            <div key={sp.id} className="rounded-lg border border-slate-800 bg-slate-950 p-4">
              <div className="mb-3 flex items-center justify-between">
                <span className="text-sm font-medium text-slate-400">Speaker {i + 1}</span>
                <button type="button" onClick={() => removeSpeaker(sp.id)} className="text-sm text-rose-400 hover:underline">
                  Remove
                </button>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <input placeholder="Full name" value={sp.name} onChange={(e) => updateSpeaker(sp.id, { name: e.target.value })} className={inputCls} />
                <input placeholder="Title (e.g. Engineer at Acme)" value={sp.title} onChange={(e) => updateSpeaker(sp.id, { title: e.target.value })} className={inputCls} />
                <textarea rows={2} placeholder="Short bio" value={sp.bio} onChange={(e) => updateSpeaker(sp.id, { bio: e.target.value })} className={`${inputCls} sm:col-span-2`} />
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Tickets */}
      <section className="rounded-xl border border-slate-800 bg-slate-900 p-6">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="font-semibold text-white">3 · Ticket types</h2>
          <button type="button" onClick={addTicketType} className="rounded-md border border-slate-700 px-3 py-1.5 text-sm text-slate-300 hover:bg-slate-800">
            + Add ticket type
          </button>
        </div>
        <div className="space-y-3">
          {ticketTypes.map((tt) => (
            <div key={tt.id} className="grid items-end gap-3 rounded-lg border border-slate-800 bg-slate-950 p-4 sm:grid-cols-[1fr_120px_120px_auto]">
              <div>
                <label className="mb-1 block text-xs text-slate-500">Name</label>
                <input value={tt.name} onChange={(e) => updateTicketType(tt.id, { name: e.target.value })} className={inputCls} />
              </div>
              <div>
                <label className="mb-1 block text-xs text-slate-500">Price (₦)</label>
                <input type="number" min={0} step="1" value={tt.price} onChange={(e) => updateTicketType(tt.id, { price: Number(e.target.value) })} className={inputCls} />
              </div>
              <div>
                <label className="mb-1 block text-xs text-slate-500">Capacity</label>
                <input type="number" min={1} value={tt.capacity} onChange={(e) => updateTicketType(tt.id, { capacity: Number(e.target.value) })} className={inputCls} />
              </div>
              <button type="button" onClick={() => removeTicketType(tt.id)} className="pb-2 text-sm text-rose-400 hover:underline">
                Remove
              </button>
            </div>
          ))}
        </div>
        <p className="mt-3 text-xs text-slate-500">
          Price ₦0 = free ticket claimed instantly. Paid types go through Paystack checkout (card, bank
          transfer, USSD, Apple/Google Pay). Paystack fee (1.5% + ₦100, capped ₦2,000) is deducted at
          settlement — prices are in Naira.
        </p>
      </section>

      {/* Streaming */}
      <section className="rounded-xl border border-slate-800 bg-slate-900 p-6">
        <h2 className="mb-1 font-semibold text-white">4 · Streaming <span className="text-sm font-normal text-slate-500">(optional)</span></h2>
        <p className="mb-4 text-sm text-slate-500">
          Create your live stream in <a href="https://studio.youtube.com" target="_blank" rel="noreferrer" className="text-indigo-400 hover:underline">YouTube Studio</a> (set visibility to <strong>Unlisted</strong>), then paste the link here. Ticket holders will see it embedded in their lobby — the link alone gets nobody in.
        </p>
        <input
          value={youtubeUrl}
          onChange={(e) => setYoutubeUrl(e.target.value)}
          className={inputCls}
          placeholder="https://youtu.be/xxxxxxxxxxx or https://www.youtube.com/live/…"
        />
        {youtubeUrl.trim() && parseYouTubeId(youtubeUrl) && (
          <p className="mt-2 text-xs text-emerald-400">
            ✓ Video id detected: <code className="font-mono">{parseYouTubeId(youtubeUrl)}</code>
          </p>
        )}
      </section>

      <div className="flex justify-end gap-3">
        <button type="button" onClick={() => router.back()} className="rounded-lg border border-slate-700 px-5 py-2.5 text-slate-300 hover:bg-slate-800">
          Cancel
        </button>
        <button type="submit" className="rounded-lg bg-indigo-600 px-5 py-2.5 font-medium text-white hover:bg-indigo-500">
          {submitLabel}
        </button>
      </div>
    </form>
  );
}