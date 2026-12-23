import { loadState } from './ledger.js';
import { fullCycle, followUp, sendReminders, syncContacts } from './steps.js';

const step = process.argv[2] || 'cycle';
const state = loadState();

const run = {
  sync: () => syncContacts(state),
  remind: () => sendReminders(state),
  followup: () => followUp(state),
  cycle: () => fullCycle(state),
}[step];

if (!run) {
  console.error(`unknown step "${step}" (use sync | remind | followup | cycle)`);
  process.exit(1);
}

const result = await run();
console.log(JSON.stringify(result, null, 2));
for (const entry of state.log.slice(0, 12)) {
  console.log(`${entry.level.toUpperCase().padEnd(5)} [${entry.step}] ${entry.message}`);
}
