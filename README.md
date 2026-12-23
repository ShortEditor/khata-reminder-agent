# Khata Reminder — a WhatsApp credit-reminder agent for small shops

Built for the **Kipps.AI Agentic AI Hackathon, Season 2** (dual-channel: Kipps CMS + WhatsApp agent).

A kirana store or small shop runs its khata on paper: who owes what, since when. Chasing that money is
awkward and easy to postpone. The shopkeeper has to remember who is overdue, decide how firmly to ask,
send the message, and notice who replied. Most people skip it until the amount is too big to be polite about.

Khata Reminder runs that loop for them. It reads the shop's ledger, decides per customer whether to stay
quiet, nudge, push harder, or escalate to the owner, sends the reminder on WhatsApp through a Kipps
WhatsApp agent, and follows up on replies. Every decision and outcome is mirrored into Kipps CMS contacts
as tags and custom fields, so the shop has one place to see who was contacted and what happened.

## The three automated steps

| Step | What happens | Kipps.AI surface |
| --- | --- | --- |
| **1. SAVE** | Upserts every customer into the CRM with the live ledger: outstanding amount, days overdue, reminders sent, last reminder, ledger status and the agent's next action, plus tags (`khata`, `khata-overdue`, `khata-settled`, `khata-escalated`, `khata-replied`). Missing custom fields and tags are created on first run. | CMS → Contacts, Custom Fields, Tags |
| **2. ACTION** | The decision engine picks an action per customer and the reminder goes out through the Kipps WhatsApp agent as an approved template in Telugu (with English escalation to the owner). Every send, and every blocked send, is written back to the contact and to the activity log. | WhatsApp agent (`send-template`) |
| **3. FOLLOW-UP** | Checks whether the customer replied, holds the ladder when they promised a date, closes the ledger when they paid, and escalates customers who stay silent. | WhatsApp conversations + CMS contacts |

A run of all three is one "daily cycle": `POST /api/run?step=cycle` (or `npm run cycle`). The dashboard
also has a button per step.

## Decision logic

| Condition | Action | Who receives it |
| --- | --- | --- |
| Balance is 0 | `none` — ledger closed, tagged `khata-settled` | nobody |
| Not past the 15-day credit window | `none` | nobody |
| 1–7 days overdue, no reminder yet | `nudge` (Telugu, polite) | the customer |
| 1–7 days overdue, already nudged | `none` — do not nag | nobody |
| 8–14 days overdue | `firm` (Telugu, second stage) | the customer |
| 15+ days overdue, or 2 reminders ignored | `escalate` — the shop owner takes over | the owner |
| Customer replied and promised a date | `hold` until that date | nobody |

Every decision carries its reason, which is shown in the dashboard and written to the contact's
`Agent next action` field. The agent never sends without a rule that says it should.

## How Kipps.AI is used

All calls are made from `src/kipps.js` against `https://backend.kipps.ai` with an API key
(`Authorization: Api-Key <key>`), created in **app.kipps.ai → Developers**.

| Endpoint | Used for |
| --- | --- |
| `GET/POST /api/v1/contacts/contacts/`, `PATCH /api/v1/contacts/contacts/{id}/` | Step 1: upsert customers, write ledger fields and tags |
| `GET/POST /api/v1/contacts/custom-fields/`, `GET/POST /api/v1/contacts/tags/` | Step 1: create the ledger schema on first run |
| `POST /integrations/whatsapp-agent/send-template/` | Step 2: send the reminder template through the WhatsApp agent |
| `GET /integrations/whatsapp-conversation-by-number/` | Step 3: check whether the customer replied |
| `GET /integrations/whatsapp-user/`, `GET /integrations/get-whatsapp-templates/` | Health checks for the sender number and approved templates |

WhatsApp templates used (created and approved in the Kipps / Meta console):

| Template | Language | Variables |
| --- | --- | --- |
| `khata_nudge_te` | Telugu | `customer_name`, `shop_name`, `amount`, `due_date` |
| `khata_firm_te` | Telugu | `customer_name`, `shop_name`, `amount`, `days_overdue` |
| `khata_owner_escalation` | English | `owner_name`, `customer_name`, `amount`, `days_overdue`, `phone` |

