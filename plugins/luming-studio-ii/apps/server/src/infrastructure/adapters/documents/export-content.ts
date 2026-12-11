import { Marked, type Token, type Tokens } from 'marked';

export function escapeHtml(value: string) {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

const markdown = new Marked({
  async: false,
  renderer: {
    html: ({ text }) => escapeHtml(text),
    image: ({ text }) => escapeHtml(text),
    link({ href, tokens }) {
      const url = exportLink(href);
      const label = this.parser.parseInline(tokens);
      return url ? '<a href="' + escapeHtml(url) + '">' + label + '</a>' : label;
    },
  },
});

export type { Token, Tokens };

export function renderExportMarkdown(value: string) {
  return markdown.parse(value, { async: false });
}

export function tokenizeExportMarkdown(value: string) {
  return markdown.lexer(value);
}

export function exportLink(href: string) {
  const url = URL.parse(href);
  if (!url) {
    return href.startsWith('#') ? href : undefined;
  }
  if (url.protocol === 'https:' || url.protocol === 'http:' || url.protocol === 'mailto:') {
    return url.href;
  }

  return undefined;
}
