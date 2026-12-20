import { useRef, useState, type SubmitEvent } from 'react';
import { ChevronDown } from 'lucide-react';
import {
  parseDocumentContent,
  type DocumentBlock,
  type DocumentSource,
} from '../../data/documents/index.js';
import { ActionMenu, Button, Dialog } from '../../ui/base/index.js';
import { restoreBlockDeletion, type BlockDeletion } from './document-block-deletion.js';

type ImageRead = Pick<Extract<DocumentBlock, { readonly kind: 'image' }>, 'base64' | 'mimeType'>;
export type ReadDocumentImage = (file: File) => Promise<ImageRead>;
type InsertDetails = 'figure' | 'image' | 'reference';

export function restoreDeletedBlock(blocks: readonly DocumentBlock[], deletion: BlockDeletion) {
  const restored = restoreBlockDeletion(blocks, deletion);
  if (restored) {
    parseDocumentContent({ blocks: restored });
  }

  return restored;
}

interface DialogProps {
  readonly kind: InsertDetails;
  readonly id: string;
  readonly readImage: ReadDocumentImage | undefined;
  readonly onSubmit: (block: DocumentBlock) => void;
  readonly onClose: () => void;
}

const labels = {
  text: '正文',
  'heading-1': '一级标题',
  'heading-2': '二级标题',
  'heading-3': '三级标题',
  table: '表格',
  figure: 'SVG 插图',
  image: '截图',
  reference: '来源引用',
  task: '实施任务',
};

type InsertType = keyof typeof labels;

function makeBlock(kind: Exclude<InsertType, InsertDetails>, id: string): DocumentBlock {
  switch (kind) {
    case 'heading-1':
      return { kind: 'heading', id, level: 1, text: '' };
    case 'heading-2':
      return { kind: 'heading', id, level: 2, text: '' };
    case 'heading-3':
      return { kind: 'heading', id, level: 3, text: '' };
    case 'text':
      return { kind, id, markdown: '' };
    case 'table':
      return { kind, id, headers: ['', ''], rows: [['', '']] };
    case 'task':
      return { kind, id: 'T-' + id.slice(0, 12), title: '', markdown: '' };
  }
}

function field(data: FormData, key: string) {
  const value = data.get(key);

  return typeof value === 'string' ? value.trim() : '';
}

function referenceSource(data: FormData, kind: DocumentSource['kind']): DocumentSource {
  const revision = field(data, 'revision');
  switch (kind) {
    case 'workbook':
      return {
        kind,
        revision,
        workbookId: field(data, 'workbookId'),
        sheetId: field(data, 'sheetId'),
        address: field(data, 'address').toUpperCase(),
      };
    case 'whiteboard':
      return {
        kind,
        revision,
        boardId: field(data, 'boardId'),
        regionId: field(data, 'regionId'),
      };
    case 'html':
      return {
        kind,
        revision,
        pageId: field(data, 'pageId'),
        selector: field(data, 'selector'),
        reproduction: field(data, 'reproduction'),
      };
  }
}

const referenceInputs = {
  workbook: [
    ['workbookId', '工作簿 ID'],
    ['sheetId', '工作表 ID'],
    ['address', '单元格范围', 'A1:C4'],
  ],
  whiteboard: [
    ['boardId', '白板 ID'],
    ['regionId', '分区 ID'],
  ],
  html: [
    ['pageId', '页面 ID'],
    ['selector', '元素选择器'],
  ],
} as const;

async function makeDetailedBlock(
  kind: InsertDetails,
  id: string,
  data: FormData,
  sourceKind: DocumentSource['kind'],
  readImage: ReadDocumentImage | undefined,
): Promise<DocumentBlock> {
  const caption = field(data, 'caption');

  switch (kind) {
    case 'figure':
      return { id, kind, caption, svg: field(data, 'svg') };
    case 'image': {
      const file = data.get('image');
      if (!readImage || !(file instanceof File) || file.size === 0) {
        throw new Error('请选择 PNG 或 JPEG 图片。');
      }

      return { id, kind, caption, ...(await readImage(file)) };
    }
    case 'reference':
      return { id, kind, label: field(data, 'label'), source: referenceSource(data, sourceKind) };
  }
}

