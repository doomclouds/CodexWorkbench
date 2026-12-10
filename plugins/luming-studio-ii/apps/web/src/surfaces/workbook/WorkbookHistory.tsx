import { Clock3, Table2 } from 'lucide-react';
import { useCallback, useState } from 'react';
import type { Workbook, WorkbookService } from '../../data/workbooks/index.js';
import { WorkHistory } from '../../ui/base/index.js';

interface Props {
  readonly workbook: Workbook;
  readonly service: WorkbookService;
  readonly historical: boolean;
  readonly dirty: boolean;
  readonly onSelect: (revision?: bigint) => void;
}

export function WorkbookHistory({ workbook, service, historical, dirty, onSelect }: Props) {
  const { workbookId, revision } = workbook;
  const [anchor, setAnchor] = useState<HTMLButtonElement | null>(null);
  const list = useCallback(
    (query: { beforeRevision?: bigint; pageSize: number }, signal: AbortSignal) =>
      service.listRevisions({ workbookId, ...query }, signal),
    [service, workbookId],
  );

  return (
    <>
      <button
        className="work-history-trigger"
        type="button"
        title="版本历史"
        aria-label="版本历史"
        aria-haspopup="dialog"
        aria-expanded={Boolean(anchor)}
        onClick={(event) => setAnchor(anchor ? null : event.currentTarget)}
      >
        <Clock3 aria-hidden="true" />
      </button>
      {anchor && (
        <WorkHistory
          anchor={anchor}
          list={list}
          icon={<Table2 size={15} />}
          saveLabel="保存工作簿"
          revision={revision}
          latest={revision}
          historical={historical}
          previewUnavailable={dirty ? '请完成编辑并等待保存后，再预览历史版本。' : undefined}
          onClose={() => setAnchor(null)}
          onLatest={() => onSelect()}
          onSelect={onSelect}
        />
      )}
    </>
  );
}
