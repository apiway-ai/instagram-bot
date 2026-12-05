// The app in one file: names, stages, fields and the switched-on parts. Change it to fit a business.
import type { AppConfig } from "@/lib/app-config";

export const appConfig: AppConfig = {
  "name": "Instagram DM bot",
  "locale": "en",
  "home": "/knowledge",
  "clientNoun": {
    "one": "Client",
    "many": "Clients"
  },
  "dealNoun": {
    "one": "Deal",
    "many": "Deals"
  },
  "currency": "USD",
  "stages": [],
  "fields": [],
  "features": {
    "bot-core": true,
    "ai-responder": true,
    "instagram": true,
    "notifications": true,
    "integrations": false
  },
  "team": "solo",
  "brand": null
};
