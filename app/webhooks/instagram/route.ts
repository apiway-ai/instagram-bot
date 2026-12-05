import { apiway } from "@/apiway-kit/sdk";
import { handleIncoming } from "@/lib/bot-core/runtime";

/** What Apiway posts to /webhooks/instagram for each Direct message. */
type InboundDm = {
  event: "message";
  from: { id: string; username: string };
  mid: string;
  text: string;
  attachments: { type: string; url: string }[];
  /** A button the bot sent came back (its `payload`), or null. */
  payload: string | null;
  at: string;
};

/**
 * Apiway delivers Instagram Direct messages here (open path — no sign-in); the header proves it is
 * Apiway. The app has no Meta app of its own: replies go back through apiway.instagram.send (lib/bot-core/deliver.ts).
 */
export async function POST(request: Request) {
  if (!apiway.fromApiway(request, "instagram")) return new Response("forbidden", { status: 403 });
  const dm = (await request.json().catch(() => null)) as InboundDm | null;
  if (!dm?.from?.id) return new Response("bad request", { status: 400 });
  const photo = dm.attachments?.find((a) => a.type === "image")?.url;
  // Answer Apiway at once; the reply goes out in the background.
  void handleIncoming({
    channel: "instagram",
    chat: dm.from.id,
    input: { text: dm.text || undefined, data: dm.payload ?? undefined, photo },
    from: { name: dm.from.username, username: dm.from.username, language: "" },
  }).catch((e) => apiway.reportError(e, { path: "/webhooks/instagram" }));
  return new Response("ok");
}
