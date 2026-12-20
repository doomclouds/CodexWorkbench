import { Fragment, memo, type ReactNode } from 'react';
import { Marked, type MarkedToken, type Token, type Tokens } from 'marked';
import { decodeHTMLStrict } from 'entities';
import './markdown.css';

const markdown = new Marked({ gfm: true, breaks: true });

markdown.use({
  extensions: [
    {
      name: 'cjkStrong',
      level: 'inline',
      tokenizer(src, tokens) {
        const match = /^\*\*(?!\*)([^*\s](?:[^*\n]*?[^*\s])?)\*\*(?!\*)/u.exec(src);
        const text = match?.[1];
        if (!match || !text || !/^\p{P}|\p{P}$/u.test(text)) {
          return undefined;
        }

        const before = tokens.at(-1)?.raw.slice(-1) ?? '';
        const after = src.slice(match[0].length, match[0].length + 1);
        if (!/\p{Script=Han}/u.test(before + text + after)) {
          return undefined;
        }

        return {
          type: 'strong',
          raw: match[0],
          text,
          tokens: this.lexer.inlineTokens(text),
        };
      },
    },
  ],
});

function renderTokens(tokens: Token[]): ReactNode {
  return tokens.map((token, index) => (
    <Fragment key={index}>{renderToken(token as MarkedToken)}</Fragment>
  ));
}

function renderList(token: Tokens.List) {
  const List = token.ordered ? 'ol' : 'ul';
  return (
    <List start={token.start === '' ? undefined : token.start}>{renderTokens(token.items)}</List>
  );
}

function renderTable(token: Tokens.Table) {
  return (
    <div className="task-markdown-table" tabIndex={0} role="region" aria-label="表格">
      <table>
        <thead>
          <tr>
            {token.header.map((cell, index) => (
              <th key={index} scope="col" data-align={cell.align ?? undefined}>
                {renderTokens(cell.tokens)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {token.rows.map((row, index) => (
            <tr key={index}>
              {row.map((cell, column) => (
                <td key={column} data-align={cell.align ?? undefined}>
                  {renderTokens(cell.tokens)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function renderToken(token: MarkedToken): ReactNode {
  const raw = token.raw;
  switch (token.type) {
    case 'space':
    case 'def':
      return null;
    case 'heading': {
      const Heading = (['h4', 'h4', 'h5'] as const)[token.depth - 1] ?? 'h6';
      return <Heading>{renderTokens(token.tokens)}</Heading>;
    }
    case 'paragraph':
      return <p>{renderTokens(token.tokens)}</p>;
    case 'text':
      return token.tokens ? renderTokens(token.tokens) : decodeHTMLStrict(token.text);
    case 'escape':
      return token.text;
    case 'strong':
      return <strong>{renderTokens(token.tokens)}</strong>;
    case 'em':
      return <em>{renderTokens(token.tokens)}</em>;
    case 'del':
      return <del>{renderTokens(token.tokens)}</del>;
    case 'codespan':
      return <code>{token.text}</code>;
    case 'code':
      return (
        <pre tabIndex={0}>
          <code>{token.text}</code>
        </pre>
      );
    case 'blockquote':
      return <blockquote>{renderTokens(token.tokens)}</blockquote>;
    case 'list':
      return renderList(token);
    case 'list_item':
      return (
        <li>
          {token.task && (
            <span className="task-markdown-check" aria-label={token.checked ? '已完成' : '未完成'}>
              {token.checked ? '☑' : '☐'}{' '}
            </span>
          )}
          {renderTokens(token.tokens)}
        </li>
      );
    case 'table':
      return renderTable(token);
    case 'hr':
      return <hr />;
    case 'br':
      return <br />;
    case 'link':
      return (
        <span className="task-markdown-reference">
          {renderTokens(token.tokens)}
          {token.href !== token.text && <> ({decodeHTMLStrict(token.href)})</>}
        </span>
      );
    case 'image':
      return (
        <span className="task-markdown-reference">
          图像：{decodeHTMLStrict(token.text)} ({decodeHTMLStrict(token.href)})
        </span>
      );
    case 'html':
      return token.block ? <p className="admin-preformatted">{raw}</p> : raw;
    default:
      return raw;
  }
}

export const Markdown = memo(({ text }: { text: string }) => (
  <div className="task-markdown">{renderTokens(markdown.lexer(text))}</div>
));
