import { memo, useContext, useRef, useState } from 'react';
import type { CSSProperties, KeyboardEvent, ReactNode } from 'react';
import { Button } from '../../../base/index.js';
import type { DocumentBlock } from './contracts.js';
import {
  documentIcons,
  DocumentOutlineSelect,
  DocumentReaderTools,
  type DocumentOutlineProps,
} from './DocumentToolbar.js';
import { DocumentCanvasPeerNotice, DocumentViewportHeading } from './document-presentation.js';
import { blockText, untitledDocument } from './model.js';
import type { useDocumentViewport } from './useDocumentViewport.js';

interface DocumentReadingLayoutProps {
  readonly hideHeading: boolean;
  readonly focused: boolean;
  readonly onBack?: () => void;
  readonly closingDisabled: boolean;
  readonly viewport: ReturnType<typeof useDocumentViewport>;
  readonly expanded: boolean;
  readonly interactive: boolean;
  readonly headingStyle?: CSSProperties;
  readonly heading: ReactNode;
  readonly renderActions: (outline?: ReactNode) => ReactNode;
  readonly comparison: ReactNode;
  readonly children: ReactNode;
}

function headingPadding(block: DocumentBlock) {
  const { level } = block.props;
  const depth = typeof level === 'number' && Number.isInteger(level) ? level : 1;

  return 10 + Math.min(6, Math.max(1, depth)) * 8;
}

const OutlineButtons = memo(({ headings, reveal }: DocumentOutlineProps) =>
  headings.map((block) => (
    <button
      key={block.id}
      type="button"
      style={{ paddingInlineStart: headingPadding(block) }}
      onClick={() => reveal(block.id)}
    >
      {blockText(block) || untitledDocument}
    </button>
  )),
);

function DocumentFocusedReading({
  onBack,
  closingDisabled,
  viewport,
  heading,
  renderActions,
  comparison,
  children,
}: DocumentReadingLayoutProps) {
  const [outlineOpen, setOutlineOpen] = useState(false);
  const peerNotice = useContext(DocumentCanvasPeerNotice);
  const outlineButton = useRef<HTMLButtonElement>(null);
  const { headings, attachOutline, reveal } = viewport;
  const hasHeadings = headings.length > 0;
  const showOutline = hasHeadings && outlineOpen;

  function handleOutlineKey(event: KeyboardEvent<HTMLElement>) {
    const handled = event.defaultPrevented || event.nativeEvent.isComposing;
    if (!outlineOpen || event.key !== 'Escape' || handled) {
      return;
    }

    event.preventDefault();
    event.stopPropagation();
    setOutlineOpen(false);
    outlineButton.current?.focus();
  }

  const outline = hasHeadings && (
    <button
      ref={outlineButton}
      type="button"
      className="studio-document-focused-toggle"
      aria-label="切换文档目录"
      aria-expanded={showOutline}
      title="文档目录"
      onClick={() => setOutlineOpen((current) => !current)}
      onKeyDown={handleOutlineKey}
    >
      {documentIcons.outline}
    </button>
  );

  return (
    <>
      <header className="studio-document-focused-heading">
        <div className="studio-document-focused-identity">
          {onBack && (
            <div className="studio-document-focused-back" data-canvas-presentation-exit="">
              <Button
                label="返回画板"
                icon={documentIcons.back}
                variant="ghost"
                disabled={closingDisabled}
                onActivate={onBack}
              />
            </div>
          )}
          {heading}
        </div>
        <div className="studio-document-focused-find">
          <DocumentReaderTools viewport={viewport} showOutline={false} />
        </div>
        {renderActions(outline)}
        <div className="studio-document-focused-peer-notice">{peerNotice}</div>
      </header>
      {showOutline && (
        <div className="studio-document-focused-mobile-outline">
          <DocumentOutlineSelect headings={headings} reveal={reveal} />
        </div>
      )}
      <div className="studio-document-body">
        {showOutline && (
          <nav
            ref={attachOutline}
            className="studio-document-focused-outline"
            aria-label="文档目录"
            onKeyDown={handleOutlineKey}
          >
            <strong>目录</strong>
            <OutlineButtons headings={headings} reveal={reveal} />
          </nav>
        )}
        {children}
      </div>
      {comparison}
    </>
  );
}

export function DocumentReadingLayout(props: DocumentReadingLayoutProps) {
  if (props.focused) {
    return <DocumentFocusedReading {...props} />;
  }

  const {
    viewport,
    expanded,
    interactive,
    headingStyle,
    heading,
    renderActions,
    comparison,
    children,
  } = props;

  return (
    <>
      {!props.hideHeading && (
        <DocumentViewportHeading
          inlineCanvas={!expanded}
          className="studio-document-top"
          data-canvas-native=""
          style={headingStyle}
        >
          {heading}
          {renderActions()}
          {expanded && <DocumentReaderTools viewport={viewport} />}
        </DocumentViewportHeading>
      )}
      <div className="studio-document-body" inert={!interactive && !expanded}>
        {children}
      </div>
      {comparison}
    </>
  );
}
