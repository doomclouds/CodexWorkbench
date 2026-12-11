import { useEffect, useRef, useState } from 'react';
import type {
  DocumentReferenceDetails,
  DocumentSource,
  ReadDocumentSource,
} from '../../data/documents/index.js';
import { Button, Dialog, type ButtonHandle } from '../../ui/base/index.js';
import './document-reference.css';

type SourceWorkbook = Extract<DocumentReferenceDetails, { kind: 'workbook' }>;
type LoadState =
  | { readonly kind: 'loading' }
  | { readonly kind: 'ready'; readonly details: DocumentReferenceDetails }
  | { readonly kind: 'unavailable'; readonly detail: string };

interface DocumentReferencePreviewProps {
  readonly label: string;
  readonly source: DocumentSource;
  readonly readSource: ReadDocumentSource;
}

function ReferenceWorkbook({ details }: { readonly details: SourceWorkbook }) {
  return (
    <>
      <p>
        {details.sheetName} · {details.address}
      </p>
      {details.partial ? <p>显示所选范围的前 24 行、12 列。</p> : null}
      <div className="studio-document-reference__scroller">
        <table className="studio-document-reference__table" aria-label="保存版单元格">
          <thead>
            <tr>
              <th scope="col">行</th>
              {details.columns.map((column) => (
                <th key={column} scope="col">
                  {column}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {details.rows.map(({ index, cells }) => (
              <tr key={index}>
                <th scope="row">{index}</th>
                {details.columns.map((column, cell) => (
                  <td key={column}>{cells[cell]}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

function ReferenceDetails({ details }: { readonly details: DocumentReferenceDetails }) {
  switch (details.kind) {
    case 'workbook':
      return <ReferenceWorkbook details={details} />;
    case 'html':
      return (
        <>
          <p>
            页面元素 <code>{details.selector}</code>
          </p>
          {details.reproduction ? (
            <div>
              <h3>复现步骤</h3>
              <p className="studio-document-reference__steps">{details.reproduction}</p>
            </div>
          ) : null}
          <iframe
            className="studio-document-reference__frame"
            title="HTML 保存版预览"
            sandbox="allow-scripts"
            referrerPolicy="no-referrer"
            srcDoc={details.preview}
          />
        </>
      );
    case 'whiteboard':
      return (
        <figure>
          <figcaption>{details.regionLabel}</figcaption>
          <img
            className="studio-document-reference__image"
            alt={details.regionLabel}
            src={details.image}
          />
        </figure>
      );
  }
}

function ReferenceContent({ state }: { readonly state: LoadState }) {
  switch (state.kind) {
    case 'loading':
      return <p role="status">正在读取保存版…</p>;
    case 'unavailable':
      return <p role="alert">无法读取该引用的保存版。{state.detail}</p>;
    case 'ready':
      return (
        <>
          <h3>{state.details.title}</h3>
          <ReferenceDetails details={state.details} />
        </>
      );
  }
}

function sourceLocation(source: DocumentSource) {
  switch (source.kind) {
    case 'workbook':
      return source.address;
    case 'html':
      return source.selector;
    case 'whiteboard':
      return source.regionId;
  }
}

function ReferenceLoad({
  source,
  readSource,
}: Pick<DocumentReferencePreviewProps, 'source' | 'readSource'>) {
  const [state, setState] = useState<LoadState>({ kind: 'loading' });

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    readSource(source, signal)
      .then((details) => {
        if (signal.aborted) {
          return;
        }

        if (details.revision !== source.revision) {
          setState({ kind: 'unavailable', detail: '返回的保存版次与引用不一致。' });
          return;
        }

        setState({ kind: 'ready', details });
      })
      .catch((error: unknown) => {
        if (signal.aborted) {
          return;
        }

        const detail = error instanceof Error ? error.message : String(error);
        setState({ kind: 'unavailable', detail });
      });

    return () => controller.abort();
  }, [source, readSource]);

  return <ReferenceContent state={state} />;
}

export function DocumentReferencePreview({
  label,
  source,
  readSource,
}: DocumentReferencePreviewProps) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<ButtonHandle>(null);
  const location = sourceLocation(source);

  return (
    <>
      <Button label="查看来源" variant="ghost" ref={trigger} onActivate={() => setOpen(true)} />
      <Dialog
        open={open}
        title={label}
        closeLabel="关闭来源预览"
        dismissPolicy={{ backdrop: true }}
        restoreFocus={() => trigger.current?.focus()}
        onRequestClose={() => setOpen(false)}
      >
        <div className="studio-document-reference">
          <p className="studio-document-reference__location">
            保存版 r{source.revision} · {location}
          </p>
          {open ? (
            <ReferenceLoad key={JSON.stringify(source)} source={source} readSource={readSource} />
          ) : null}
        </div>
      </Dialog>
    </>
  );
}
