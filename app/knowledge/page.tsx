import { pageTitle } from "@/apiway-kit/design-system";
import { scenario } from "@/bot/scenario";
import { Shell } from "@/components/Shell";
import { KnowledgeScreen } from "@/components/ai-responder/KnowledgeScreen";
import { listFacts } from "@/lib/ai-responder/store";
import { t } from "@/lib/ai-responder/t";

/** The bot's first tab: what it knows and answers from. */
export default async function KnowledgePage() {
  const all = await listFacts("all");
  return (
    <Shell active="knowledge">
      <h1 className={pageTitle}>{t("What the bot knows")}</h1>
      {scenario.mode === "classic" ? (
        <p className="mb-3 text-pretty text-[12px] text-app-ink-muted">{t("The bot answers from its menu now. These facts are used when you switch the assistant on.")}</p>
      ) : null}
      <KnowledgeScreen facts={all.filter((f) => f.status === "active")} learned={all.filter((f) => f.status === "proposed")} />
    </Shell>
  );
}
