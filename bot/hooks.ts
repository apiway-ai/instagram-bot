// The person's own wishes for the bot — the OWN layer. The engine (lib/bot-core) calls these; the menu
// and the requests stay in bot/scenario.ts. Empty by default: add only what the brief asks for.
import type { BotHooks } from "@/lib/bot-core/hook-types";

export const hooks: BotHooks = {
  // async onRequest(req) { await apiway.apps.call("crm", { method: "POST", path: "/leads", body: req }); },
  // onMessage(msg) { if (/opening hours/i.test(msg.text)) return "We are open 10–19 every day."; },
  // customButtons: { today: async () => `Free slots today: ${await freeSlots()}` },
  // async extraFacts() { return [{ topic: "Schedule", answer: `Free today: ${await freeSlots()}` }]; },
};
