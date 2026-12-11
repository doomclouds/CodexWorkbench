import { useRef, useState, type SubmitEvent } from 'react';
import { ImagePlus, Table2 } from 'lucide-react';
import {
  parseDocumentContent,
  type DocumentBlock,
  type DocumentSource,
} from '../../data/documents/index.js';
import { Button, Dialog } from '../../ui/base/index.js';

export type InsertType =
  | 'heading-1'
  | 'heading-2'
  | 'heading-3'
  | 'text'
  | 'table'
  | 'figure'
  | 'image'
  | 'reference'
  | 'task';

type ImageRead = Pick<Extract<DocumentBlock, { readonly kind: 'image' }>, 'base64' | 'mimeType'>;
export type ReadDocumentImage = (file: File) => Promise<ImageRead>;
type InsertDetails = 'figure' | 'image' | 'reference';

interface DialogProps {
  readonly kind: InsertDetails;
  readonly id: string;
  readonly readImage: ReadDocumentImage | undefined;
  readonly onSubmit: (block: DocumentBlock) => void;
  readonly onClose: () => void;
}

const labels: Record<InsertType, string> = {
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
      return { kind, id, title: '', markdown: '' };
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

function ReferenceFields({
  sourceKind,
  onKind,
}: {
  readonly sourceKind: DocumentSource['kind'];
  readonly onKind: (kind: DocumentSource['kind']) => void;
}) {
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
          onChange={(event) => onKind(event.currentTarget.value as DocumentSource['kind'])}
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
      {sourceKind === 'workbook' && (
        <>
          <label>
            工作簿 ID
            <input name="workbookId" required />
          </label>
          <label>
            工作表 ID
            <input name="sheetId" required />
          </label>
          <label>
            单元格范围
            <input name="address" placeholder="A1:C4" required />
          </label>
        </>
      )}
      {sourceKind === 'whiteboard' && (
        <>
          <label>
            白板 ID
            <input name="boardId" required />
          </label>
          <label>
            分区 ID
            <input name="regionId" required />
          </label>
        </>
      )}
      {sourceKind === 'html' && (
        <>
          <label>
            页面 ID
            <input name="pageId" required />
          </label>
          <label>
            元素选择器
            <input name="selector" required />
          </label>
          <label>
            复现步骤
            <textarea name="reproduction" />
          </label>
        </>
      )}
    </>
  );
}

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
          <ReferenceFields sourceKind={sourceKind} onKind={setSourceKind} />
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
  readonly createId: (kind: InsertType) => string;
  readonly readImage: ReadDocumentImage | undefined;
  readonly onInsert: (block: DocumentBlock) => void;
}) {
  const [kind, setKind] = useState<InsertType>('text');
  const [details, setDetails] = useState<{ readonly kind: InsertDetails; readonly id: string }>();

  function insertType(next: InsertType) {
    const id = createId(next);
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
      <div className="document-insert">
        <select
          aria-label="插入内容类型"
          value={kind}
          disabled={disabled}
          onChange={(event) => setKind(event.currentTarget.value as InsertType)}
        >
          {Object.entries(labels).map(([value, label]) => (
            <option key={value} value={value} disabled={value === 'image' && !readImage}>
              {label}
            </option>
          ))}
        </select>
        <Button
          label="插入内容"
          onActivate={() => insertType(kind)}
          disabled={disabled}
          variant="ghost"
        />
        <span className="document-toolbar__separator" />
        <Button
          label="插图"
          icon={<ImagePlus size={17} aria-hidden="true" />}
          onActivate={() => insertType('figure')}
          disabled={disabled}
          variant="ghost"
        />
        <Button
          label="表格"
          icon={<Table2 size={17} aria-hidden="true" />}
          onActivate={() => insertType('table')}
          disabled={disabled}
          variant="ghost"
        />
      </div>
      {details && (
        <InsertDetailsDialog
          kind={details.kind}
          id={details.id}
          readImage={readImage}
          onSubmit={handleDetailedInsert}
          onClose={() => setDetails(undefined)}
        />
      )}
    </>
  );
}
