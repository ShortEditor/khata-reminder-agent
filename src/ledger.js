import fs from 'node:fs';
import { paths } from './config.js';

const CREDIT_WINDOW_DAYS = 15; // a credit entry becomes "due" 15 days after the sale

export function loadState() {
  if (fs.existsSync(paths.state)) return JSON.parse(fs.readFileSync(paths.state, 'utf8'));
  const seed = JSON.parse(fs.readFileSync(paths.seed, 'utf8'));
  const state = { ...seed, log: [], contacts: {}, lastCycle: null };
  saveState(state);
  return state;
}

export function saveState(state) {
  fs.writeFileSync(paths.state, JSON.stringify(state, null, 2));
}

export function today() {
  return process.env.KHATA_TODAY || new Date().toISOString().slice(0, 10);
}

export function daysBetween(a, b) {
  return Math.round((Date.parse(b) - Date.parse(a)) / 86400000);
}

export function balance(customer) {
  return customer.entries.reduce(
    (sum, e) => sum + (e.type === 'credit' ? e.amount : -e.amount),
    0,
  );
}

export function lastPaymentDate(customer) {
  const payments = customer.entries.filter((e) => e.type === 'payment');
  return payments.length ? payments.map((e) => e.date).sort().at(-1) : null;
}

/** Oldest credit entry that is not covered by later payments. */
export function oldestOpenCredit(customer) {
  const credits = customer.entries.filter((e) => e.type === 'credit').sort((a, b) => a.date.localeCompare(b.date));
  return credits[0] || null;
}

export function dueDate(customer) {
  const first = oldestOpenCredit(customer);
  if (!first) return null;
  const d = new Date(first.date);
  d.setDate(d.getDate() + CREDIT_WINDOW_DAYS);
  return d.toISOString().slice(0, 10);
}

export function daysOverdue(customer, on = today()) {
  const due = dueDate(customer);
  if (!due) return 0;
  return Math.max(0, daysBetween(due, on));
}

export function ledgerSummary(state, on = today()) {
  const rows = state.customers.map((c) => {
    const bal = balance(c);
    return {
      ...c,
      balance: bal,
      dueDate: dueDate(c),
      daysOverdue: daysOverdue(c, on),
      status: bal <= 0 ? 'settled' : daysOverdue(c, on) > 0 ? 'overdue' : 'open',
    };
  });
  for (const r of rows) {
    if (r.status === 'settled') r.daysOverdue = 0;
  }
  const outstanding = rows.filter((r) => r.balance > 0).reduce((s, r) => s + r.balance, 0);
  return {
    today: on,
    shop: state.shop,
    rows,
    totals: {
      outstanding,
      overdue: rows.filter((r) => r.status === 'overdue').length,
      open: rows.filter((r) => r.status === 'open').length,
      settled: rows.filter((r) => r.status === 'settled').length,
    },
  };
}

export function log(state, step, message, level = 'info') {
  state.log.unshift({ at: new Date().toISOString(), step, message, level });
  state.log = state.log.slice(0, 300);
}
