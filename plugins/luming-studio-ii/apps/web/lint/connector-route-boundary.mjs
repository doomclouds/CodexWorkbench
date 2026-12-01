import { resolve } from 'node:path';
import { contains, sourceRoot } from './project-paths.mjs';

export const connectorRoute = '@codexworkbench/luming-studio-ii-whiteboard-shared/connector-route';
const connectorRoot = resolve(sourceRoot, 'ui/domain/canvas/connectors');

export function allowsConnectorRoute(file, node) {
  const namedImport =
    node.type === 'ImportDeclaration' &&
    node.specifiers.length > 0 &&
    node.specifiers.every(({ type }) => type === 'ImportSpecifier');

  return contains(connectorRoot, file) && !/\.[jt]sx$/u.test(file) && namedImport;
}
