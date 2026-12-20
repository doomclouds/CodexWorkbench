import { createTeamConfiguration } from '../../../src/bootstrap/configuration.ts';

const [directory, id, revision] = process.argv.slice(2);
await createTeamConfiguration(directory).provider.maintain(id, Number(revision));
