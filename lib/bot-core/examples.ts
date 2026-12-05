/**
 * Example rows (is_example = true) so a fresh app's pages are not empty: two clients, their messages,
 * two requests, an ad link. Added once, on the first start of an empty app; Apiway offers to delete
 * them at the first publish ("remove the examples"). Never facts — the assistant would answer from them.
 */
import { scenario } from "@/bot/scenario";

import { row, rows } from "./rows";
import { getSetting, setSetting } from "./store";

export async function seedExamples(): Promise<void> {
  if (await getSetting("bot_examples")) return;
  await setSetting("bot_examples", true);
  if (await row("select 1 as x from bot_subscribers limit 1")) return;
  const ru = scenario.language === "ru";
  const ch = scenario.channel;
  const people = ru
    ? [
        { chat: "example-1", name: "Анна Смирнова", username: "anna_example", phone: "+79161234567", source: "instagram_ads", said: ["Здравствуйте! Сколько стоит консультация?", "Оставлю заявку"], request: "Перезвоните после 18:00" },
        { chat: "example-2", name: "Игорь", username: "", phone: "+79031112233", source: "", said: ["Добрый день, вы работаете в субботу?"], request: "" },
      ]
    : [
        { chat: "example-1", name: "Anna Smith", username: "anna_example", phone: "+12025550143", source: "instagram_ads", said: ["Hi! How much is a consultation?", "I'll leave a request"], request: "Call me after 6 pm" },
        { chat: "example-2", name: "Mark", username: "", phone: "+12025550188", source: "", said: ["Hello, are you open on Saturday?"], request: "" },
      ];
  for (const p of people) {
    await rows(
      `insert into bot_subscribers (channel, chat, name, username, phone, source, last_in_at, is_example) values ($1, $2, $3, $4, $5, $6, now(), true) on conflict do nothing`,
      [ch, p.chat, p.name, p.username, p.phone, p.source],
    );
    for (const text of p.said) {
      await rows("insert into bot_messages (channel, chat, from_name, direction, text, is_example) values ($1, $2, $3, 'in', $4, true)", [ch, p.chat, p.name, text]);
    }
    await rows("insert into bot_messages (channel, chat, from_name, direction, text, is_example) values ($1, $2, '', 'out', $3, true)", [ch, p.chat, scenario.greeting]);
  }
  const req = scenario.requests[0];
  if (req) {
    const [a, b] = people;
    await rows(
      `insert into bot_requests (channel, chat, kind, title, name, phone, text, fields, source, status, is_example)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'new', true), ($1, $10, $3, $4, $11, $12, '', $13, '', 'in_progress', true)`,
      [
        ch, a.chat, req.id, req.title, a.name, a.phone, a.request,
        JSON.stringify({ phone: { name: ru ? "Телефон" : "Phone", type: "phone", value: a.phone, display: a.phone }, note: { name: ru ? "Комментарий" : "Comment", type: "text", value: a.request, display: a.request } }),
        a.source, b.chat, b.name, b.phone,
        JSON.stringify({ phone: { name: ru ? "Телефон" : "Phone", type: "phone", value: b.phone, display: b.phone } }),
      ],
    );
  }
  if (ch === "telegram") await rows("insert into bot_links (label, is_example) values ('instagram_ads', true) on conflict do nothing");
}
