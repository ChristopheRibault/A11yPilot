// Point d'entrée de `pnpm eval:counter-check` (spec 7.1, §15.4).
import { homedir } from 'node:os';
import { createLlmClient } from '../../llm/index.ts';
import { runEvalCommand } from './command.ts';

process.exitCode = await runEvalCommand(process.argv.slice(2), {
  env: process.env,
  homeDir: homedir(),
  out: (line) => console.log(line),
  err: (line) => console.error(line),
  createClient: createLlmClient,
});
