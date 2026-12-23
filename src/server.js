import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { config } from './config.js';
import { ledgerSummary, loadState } from './ledger.js';
import { plan } from './agent.js';
import { fullCycle, followUp, sendReminders, syncContacts } from './steps.js';

const state = loadState();

function snapshot() {
  const summary = ledgerSummary(state);
  const decisions = plan(summary);
  return {
    today: summary.today,
    shop: summary.shop,
    rows: summary.rows.map((r) => ({
      ...r,
      decision: decisions.find((d) => d.customerId === r.id),
      kippsContactId: state.contacts[r.id] || null,
    })),
    totals: summary.totals,
    log: state.log,
    lastCycle: state.lastCycle,
  };
}

function sendJson(res, code, body) {
  res.writeHead(code, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(body));
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${config.port}`);

  if (req.method === 'GET' && (url.pathname === '/' || url.pathname === '/index.html')) {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(fs.readFileSync(path.resolve('public/index.html')));
    return;
  }

  if (req.method === 'GET' && url.pathname === '/api/state') {
    sendJson(res, 200, snapshot());
    return;
  }

  if (req.method === 'POST' && url.pathname === '/api/run') {
    const step = url.searchParams.get('step') || 'cycle';
    try {
      let result;
      if (step === 'sync') result = await syncContacts(state);
      else if (step === 'remind') result = await sendReminders(state);
      else if (step === 'followup') result = await followUp(state);
      else result = await fullCycle(state);
      sendJson(res, 200, { ok: true, step, result, state: snapshot() });
    } catch (err) {
      sendJson(res, 500, { ok: false, step, error: String(err && err.message ? err.message : err) });
    }
    return;
  }

  res.writeHead(404, { 'Content-Type': 'text/plain' });
  res.end('not found');
});

server.listen(config.port, () => {
  console.log(`Khata Reminder agent on http://localhost:${config.port}`);
});

// Optional built-in scheduler: set SCHEDULE=1 to run the daily cycle once a day
// at SHOP_REMINDER_HOUR (24h clock, shop local time). In production this is a cron
// hitting POST /api/run?step=cycle instead.
if (process.env.SCHEDULE === '1') {
  const hour = Number(process.env.SHOP_REMINDER_HOUR || 20);
  setInterval(async () => {
    const now = new Date();
    if (now.getHours() !== hour || now.getMinutes() > 5) return;
    if (state.lastCycle && Date.parse(state.lastCycle) > Date.now() - 20 * 3600 * 1000) return;
    await fullCycle(state);
    console.log('scheduled daily cycle finished');
  }, 5 * 60 * 1000);
}
