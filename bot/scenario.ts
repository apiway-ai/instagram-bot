// The bot's scenario, approved by the person in Apiway. The menu, the requests and their steps live
// ONLY here; the engine (lib/bot-core) runs them. Apiway writes this file from the brief — this one is
// the Instagram default until it does. Instagram shows at most 3 buttons and allows no broadcasts.
import { defineScenario } from "@/lib/bot-core/scenario-schema";

export const scenario = defineScenario({
  version: 1,
  channel: "instagram",
  mode: "ai",
  language: "en",
  country: "US",
  tone: "friendly",
  emoji: true,
  greeting: "Hi! I am the assistant of Instagram DM bot. Ask me anything or leave a request — we will get back to you.",
  buttons: [
    { id: "request", label: "📝 Leave a request", kind: "request", request: "callback" },
    { id: "ask", label: "💬 Ask a question", kind: "ask" },
    { id: "human", label: "👤 Talk to a person", kind: "handoff" },
  ],
  requests: [
    {
      id: "callback",
      title: "Call me back",
      steps: [
        { id: "name", type: "text", label: "What is your name?", name: "Name" },
        { id: "phone", type: "phone", label: "Your phone number?", name: "Phone" },
        { id: "what", type: "text", label: "What would you like to ask or order?", name: "Request", required: false },
      ],
      done: "Thank you! We got your request and will contact you soon.",
    },
  ],
  fallback: "I did not quite get that — pick a button below.",
  handoffText: "I have passed your message to the team — a person will answer you here.",
  notify: "both",
  broadcasts: false,
  replyFromNotification: false,
});
