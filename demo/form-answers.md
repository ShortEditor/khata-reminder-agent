# Kipps.AI Season 2 submission — draft answers

Form: https://forms.gle/evkAvZajzZC7c4UFA
Repo: https://github.com/ShortEditor/khata-reminder-agent
Video: demo/khata-reminder-demo.mp4 (3:22, needs a YouTube unlisted upload for the form's YouTube field)

## College Name and branch
Government Polytechnic Dharmavaram, Computer Engineering (CME) — TO CONFIRM with Ganesh

## Current Semester
Final year, 6th semester (industrial training) — TO CONFIRM with Ganesh

## Problem
Small kirana shops run credit on paper. The shopkeeper has to remember who owes what and since when,
decide how firmly to ask, send the message, and notice who replied, so chasing the money gets postponed
until it is awkward. Khata Reminder turns that into an automated evening cycle: the shop's ledger is saved
into Kipps CMS contacts, an agent decides per customer whether to stay quiet, nudge, send a firmer reminder
or escalate to the shop owner, sends it on WhatsApp through the Kipps WhatsApp agent, and follows up on
replies. Settled ledgers close themselves, promises are held until the promised date, and customers who
ignore two reminders stop being chased by the bot and go to the owner instead.

## How you used Kipps.AI to solve the problem
Kipps CMS (Contacts) is the system of record. Every customer is upserted through
POST/PATCH /api/v1/contacts/contacts/ with tags (khata, khata-overdue, khata-escalated, khata-settled,
khata-replied) and custom fields (Outstanding (INR), Days overdue, Reminders sent, Last reminder,
Ledger status, Agent next action). The custom fields and tags are created on first run through
/api/v1/contacts/custom-fields/ and /api/v1/contacts/tags/, so a new shop gets its schema automatically.

The WhatsApp agent does the sending: POST /integrations/whatsapp-agent/send-template/ with approved
templates — khata_nudge_te and khata_firm_te in Telugu for customers, khata_owner_escalation in English
for the shop owner.

Follow-up uses GET /integrations/whatsapp-conversation-by-number/ to see who replied, then writes the
result back onto the same contact, so the CRM always shows who was contacted, when, and what happened next.

One run is therefore three automated steps: SAVE into the CMS, ACTION through the WhatsApp agent,
FOLLOW-UP on replies and escalation.

Honest status: this Kipps organisation has no WhatsApp number connected yet, so send-template currently
returns 402 and the agent records that refusal per customer in the dashboard and on the contact rather
than claiming delivery. The CMS half runs end to end against the live API today; connecting a number and
approving the templates makes the same send call deliver the Telugu reminders with no code change.

## YouTube Video link
PENDING: upload demo/khata-reminder-demo.mp4 as unlisted to the "short editor 2.1" channel, then paste the link.

## Public Github Repo link
https://github.com/ShortEditor/khata-reminder-agent
