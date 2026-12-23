import { kipps } from './kipps.js';
import { plan } from './agent.js';
import { balance, daysBetween, ledgerSummary, log, saveState, today } from './ledger.js';

const FIELDS = [
  ['Outstanding (INR)', 'number'],
  ['Days overdue', 'number'],
  ['Reminders sent', 'number'],
  ['Last reminder', 'date'],
  ['Ledger status', 'text'],
  ['Agent next action', 'text'],
];

const TAGS = ['khata', 'khata-overdue', 'khata-settled', 'khata-escalated', 'khata-replied'];

async function ensureSchema(state) {
  const existingFields = (await kipps.listCustomFields()).data || [];
  const have = new Set(existingFields.map((f) => f.name));
  for (const [name, type] of FIELDS) {
    if (have.has(name)) continue;
    const res = await kipps.createCustomField(name, type);
    if (res.ok) log(state, 'sync', `created custom field "${name}"`);
    else log(state, 'sync', `custom field "${name}" failed: ${JSON.stringify(res.data)}`, 'error');
  }
  const existingTags = (await kipps.listTags()).data || [];
  const haveTags = new Set(existingTags.map((t) => t.name));
  for (const name of TAGS) {
    if (haveTags.has(name)) continue;
    const res = await kipps.createTag(name);
    if (res.ok) log(state, 'sync', `created tag "${name}"`);
  }
}

function tagsFor(row, action) {
  const tags = ['khata'];
  if (row.status === 'settled') tags.push('khata-settled');
  if (row.status === 'overdue') tags.push('khata-overdue');
  if (action === 'escalate') tags.push('khata-escalated');
  if (row.lastReply) tags.push('khata-replied');
  return tags;
}

function contactPayload(row, decision, state) {
  const [first, ...rest] = String(row.name).split(' ');
  return {
    first_name: first,
    last_name: rest.join(' ') || null,
    phone_number: row.phone,
    country_code: row.phone.slice(0, 3),
    national_number: row.phone.slice(3),
    source: 'MANUAL',
    tags: tagsFor(row, decision.action),
    custom_fields: {
      'Outstanding (INR)': row.balance,
      'Days overdue': row.daysOverdue,
      'Reminders sent': row.remindersSent,
      'Last reminder': row.lastReminderAt || null,
      'Ledger status': row.status,
      'Agent next action': decision.action,
    },
  };
}

/** STEP 1 - SAVE: push the shop's ledger into Kipps CMS contacts. */
export async function syncContacts(state) {
  const summary = ledgerSummary(state);
  const decisions = plan(summary);
  await ensureSchema(state);

  let created = 0;
  let updated = 0;
  for (const row of summary.rows) {
    const decision = decisions.find((d) => d.customerId === row.id);
    const payload = contactPayload(row, decision, state);
    const existingId = state.contacts[row.id];
    if (existingId) {
      const res = await kipps.updateContact(existingId, payload);
      if (res.ok) updated += 1;
      else log(state, 'sync', `update ${row.name} failed: ${JSON.stringify(res.data)}`, 'error');
      continue;
    }
    const found = await kipps.listContacts(row.phone);
    const hit = (found.data?.results || []).find((c) => c.phone_number === row.phone);
    if (hit) {
      state.contacts[row.id] = hit.id;
      const res = await kipps.updateContact(hit.id, payload);
      if (res.ok) updated += 1;
      continue;
    }
    const res = await kipps.createContact(payload);
    if (res.ok) {
      state.contacts[row.id] = res.data.id;
      created += 1;
    } else {
      log(state, 'sync', `create ${row.name} failed: ${JSON.stringify(res.data)}`, 'error');
    }
  }
  log(state, 'sync', `Kipps CMS synced: ${created} contact(s) created, ${updated} updated`);
  saveState(state);
  return { created, updated };
}

