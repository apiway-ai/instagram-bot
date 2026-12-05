// The assistant, filled by Apiway from the brief. The owner changes it on the “How the assistant
// behaves” tab (saved over these defaults). The rules it follows live in lib/ai-responder — not here.
import { defineAssistant } from "@/lib/ai-responder/assistant-schema";

export const assistant = defineAssistant({
  name: "",
  company: "Instagram DM bot",
  about: "",
  tone: "friendly",
  emoji: false,
  voiceSamples: [],
  answerMode: "auto",
  autoTopics: [],
  handoff: { who: "a person from our team", how: "will answer you here" },
  instructions: "",
  dailyLimit: 200,
});