function InsertDetailsDialog({ kind, id, readImage, onSubmit, onClose }: DialogProps) {
  const [sourceKind, setSourceKind] = useState<DocumentSource['kind']>('workbook');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const form = useRef<HTMLFormElement>(null);

  function renderReferenceFields() {
    return (
      <>
        <label>
          显示名称
          <input name="label" required />
        </label>
        <label>
          来源类型
          <select
            value={sourceKind}
            onChange={(event) => setSourceKind(event.currentTarget.value as DocumentSource['kind'])}
          >
            <option value="workbook">工作簿选区</option>
            <option value="whiteboard">白板分区</option>
            <option value="html">HTML 原型</option>
          </select>
        </label>
        <label>
          保存版次
          <input name="revision" inputMode="numeric" pattern="[0-9]+" required />
        </label>
        {referenceInputs[sourceKind].map(([name, label, placeholder]) => (
          <label key={name}>
            {label}
            <input name={name} placeholder={placeholder} required />
          </label>
        ))}
        {sourceKind === 'html' && (
          <label>
            复现步骤
            <textarea name="reproduction" />
          </label>
        )}
      </>
    );
  }

  async function insert() {
    if (!form.current || busy || !form.current.reportValidity()) {
      return;
    }

    setProblem('');
    setBusy(true);
    try {
      const block = await makeDetailedBlock(
        kind,
        id,
        new FormData(form.current),
        sourceKind,
        readImage,
      );
      parseDocumentContent({ blocks: [block] });
      onSubmit(block);
    } catch (error) {
      const message = kind === 'figure' ? '请选择有效的 SVG 插图源码。' : '请核对来源和保存版次。';
      setProblem(kind === 'image' && error instanceof Error ? error.message : message);
    } finally {
      setBusy(false);
    }
  }

  async function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    await insert();
  }

  return (
    <Dialog
      title={'插入' + labels[kind]}
      open
      closeLabel="取消"
      onRequestClose={() => !busy && onClose()}
    >
      <form
        ref={form}
        className="document-insert__form"
        onSubmit={(event) => void handleSubmit(event)}
      >
        {kind === 'reference' ? (
          renderReferenceFields()
        ) : (
          <>
            <label>
              图注
              <input name="caption" />
            </label>
            {kind === 'figure' ? (
              <label>
                SVG 源码
                <textarea name="svg" required rows={6} />
              </label>
            ) : (
              <label>
                截图文件
                <input name="image" type="file" accept="image/png,image/jpeg" required />
              </label>
            )}
          </>
        )}
        {problem && <p role="alert">{problem}</p>}
        <Button type="button" label="插入" busy={busy} onActivate={() => void insert()} />
      </form>
    </Dialog>
  );
}

export function DocumentInsert({
  disabled,
  createId,
  readImage,
  onInsert,
}: {
  readonly disabled: boolean;
  readonly createId: () => string;
  readonly readImage: ReadDocumentImage | undefined;
  readonly onInsert: (block: DocumentBlock) => void;
}) {
  const [anchor, setAnchor] = useState<HTMLButtonElement | null>(null);
  const [details, setDetails] = useState<{ readonly kind: InsertDetails; readonly id: string }>();
  const items = Object.entries(labels).map(([id, label]) => ({
    id,
    label,
    disabled: id === 'image' && !readImage,
    separatorBefore: id === 'table' || id === 'reference',
  }));

  function insertType(next: InsertType) {
    setAnchor(null);
    const id = createId();
    if (next === 'figure' || next === 'image' || next === 'reference') {
      setDetails({ kind: next, id });
    } else {
      onInsert(makeBlock(next, id));
    }
  }

  function handleDetailedInsert(block: DocumentBlock) {
    setDetails(undefined);
    onInsert(block);
  }

  return (
    <>
      <button
        type="button"
        className="document-insert"
        disabled={disabled}
        aria-haspopup="menu"
        aria-expanded={anchor !== null}
        onClick={(event) => {
          event.currentTarget.focus();
          setAnchor(anchor ? null : event.currentTarget);
        }}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown') {
            event.preventDefault();
            setAnchor(event.currentTarget);
          }
        }}
      >
        插入
        <ChevronDown size={16} aria-hidden="true" />
      </button>
      <ActionMenu
        open={anchor !== null && !disabled}
        anchor={anchor}
        label="插入内容"
        items={items}
        onAction={(id) => insertType(id as InsertType)}
        onRequestClose={() => setAnchor(null)}
      />
      {details && (
        <InsertDetailsDialog
          {...details}
          readImage={readImage}
          onSubmit={handleDetailedInsert}
          onClose={() => setDetails(undefined)}
        />
      )}
    </>
  );
}
