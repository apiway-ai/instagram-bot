import { listSubscribers } from "@/lib/bot-core/store";
import { requireViewer } from "@/lib/viewer";

const cell = (v: unknown) => {
  const s = v instanceof Date ? v.toISOString() : String(v ?? "");
  // A leading = + - @ would run as a formula in Excel.
  const safe = /^[=+\-@]/.test(s) ? `'${s}` : s;
  return /[",\n;]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
};

/** The subscribers table as CSV, with the same filters as the page. */
export async function GET(request: Request) {
  await requireViewer();
  const p = new URL(request.url).searchParams;
  const list = await listSubscribers({ q: p.get("q") ?? undefined, status: p.get("status") || undefined, source: p.get("source") || undefined }, 5000);
  const head = ["name", "username", "phone", "email", "source", "status", "channel", "note", "requests", "first_seen", "last_seen"];
  const lines = list.map((s) => [s.name, s.username, s.phone, s.email, s.source, s.status, s.channel, s.note, s.requests, s.first_seen_at, s.last_seen_at].map(cell).join(","));
  return new Response("﻿" + [head.join(","), ...lines].join("\n"), {
    headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": 'attachment; filename="subscribers.csv"' },
  });
}
