// What the bot knows at the start — filled by Apiway from the brand and the brief. Each row is inserted
// once (by `key`) into the `knowledge` table; after that the owner edits it on “What the bot knows”.
import { defineKnowledge } from "@/lib/ai-responder/assistant-schema";

export const knowledgeSeed = defineKnowledge([]);
