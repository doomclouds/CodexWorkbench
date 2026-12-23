export const dshStartupTimeoutMs = 60000;

export function parseDshModel(id: string) {
  if (!id.trimStart().startsWith('[')) {
    return undefined;
  }

  let pair: unknown;
  try {
    pair = JSON.parse(id);
  } catch (error) {
    if (error instanceof SyntaxError) {
      return undefined;
    }

    throw error;
  }
  if (!Array.isArray(pair) || pair.length !== 2) {
    return undefined;
  }

  const [source, model] = pair as unknown[];
  if (typeof source !== 'string' || typeof model !== 'string') {
    return undefined;
  }
  if (!source.trim() || !model.trim()) {
    return undefined;
  }

  return { source, model };
}

export function missingDshModel(modelId: string, confirmedSources: ReadonlySet<string>) {
  const source = parseDshModel(modelId)?.source;
  return source !== undefined && confirmedSources.has(source);
}

export function isAccountModel(id: string) {
  return parseDshModel(id)?.source === 'deepseek-account';
}

export function requireDshModel(id: string) {
  if (isAccountModel(id)) {
    throw new Error('DSH model channel disabled.');
  }
}
