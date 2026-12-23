/**
 * Decision engine.
 *
 * The agent decides, per customer, whether to stay silent, nudge politely,
 * send a firm reminder, or escalate to the shop owner. It never decides to
 * "just send something": every action carries a reason that is shown in the
 * dashboard and written back to the Kipps contact record.
 */

export const TEMPLATES = {
  nudge: {
    name: 'khata_nudge_te',
    language: 'te',
    build: (c, s) => ({
      customer_name: c.name,
      shop_name: s.name,
      amount: String(c.balance),
      due_date: c.dueDate,
    }),
  },
  firm: {
    name: 'khata_firm_te',
    language: 'te',
    build: (c, s) => ({
      customer_name: c.name,
      shop_name: s.name,
      amount: String(c.balance),
      days_overdue: String(c.daysOverdue),
    }),
  },
  escalate: {
    name: 'khata_owner_escalation',
    language: 'en',
    build: (c, s) => ({
      owner_name: s.owner,
      customer_name: c.name,
      amount: String(c.balance),
      days_overdue: String(c.daysOverdue),
      phone: c.phone,
    }),
  },
};

export function decide(row, shop, on) {
  if (row.balance <= 0) {
    return { action: 'none', reason: 'ledger settled, nothing to ask for' };
  }

  // A customer who promised a date gets left alone until that date.
  if (row.promisedDate && row.promisedDate >= on) {
    return { action: 'hold', reason: `promised payment on ${row.promisedDate}` };
  }

  if (row.daysOverdue <= 0) {
    return { action: 'none', reason: `not due until ${row.dueDate}` };
  }

  // Two reminders already ignored, or badly overdue: the owner takes over.
  if (row.daysOverdue >= 15 || row.remindersSent >= 2) {
    return {
      action: 'escalate',
      reason:
        row.remindersSent >= 2
          ? `${row.remindersSent} reminders sent with no payment`
          : `${row.daysOverdue} days overdue`,
      to: shop.ownerPhone,
      template: 'escalate',
    };
  }

  if (row.daysOverdue <= 7) {
    return {
      action: row.remindersSent === 0 ? 'nudge' : 'none',
      reason:
        row.remindersSent === 0
          ? `${row.daysOverdue} day(s) overdue, first reminder`
          : 'already nudged this week',
      to: row.phone,
      template: 'nudge',
    };
  }

  return {
    action: 'firm',
    reason: `${row.daysOverdue} days overdue, second-stage reminder`,
    to: row.phone,
    template: 'firm',
  };
}

export function plan(summary) {
  return summary.rows.map((row) => {
    const d = decide(row, summary.shop, summary.today);
    const t = d.template ? TEMPLATES[d.template] : null;
    return {
      customerId: row.id,
      name: row.name,
      phone: row.phone,
      balance: row.balance,
      daysOverdue: row.daysOverdue,
      action: d.action,
      reason: d.reason,
      to: d.to || null,
      template: t ? t.name : null,
      language: t ? t.language : null,
      parameters: t ? t.build(row, summary.shop) : null,
    };
  });
}
