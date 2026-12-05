/**
 * Instagram lets a business answer only within 24 hours of the client's last message. A draft still
 * waiting for the owner 20 hours in gets one reminder (apiway.notify) — after 24 hours it cannot be sent.
 * Runs only where runsBackgroundWork() (the published app), every 10 minutes.
 */
import { apiway } from "@/apiway-kit/sdk";
import { publishedUrl } from "@/lib/app-url";
import { rows } from "@/lib/bot-core/rows";

import { t } from "./t";

const g = globalThis as unknown as { __draftReminders?: boolean };

export function startDraftReminders(): void {
  if (g.__draftReminders) return;
  g.__draftReminders = true;
  const tick = async () => {
    const due = await rows<{ id: number; question: string; name: string }>(
      `update ai_answers a set reminded_at = now()
       from bot_subscribers s
       where a.status = 'draft' and a.channel = 'instagram' and a.reminded_at is null
         and s.channel = a.channel and s.chat = a.chat
         and s.last_in_at < now() - interval '20 hours' and s.last_in_at > now() - interval '24 hours'
       returning a.id, a.question, s.name`,
    );
    for (const d of due) {
      await apiway
        .notify({ title: t("⏳ Instagram closes the chat with {name} in less than 4 hours", { name: d.name || t("a client") }), text: t("The assistant's draft still waits for you: “{q}”", { q: d.question.slice(0, 200) }), url: `${publishedUrl()}/answers` })
        .catch(() => undefined);
    }
  };
  setInterval(() => void tick().catch((e) => console.error("[ai] reminders:", e)), 10 * 60_000);
}