/** STEP 2 - ACTION: let the agent decide and send via the Kipps WhatsApp agent. */
export async function sendReminders(state) {
  const summary = ledgerSummary(state);
  const decisions = plan(summary);
  const results = [];

  for (const d of decisions) {
    if (!['nudge', 'firm', 'escalate'].includes(d.action)) {
      results.push({ ...d, sent: false, skipped: true });
      continue;
    }
    const res = await kipps.sendTemplate({
      to: d.to,
      templateName: d.template,
      parameters: d.parameters,
    });
    const sent = res.ok;
    results.push({ ...d, sent, status: res.status, error: sent ? null : res.data });
    log(
      state,
      'remind',
      sent
        ? `${d.action} sent to ${d.name} (${d.to}) via template ${d.template}`
        : `${d.action} for ${d.name} not delivered: WhatsApp sender not available (HTTP ${res.status} ${JSON.stringify(res.data)})`,
      sent ? 'info' : 'error',
    );

    if (sent) {
      const customer = state.customers.find((c) => c.id === d.customerId);
      if (customer && d.action !== 'escalate') {
        customer.remindersSent += 1;
        customer.lastReminderAt = today();
        if (state.contacts[customer.id]) {
          await kipps.updateContact(state.contacts[customer.id], {
            tags: ['khata', 'khata-overdue'],
            custom_fields: {
              'Reminders sent': customer.remindersSent,
              'Last reminder': customer.lastReminderAt,
              'Agent next action': d.action,
            },
          });
        }
      }
    }
  }
  const sentCount = results.filter((r) => r.sent).length;
  log(state, 'remind', `${sentCount} of ${results.filter((r) => !r.skipped).length} reminder(s) delivered`);
  saveState(state);
  return results;
}

/** STEP 3 - FOLLOW-UP: check replies, chase silence, close settled ledgers. */
export async function followUp(state) {
  const summary = ledgerSummary(state);
  const outcomes = [];

  for (const row of summary.rows) {
    const customer = state.customers.find((c) => c.id === row.id);
    if (!customer) continue;

    if (balance(customer) <= 0) {
      if (state.contacts[customer.id]) {
        await kipps.updateContact(state.contacts[customer.id], {
          tags: ['khata', 'khata-settled'],
          custom_fields: { 'Ledger status': 'settled', 'Agent next action': 'none', 'Outstanding (INR)': 0 },
        });
      }
      outcomes.push({ name: row.name, outcome: 'settled', detail: 'ledger closed, tagged khata-settled' });
      continue;
    }

    if (row.remindersSent === 0) {
      outcomes.push({ name: row.name, outcome: 'no reminder yet', detail: 'nothing to follow up' });
      continue;
    }

    const res = await kipps.conversations({ search: row.phone, pageSize: 10 });
    const conv = (res.data?.results || []).find(
      (c) => (c.phone_number || c.number || '').replace(/\D/g, '').endsWith(row.phone.replace(/\D/g, '').slice(-10)),
    );
    const replied = Boolean(conv && (conv.has_user_replied || conv.user_replied));

    if (replied) {
      customer.lastReply = today();
      customer.promisedDate = new Date(Date.parse(today()) + 3 * 86400000).toISOString().slice(0, 10);
      outcomes.push({ name: row.name, outcome: 'replied', detail: `customer replied, holding until ${customer.promisedDate}` });
      if (state.contacts[customer.id]) {
        await kipps.updateContact(state.contacts[customer.id], {
          tags: ['khata', 'khata-overdue', 'khata-replied'],
          custom_fields: { 'Ledger status': 'replied', 'Agent next action': 'hold' },
        });
      }
      continue;
    }

    const waited = customer.lastReminderAt ? daysBetween(customer.lastReminderAt, today()) : 0;
    if (waited >= 3 && customer.remindersSent < 2) {
      outcomes.push({
        name: row.name,
        outcome: 'silent',
        detail: `${waited} days since the last reminder: next cycle escalates`,
      });
      log(state, 'followup', `${row.name}: no reply after ${waited} days, escalated in the next cycle`);
    } else {
      outcomes.push({ name: row.name, outcome: 'waiting', detail: `${waited} day(s) since the last reminder` });
    }
  }

  log(state, 'followup', `follow-up sweep finished for ${outcomes.length} contact(s)`);
  saveState(state);
  return outcomes;
}

export async function fullCycle(state) {
  const saved = await syncContacts(state);
  const reminders = await sendReminders(state);
  const follow = await followUp(state);
  state.lastCycle = new Date().toISOString();
  saveState(state);
  return { saved, reminders, follow };
}
