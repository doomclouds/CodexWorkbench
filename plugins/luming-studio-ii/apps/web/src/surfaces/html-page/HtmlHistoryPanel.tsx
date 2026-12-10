import { FileCode2 } from 'lucide-react';
import { useCallback } from 'react';
import type { HtmlPageService } from '../../data/html-pages/index.js';
import { WorkHistory } from '../../ui/base/index.js';

interface Props {
  readonly anchor: HTMLButtonElement;
  readonly service: HtmlPageService;
  readonly pageId: string;
  readonly revision: bigint;
  readonly latest: bigint;
  readonly historical: boolean;
  readonly onSelect: (revision: bigint) => void;
  readonly onClose: () => void;
}

export function HtmlHistoryPanel({ service, pageId, ...props }: Props) {
  const list = useCallback(
    (query: { beforeRevision?: bigint; pageSize: number }, signal: AbortSignal) =>
      service.listRevisions({ pageId, ...query }, signal),
    [pageId, service],
  );

  return (
    <WorkHistory
      {...props}
      list={list}
      icon={<FileCode2 size={15} />}
      saveLabel="保存页面"
      onLatest={() => props.onSelect(props.latest)}
    />
  );
}