## Architecture

```
 shop ledger (data/seed.json, data/state.json)
        │
        ▼
 ┌──────────────────┐     1. SAVE       ┌─────────────────────────┐
 │  decision engine │ ────────────────▶ │ Kipps CMS: contacts,    │
 │  src/agent.js    │                   │ tags, custom fields     │
 └────────┬─────────┘                   └─────────────────────────┘
          │ 2. ACTION
          ▼
 ┌──────────────────────────┐           ┌─────────────────────────┐
 │ Kipps WhatsApp agent      │ ────────▶ │ customer / shop owner   │
 │ send-template (Telugu)    │           │ on WhatsApp             │
 └────────┬─────────────────┘           └─────────────────────────┘
          │ 3. FOLLOW-UP
          ▼
 ┌──────────────────────────┐
 │ conversations + replies   │ ──▶ hold / escalate / close ledger
 └──────────────────────────┘
```

![Khata Reminder architecture](docs/architecture.png)

See [`docs/architecture.md`](docs/architecture.md) for the sequence of a single daily cycle.

The agent's dashboard, after one daily cycle:

![Dashboard](docs/shot-after.png)

And the same run inside Kipps CMS, where the API created the contacts with their tags:

![Kipps contacts](docs/kipps-contacts.png)

## Running it

```bash
git clone <this repo>
cd khata-reminder-agent
cp .env.example .env          # add your Kipps API key
npm start                     # http://localhost:3000
```

No dependencies: Node 18+ and the built-in `fetch`. The dashboard is server-rendered HTML with a small
fetch loop, so there is nothing to build.

Environment (`.env`):

| Variable | Meaning |
| --- | --- |
| `KIPPS_API_KEY` | API key from app.kipps.ai → Developers |
| `KIPPS_WHATSAPP_AGENT_UUID` | WhatsApp agent UUID from the Kipps console |
| `KIPPS_WHATSAPP_NUMBER` | The connected WhatsApp sender number |
| `SHOP_OWNER_PHONE` | Where escalations go (the shop owner's WhatsApp) |
| `SCHEDULE=1`, `SHOP_REMINDER_HOUR=20` | Optional: run the daily cycle at 8pm shop time |

CLI: `npm run sync`, `npm run remind`, `npm run followup`, `npm run cycle`.

## Demo data

`data/seed.json` is a small kirana store with five customers: one settled, one not due yet, one first-time
nudge, one second-stage reminder, and one that has ignored two reminders and is escalated to the owner.
Phone numbers are placeholders (`+9190000000xx`).

## Status

Verified against the live Kipps API on 23 December 2026:

- **Step 1 (SAVE) works end to end.** All five customers appear in Kipps CMS → Contacts with their tags and
  ledger custom fields, written by the API.
- **Step 2 (ACTION) is wired and runs**, but delivery is blocked at the platform: this Kipps organisation has
  **no WhatsApp number connected**, so `send-template` returns
  `402 {"error":"Insufficient credits to send template messages."}` and
  `GET /integrations/whatsapp-user/` returns `[]`. The block is recorded per customer in the dashboard and on
  the contact record. Connecting a number goes through Meta's embedded signup (Integrations → WhatsApp
  Business → plan → Connect), after which Meta reviews the display name (24–72h) and templates must be
  approved. The code needs no change once that is done: set `KIPPS_WHATSAPP_AGENT_UUID` and
  `KIPPS_WHATSAPP_NUMBER`.
- **Step 3 (FOLLOW-UP) works** on the conversation endpoint and correctly reports that there are no
  conversations while no number is connected.

Kipps support, asked about the block on 23 December, replied that a voice agent can be used instead of the
WhatsApp agent. The same three steps would run through a Kipps voice agent with the CMS half unchanged; a
voice agent needs its own phone integration, which this organisation does not have yet either.

## Telugu support

The shop-facing text is Telugu: reminder templates (`khata_nudge_te`, `khata_firm_te`) take Telugu variable
values, and the dashboard keeps customer names in Telugu where the shop enters them. Escalation to the owner
is English so it can be skimmed.

## Track

Sales — payment follow-up and collections for a shop's existing customers.
