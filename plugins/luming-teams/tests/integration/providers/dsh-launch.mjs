import { createTeamConfiguration } from '../../../src/bootstrap/configuration.ts';
import { managed } from '../../../src/server/tools/management-result.ts';

const { provider } = createTeamConfiguration(process.cwd());
const id = 'deepseek-harness';
const checks = [
  async () => (await provider.testConnection(id)).protocolVersion,
  async () => {
    const options = await provider.discoverOptions(id, 'model-large');

    return options.find((option) => option.id === 'model').currentValue;
  },
];
const results = [];
for (const check of checks) {
  const result = await managed(async () => ({
    content: [],
    structuredContent: { value: await check() },
  }));
  results.push(result.isError ? result.content[0].text : result.structuredContent.value);
}
console.log(JSON.stringify(results));
