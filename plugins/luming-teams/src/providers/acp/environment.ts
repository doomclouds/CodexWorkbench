import { env } from 'node:process';

export function agentEnvironment() {
  return Object.fromEntries(
    Object.entries(env).filter(([name]) => name.toUpperCase() !== 'DEEPSEEK_API_KEY'),
  );
}
