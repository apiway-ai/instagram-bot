/**
 * A reply that asks the client for a phone or a name, or sends them to "the form", in the languages the kit
 * speaks. Pure. The form case: the AI wrote «please fill out this form» without starting it, and in Instagram
 * on a computer there are no buttons under a reply — the client had no way to order (2026-11-27).
 */
export function asksForContacts(text: string): boolean {
  return /\b(phone|contact details|your name|the form|this form|order form|request form|fill (it )?out|fill in)\b|телефон|контактные данные|ваше имя|как вас зовут|форм[уаеы]|заполните|teléfono|téléphone|telefon|telefone|formulario|formulaire|formular/iu.test(text);
}

/**
 * A client message that plainly says they want to order, buy or book — the bot then opens the order form itself.
 * Only clear intent («I'd like to order one», «can I buy», «хочу заказать»), not a question about an order
 * («how long does an order take?»). Pure.
 */
export function wantsToOrder(text: string): boolean {
  return /\b(i'?d like to|i would like to|i want to|i'?d love to|can i|could i|let me|i'?m ready to|ready to)\s+(order|buy|purchase|book)\b|\b(place|make) an order\b|^\s*(order|buy|book)\b|хочу\s+(заказать|купить|оформить|записаться)|(можно|могу)\s+(заказать|купить|записаться)|оформить\s+заказ|\b(quiero|quisiera)\s+(pedir|comprar|reservar)|\bje (voudrais|veux) (commander|acheter|réserver)|\bich (möchte|will) (bestellen|kaufen|buchen)/iu.test(text);
}
