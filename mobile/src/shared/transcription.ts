/**
 * Shared Deepgram settings. Deepgram publishes no Nigerian-English locale, so the app uses
 * general English and boosts the vocabulary that accented speech and noisy calls tend to mangle.
 */
export const DEEPGRAM_LANGUAGE = "en";

/** Tool and role words for AI, virtual-assistant and remote-work interviews. Deepgram's cap is 100. */
export const DEEPGRAM_KEYTERMS = [
  "Zapier",
  "Make.com",
  "n8n",
  "HubSpot",
  "Salesforce",
  "Airtable",
  "Notion",
  "Asana",
  "Trello",
  "Calendly",
  "Zoom",
  "Google Workspace",
  "Microsoft 365",
  "Power BI",
  "Tableau",
  "Looker",
  "ChatGPT",
  "Claude",
  "Gemini",
  "Copilot",
  "LLM",
  "large language model",
  "prompt engineering",
  "fine-tuning",
  "CRM",
  "KPI",
  "OKR",
  "SLA",
  "Zendesk",
  "Intercom",
  "Freshdesk",
  "Shopify",
  "Stripe",
  "Paystack",
  "Flutterwave",
  "QuickBooks",
  "Xero",
  "Canva",
  "Loom",
  "Figma",
  "NYSC",
  "Naira",
] as const;

/** Repeats `keyterm` as Deepgram expects; a comma-separated value is read as one literal term. */
export function addDeepgramVocabulary(params: URLSearchParams): void {
  for (const term of DEEPGRAM_KEYTERMS) params.append("keyterm", term);
}
