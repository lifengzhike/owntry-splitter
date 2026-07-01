import fs from 'node:fs/promises';

import { appendNotDefinedFields } from './agent/notDefinedFields.js';
import { createTaskReport } from './agent/task.js';
import { runBrowserTask } from './agent/formFiller.js';

const args = parseArgs(process.argv.slice(2));

if (!args.task) {
  console.error('Usage: npm run cli -- --task path/to/task.json [--run]');
  process.exit(1);
}

const task = JSON.parse(await fs.readFile(args.task, 'utf8'));
const result = args.run ? await runBrowserTask(task) : createTaskReport(task);
await appendNotDefinedFields(result);
console.log(JSON.stringify(result, null, 2));

function parseArgs(argv) {
  const parsed = {};
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--task') parsed.task = argv[++index];
    if (arg === '--run') parsed.run = true;
  }
  return parsed;
}
