# Architecture — one daily cycle

```
kirana ledger (paper / app)          data/seed.json  ·  data/state.json
        │
        │  20:00 shop time, or POST /api/run?step=cycle
        ▼
┌─────────────────────────────────────────────────────────────────────┐
│ src/agent.js — decision engine                                      │
│   balance · due date (sale + 15 days) · days overdue · reminders     │
│   → none | hold | nudge | firm | escalate, each with a reason        │
└───────┬─────────────────────────┬─────────────────────────┬─────────┘
        │ 1. SAVE                 │ 2. ACTION               │ 3. FOLLOW-UP
        ▼                         ▼                         ▼
┌───────────────────┐   ┌──────────────────────┐   ┌──────────────────────┐
│ Kipps CMS         │   │ Kipps WhatsApp agent │   │ WhatsApp             │
│ contacts + tags   │   │ send-template (Telugu│   │ conversations        │
│ + custom fields   │   │  reminder / English  │   │ (has_user_replied)   │
│                   │   │  owner escalation)   │   │                      │
└───────────────────┘   └──────────────────────┘   └──────────┬───────────┘
        ▲                                                      │
        └──────────── results written back to the contact ◀────┘
```

## What each step does

**1. SAVE (`src/steps.js: syncContacts`)**
Ensures the CRM schema exists (custom fields `Outstanding (INR)`, `Days overdue`, `Reminders sent`,
`Last reminder`, `Ledger status`, `Agent next action`; tags `khata`, `khata-overdue`, `khata-settled`,
`khata-escalated`, `khata-replied`), then upserts each customer by phone number. Nothing is created twice:
the contact id is cached in `data/state.json` and re-checked by phone number.

**2. ACTION (`sendReminders`)**
Recomputes the ledger, asks the decision engine what to do with each customer, and sends the matching
approved template through the Kipps WhatsApp agent. A send that the platform refuses is logged with the
platform's own error and written to the contact, so the shop never believes a message went out when it did
not. Only a successful send increments `Reminders sent` and moves `Last reminder`.

**3. FOLLOW-UP (`followUp`)**
For every customer with at least one reminder, asks the WhatsApp conversations endpoint whether they
replied. A reply sets `hold` and a promise date, and tags the contact `khata-replied`. Silence for three
days moves the customer up the ladder. A settled ledger is tagged `khata-settled` and the agent stops.

## Files

| File | Role |
| --- | --- |
| `src/config.js` | env loading, paths |
| `src/kipps.js` | Kipps.AI API client (contacts, custom fields, tags, WhatsApp agent, conversations) |
| `src/ledger.js` | ledger maths: balance, due date, days overdue, summary, log |
| `src/agent.js` | decision engine and template definitions |
| `src/steps.js` | the three automated steps and the full cycle |
| `src/server.js` | dashboard + `POST /api/run` + optional daily scheduler |
| `src/cli.js` | run any step from the terminal |
| `public/index.html` | dashboard UI |
| `data/seed.json` | demo shop ledger |
