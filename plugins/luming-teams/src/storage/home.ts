import { homedir } from 'node:os';
import { join } from 'node:path';

export function teamsHome() {
  return join(homedir(), '.codexworkbench', 'luming-teams', 'data');
}
