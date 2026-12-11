import './DocumentCover.css';

export interface DocumentCoverLine {
  readonly kind: 'heading' | 'text' | 'table' | 'figure';
  readonly text: string;
}

export interface DocumentCoverProps {
  readonly title: string;
  readonly lines: readonly DocumentCoverLine[] | undefined;
}

export function DocumentCover({ title, lines }: DocumentCoverProps) {
  return (
    <span className="studio-ui-document-cover" aria-hidden="true">
      <span className="studio-ui-document-cover__title">{title}</span>
      {lines?.length ? (
        lines.map(({ kind, text }, index) => (
          <span className="studio-ui-document-cover__line" data-kind={kind} key={index}>
            {text}
          </span>
        ))
      ) : (
        <span className="studio-ui-document-cover__empty">空白文档</span>
      )}
    </span>
  );
}
