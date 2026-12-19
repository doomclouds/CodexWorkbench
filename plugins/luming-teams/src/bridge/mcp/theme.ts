import {
  applyDocumentTheme,
  applyHostStyleVariables,
  type McpUiHostContext,
} from '@modelcontextprotocol/ext-apps';

function linearChannel(byte: number) {
  const value = byte / 255;
  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
}

function surfaceTheme(background?: string, foreground?: string) {
  const color = background || foreground;
  if (!color) {
    return undefined;
  }

  const sample = document.createElement('canvas');
  sample.width = sample.height = 1;
  const brush = sample.getContext('2d');
  if (!brush) {
    return document.documentElement.dataset.theme;
  }

  brush.fillStyle = 'transparent';
  brush.fillStyle = color;
  brush.fillRect(0, 0, 1, 1);
  const [red = 0, green = 0, blue = 0, alpha] = brush.getImageData(0, 0, 1, 1).data;
  if (alpha !== 255) {
    return document.documentElement.dataset.theme;
  }

  const luminance =
    0.2126 * linearChannel(red) + 0.7152 * linearChannel(green) + 0.0722 * linearChannel(blue);
  const whiteHasMoreContrast = 1.05 / (luminance + 0.05) > (luminance + 0.05) / 0.05;

  return whiteHasMoreContrast === Boolean(background) ? 'dark' : 'light';
}

export function createThemeSync(surface: 'card' | 'admin') {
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
      if (surface === 'card') {
        const theme = surfaceTheme(
          variables?.['--color-background-primary'],
          variables?.['--color-text-primary'],
        );
        const { dataset } = document.documentElement;
        if (theme) {
          dataset.surfaceTheme = theme;
        } else {
          delete dataset.surfaceTheme;
        }
      }
    }
  };
}
