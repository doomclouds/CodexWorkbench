export function memberInput(name = '前端工程师', overrides = {}) {
  return {
    name,
    description: '负责交互',
    avatar: 'whale',
    enabled: true,
    sortOrder: 10,
    providerId: 'deepseek-harness',
    modelId: 'model-small',
    reasoningEffort: null,
    instructions: '遵守项目规范。',
    ...overrides,
  };
}
