import { Share } from 'lucide-react';
import type { Workbook } from '../../data/workbooks/index.js';
import { WorkExport } from '../../ui/base/index.js';

type Download = (format: 'xlsx' | 'html', signal: AbortSignal) => Promise<string | undefined>;

interface Props {
  readonly workbook: Workbook;
  readonly historical: boolean;
  readonly onDownload?: Download | undefined;
}

export function WorkbookShare({ workbook, historical, onDownload }: Props) {
  if (!onDownload) {
    return null;
  }

  const { revision, title, sheets } = workbook;
  const exportVersion = (historical ? '历史版 r' : '保存版 r') + String(revision);

  return (
    <WorkExport
      title={historical ? title + ' · r' + String(revision) : title}
      formats={[
        {
          format: 'Excel 工作簿 (.xlsx)',
          description:
            exportVersion + ' · 全部 ' + String(sheets.length) + ' 张工作表，包含筛选隐藏的行。',
          downloadLabel: '下载工作簿',
          onDownload: (signal) => onDownload('xlsx', signal),
        },
        {
          format: '离线工作簿 (.html)',
          description: exportVersion + ' · 在浏览器中离线查看全部工作表和基本格式。',
          downloadLabel: '下载离线 HTML',
          onDownload: (signal) => onDownload('html', signal),
        },
      ]}
      icon={<Share size={16} aria-hidden="true" />}
    />
  );
}
