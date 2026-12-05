/**
 * Filling what the bot knows from the owner's own material: their website page or a price list file.
 * Apiway's AI (paid in the owner's credits) pulls facts out; only what is written in the source.
 */
import { z } from "zod";

import { apiway } from "@/apiway-kit/sdk";

import { rows } from "@/lib/bot-core/rows";

import { replaceFacts } from "./store";

const FactsSchema = z.array(z.object({ topic: z.string().trim().min(1).max(60), question: z.string().trim().max(300).default(""), answer: z.string().trim().min(1).max(2000) })).max(60);

async function extract(text: string, what: string): Promise<{ topic: string; question: string; answer: string }[]> {
  const prompt =
    `From the ${what} below, list the facts a chat assistant of this business needs to answer clients: prices (each service with its exact price and unit), ` +
    "opening hours, address, contacts, delivery, how to book, conditions, frequent questions. Only facts written in the text — never add, round or guess a number. " +
    'Answer ONLY with a JSON array of at most 40 objects {"topic": string, "question": string, "answer": string} in the language of the text; ' +
    'topic is a short group like "Prices", "Hours", "Delivery"; question is how a client would ask; answer is the fact itself, complete.\n\n<<<SOURCE\n' +
    text.replaceAll(">>>", "›››").slice(0, 14_000) +
    "\n>>>";
  const raw = await apiway.ai.text({ prompt, maxTokens: 3000 });
  const json = raw.slice(raw.indexOf("["), raw.lastIndexOf("]") + 1);
  try {
    return FactsSchema.parse(JSON.parse(json));
  } catch {
    throw new Error("Could not read the answer — try again.");
  }
}

/** The visible text of a public page (no scripts, no styles), cut to what a prompt can take. */
async function pageText(url: string): Promise<string> {
  const res = await fetch(url, { redirect: "follow", signal: AbortSignal.timeout(10_000), headers: { "user-agent": "ApiwayBot/1.0" } });
  if (!res.ok) throw new Error(`The site answered ${res.status}.`);
  const html = (await res.text()).slice(0, 1_000_000);
  return html
    .replace(/<(script|style|noscript|svg)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
}

/** "Refresh from my website": replaces the facts taken from that page with a fresh read. */
export async function importFromSite(url: string): Promise<number> {
  if (!/^https?:\/\/[^\s/]+\.[^\s]+$/i.test(url)) throw new Error("Give the full address of your website, like https://example.com");
  // The app fetches what the owner typed; never a private address of the server's own network.
  const host = new URL(url).hostname;
  if (/^(localhost|127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|\[?::1|0\.)/i.test(host) || !host.includes(".")) throw new Error("Give the address of your public website.");
  const text = await pageText(url);
  if (text.length < 40) throw new Error("There is almost no text on this page.");
  return replaceFacts("site", url, await extract(text, "web page text"));
}

/** "Upload a price list": a text, CSV or Markdown file (or pasted text) → facts marked with its name. */
export async function importFile(name: string, mime: string, text: string): Promise<number> {
  const clean = text.replace(/\u0000/g, "").trim();
  if (clean.length < 20) throw new Error("There is almost no text in this file.");
  const facts = await extract(clean, "price list / document");
  const n = await replaceFacts("file", name, facts);
  await rows("insert into knowledge_files (name, mime, size, text, facts) values ($1, $2, $3, $4, $5)", [name.slice(0, 200), mime.slice(0, 100), clean.length, clean.slice(0, 200_000), n]);
  return n;
}
