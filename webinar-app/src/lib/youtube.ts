// YouTube Live helpers — MVP approach (no Google OAuth needed):
// the speaker creates the live stream in YouTube Studio (set to Unlisted),
// the organizer pastes the URL into the webinar settings, and the ticket
// lobby embeds it for verified ticket holders. Upgrade path to full API-driven
// start/stop lives in IMPLEMENTATION_PLAN.md §2.4.

const ID_RE = /^[a-zA-Z0-9_-]{11}$/;

const PATTERNS = [
  /youtube\.com\/watch\?(?:.*&)?v=([a-zA-Z0-9_-]{11})/,
  /youtu\.be\/([a-zA-Z0-9_-]{11})/,
  /youtube\.com\/(?:embed|live|v)\/([a-zA-Z0-9_-]{11})/,
  /youtube\.com\/shorts\/([a-zA-Z0-9_-]{11})/,
];

/** Extract an 11-char video id from a raw id or any common YouTube URL. */
export function parseYouTubeId(input: string): string | null {
  const s = input.trim();
  if (!s) return null;
  if (ID_RE.test(s)) return s;
  for (const p of PATTERNS) {
    const m = s.match(p);
    if (m) return m[1];
  }
  return null;
}

/** Embeddable player URL for the lobby iframe. */
export function youtubeEmbedUrl(videoId: string, autoplay = true): string {
  const params = new URLSearchParams({
    autoplay: autoplay ? "1" : "0",
    rel: "0",
    modestbranding: "1",
  });
  return `https://www.youtube.com/embed/${videoId}?${params.toString()}`;
}