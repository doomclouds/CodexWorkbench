import { ArrowLeft } from 'lucide-react';
import type { HtmlPageService } from '../../data/html-pages/index.js';
import { Button } from '../../ui/base/index.js';
import { HtmlPagePreview } from './HtmlPagePreview.js';
import { useHtmlPage, type WatchHtmlPageChanges } from './use-html-page.js';
import './html-page.css';

export interface HtmlPageSurfaceProps {
  readonly pageId: string;
  readonly service?: HtmlPageService;
  readonly watchChanges?: WatchHtmlPageChanges;
  readonly onBack: () => void;
}

function HtmlPageHeader({
  title,
  onBack,
}: {
  readonly title: string;
  readonly onBack: () => void;
}) {
  return (
    <header className="studio-html-page__header">
      <Button
        label="返回工作台"
        icon={<ArrowLeft size={20} />}
        iconOnly
        variant="ghost"
        onActivate={onBack}
      />
      <h1>{title}</h1>
    </header>
  );
}

function HtmlPageViewer({
  pageId,
  service,
  watchChanges,
  onBack,
}: Omit<HtmlPageSurfaceProps, 'service'> & { readonly service: HtmlPageService }) {
  const { state, retry } = useHtmlPage(pageId, service, watchChanges);
  const title = state.kind === 'ready' ? state.page.entry.title : 'HTML 页面';

  return (
    <>
      <HtmlPageHeader title={title} onBack={onBack} />
      {state.kind === 'loading' && (
        <p className="studio-html-page__status" role="status">
          正在加载页面…
        </p>
      )}
      {state.kind === 'error' && (
        <div className="studio-html-page__status" role="alert">
          <p>{state.message}</p>
          <Button label="重试" variant="primary" onActivate={retry} />
        </div>
      )}
      {state.kind === 'ready' && <HtmlPagePreview source={state.page.source} />}
    </>
  );
}

export function HtmlPageSurface(props: HtmlPageSurfaceProps) {
  return (
    <main className="studio-html-page">
      {props.service ? (
        <HtmlPageViewer key={props.pageId} {...props} service={props.service} />
      ) : (
        <>
          <HtmlPageHeader title="HTML 页面" onBack={props.onBack} />
          <p className="studio-html-page__status" role="alert">
            当前无法打开 HTML 页面。
          </p>
        </>
      )}
    </main>
  );
}
