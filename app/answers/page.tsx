import { pageTitle } from "@/apiway-kit/design-system";
import { Shell } from "@/components/Shell";
import { AnswersScreen, type DraftView, type FeedView, type HandoffView } from "@/components/ai-responder/AnswersScreen";
import { autonomySuggestions } from "@/lib/ai-responder/check";
import { draftOutcomes, getAssistant, type Answer, type Handoff } from "@/lib/ai-responder/store";
import { t } from "@/lib/ai-responder/t";
import { rows } from "@/lib/bot-core/rows";
import { dateText } from "@/lib/i18n";

type Who = { sub_id: number | null; sub_name: string | null; last_in_at: string | null };

const whoOf = (r: Who) => r.sub_name || t("A client");

export default async function AnswersPage() {
  const join = "left join bot_subscribers s on s.channel = x.channel and s.chat = x.chat";
  const [drafts, feed, handoffs, outcomes, assistant] = await Promise.all([
    rows<Answer & Who>(`select x.*, s.id as sub_id, s.name as sub_name, s.last_in_at from ai_answers x ${join} where x.status = 'draft' order by x.id desc limit 100`),
    rows<Answer & Who>(`select x.*, s.id as sub_id, s.name as sub_name, s.last_in_at from ai_answers x ${join} where x.status in ('sent', 'approved', 'edited') order by x.id desc limit 100`),
    rows<Handoff & Who>(`select x.*, s.id as sub_id, s.name as sub_name, s.last_in_at from handoffs x ${join} where x.status = 'open' order by x.id desc limit 100`),
    draftOutcomes(),
    getAssistant(),
  ]);
  const offers = autonomySuggestions(outcomes).filter((o) => !assistant.autoTopics.includes(o.topic));
  const closes = (r: Answer & Who) => (r.channel === "instagram" && r.last_in_at ? dateText(new Date(new Date(r.last_in_at).getTime() + 24 * 3600_000), true) : null);
  const d: DraftView[] = drafts.map((r) => ({ id: r.id, question: r.question, reply: r.reply, reason: r.reason, detail: r.detail, topic: r.topic, who: whoOf(r), subscriberId: r.sub_id, closesAt: closes(r), when: dateText(r.created_at, true) }));
  const f: FeedView[] = feed.map((r) => ({ id: r.id, question: r.question, reply: r.reply, topic: r.topic, rating: r.rating, status: r.status, who: whoOf(r), when: dateText(r.created_at, true) }));
  const h: HandoffView[] = handoffs.map((r) => ({ id: r.id, question: r.question, who: whoOf(r), subscriberId: r.sub_id, when: dateText(r.created_at, true) }));
  return (
    <Shell active="answers">
      <h1 className={pageTitle}>{t("AI answers")}</h1>
      <AnswersScreen drafts={d} feed={f} handoffs={h} offers={offers} />
    </Shell>
  );
}
