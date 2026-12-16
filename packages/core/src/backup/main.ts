// Point d'entrée du service `backup` (spec 6.1, §16.2) : `node main.ts <commande>`.
import { runBackupCommand } from './command.ts';

const controller = new AbortController();
for (const signal of ['SIGTERM', 'SIGINT'] as const) process.once(signal, () => controller.abort());

process.exitCode = await runBackupCommand(process.argv.slice(2), {
  env: process.env,
  out: (line) => console.log(line),
  err: (line) => console.error(line),
  now: () => new Date(),
  signal: controller.signal,
});
