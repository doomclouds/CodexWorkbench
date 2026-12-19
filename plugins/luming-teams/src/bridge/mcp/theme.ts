import {
  applyDocumentTheme,
  applyHostStyleVariables,
  type McpUiHostContext,
} from '@modelcontextprotocol/ext-apps';

export function createThemeSync() {
  let variableNames: string[] = [];

  return (context?: McpUiHostContext) => {
    if (context?.theme) {
      applyDocumentTheme(context.theme);
    }
    if (context?.styles) {
      for (const name of variableNames) {
        document.documentElement.style.removeProperty(name);
      }
      const { variables } = context.styles;
      if (variables) {
        applyHostStyleVariables(variables);
      }
      variableNames = Object.keys(variables ?? {});
    }
  };
}
