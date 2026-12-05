import { pageTitle } from "@/apiway-kit/design-system";
import { Shell } from "@/components/Shell";
import { AssistantForm } from "@/components/ai-responder/AssistantForm";
import { answersToday, getAssistant } from "@/lib/ai-responder/store";
import { t } from "@/lib/ai-responder/t";

export default async function AssistantPage() {
  const [assistant, used] = await Promise.all([getAssistant(), answersToday()]);
  return (
    <Shell active="assistant">
      <h1 className={pageTitle}>{t("How the assistant behaves")}</h1>
      <AssistantForm initial={assistant} usedToday={used} />
    </Shell>
  );
}
