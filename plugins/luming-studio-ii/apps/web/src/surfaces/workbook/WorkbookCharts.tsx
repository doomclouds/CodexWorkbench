import {
  lazy,
  Suspense,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type MouseEvent,
} from 'react';
import { ChartNoAxesColumn, Pencil, Trash2 } from 'lucide-react';
import type { WorkbookChart, WorkbookChartType } from '../../data/workbooks/index.js';
import { AnchoredPopover, Button, Dialog, Select, TextField } from '../../ui/base/index.js';
import type { TextFieldHandle } from '../../ui/base/index.js';
import {
  chartCellAddress,
  chartRangeAddress,
  isChartRange,
  nextChartPosition,
  parseChartCell,
  parseChartRange,
  readChartSeries,
  type ReadChartCell,
} from './chart-range.js';
import {
  useWorkbookChartMotion,
  type ChartPoint,
  type WorkbookChartViewport,
} from './workbook-chart-motion.js';
import './workbook-charts.css';

const ChartPlot = lazy(() => import('./WorkbookChartPlot.js'));

type UpdateCharts = (charts: readonly WorkbookChart[]) => void;
type ChartPosition = WorkbookChart['position'];
type ChartPositionResolver = (point: ChartPoint) => ChartPosition | undefined;
interface ChartAnchor extends ChartPoint {
  readonly visible?: boolean;
}
type ChartAnchorResolver = (position: ChartPosition) => ChartAnchor | undefined;

const chartTypes = [
  { id: 'column', label: '柱状图' },
  { id: 'bar', label: '条形图' },
  { id: 'line', label: '折线图' },
  { id: 'pie', label: '饼图' },
] as const satisfies readonly { readonly id: WorkbookChartType; readonly label: string }[];

function chartLabel(type: WorkbookChartType): string {
  return chartTypes.find((item) => item.id === type)?.label ?? '图表';
}

interface ChartFormDraft {
  readonly title: string;
  readonly type: WorkbookChartType;
  readonly range: string;
  readonly anchor: string;
}

function WorkbookChartDialog({
  chart,
  type,
  automaticPosition,
  onApply,
  onClose,
  restoreFocus,
}: {
  readonly chart?: WorkbookChart;
  readonly type: WorkbookChartType;
  readonly automaticPosition: (range: WorkbookChart['source']) => WorkbookChart['position'];
  readonly onApply: (chart: Omit<WorkbookChart, 'id'>) => void;
  readonly onClose: () => void;
  readonly restoreFocus: () => void;
}) {
  const [draft, setDraft] = useState<ChartFormDraft>({
    title: chart?.title ?? chartLabel(type),
    type,
    range: chart ? chartRangeAddress(chart.source) : '',
    anchor: chart ? chartCellAddress(chart.position) : '',
  });
  const [validation, setValidation] = useState('');
  const title = useRef<TextFieldHandle>(null);
  const range = useRef<TextFieldHandle>(null);

  function handleSubmit() {
    const source = parseChartRange(draft.range);
    if (!source) {
      setValidation('请输入含标题与分类列的范围，例如 A1:E8。');
      return;
    }

    const position = draft.anchor.trim() ? parseChartCell(draft.anchor) : automaticPosition(source);

    if (!position) {
      setValidation('请输入图表左上角的单元格地址，例如 F2。');
      return;
    }

    if (!draft.title.trim() || draft.title.trim().length > 200) {
      setValidation('标题须为 1 到 200 个字符。');
      return;
    }

    const keepsPosition =
      chart?.position.row === position.row && chart.position.column === position.column;
    onApply({
      type: draft.type,
      title: draft.title.trim(),
      source,
      position: keepsPosition ? chart.position : position,
    });
  }

  function handleInputEnter(event: KeyboardEvent<HTMLDivElement>) {
    if (
      event.key === 'Enter' &&
      !event.nativeEvent.isComposing &&
      event.target instanceof HTMLInputElement
    ) {
      event.preventDefault();
      handleSubmit();
    }
  }

  function handleTypeChange(id: string) {
    const next = chartTypes.find((item) => item.id === id);
    if (next) {
      setDraft((current) => ({ ...current, type: next.id }));
    }
  }

  return (
    <Dialog
      open
      title={chart ? '编辑图表' : '设置图表数据'}
      closeLabel="关闭图表设置"
      onRequestClose={onClose}
      initialFocus={() => (chart ? title : range).current?.focus()}
      restoreFocus={restoreFocus}
    >
      <div className="workbook-chart-form" onKeyDown={handleInputEnter}>
        <TextField
          ref={title}
          label="图表标题"
          value={draft.title}
          onValueChange={(value) => setDraft((current) => ({ ...current, title: value }))}
        />
        <Select
          label="图表类型"
          value={draft.type}
          options={chartTypes}
          onValueChange={handleTypeChange}
        />
        <TextField
          ref={range}
          label="数据范围"
          placeholder="A1:E8"
          description="首行为标题，首列为分类。"
          value={draft.range}
          onValueChange={(value) => setDraft((current) => ({ ...current, range: value }))}
        />
        <TextField
          label="图表位置"
          placeholder="自动"
          value={draft.anchor}
          onValueChange={(value) => setDraft((current) => ({ ...current, anchor: value }))}
        />
        {validation && <p role="alert">{validation}</p>}
        <div className="workbook-chart-form__actions">
          <Button label="取消" onActivate={onClose} />
          <Button label={chart ? '应用' : '插入图表'} variant="primary" onActivate={handleSubmit} />
        </div>
      </div>
    </Dialog>
  );
}

interface WorkbookChartToolbarProps {
  readonly selection: WorkbookChart['source'] | undefined;
  readonly charts: readonly WorkbookChart[];
  readonly onChange: UpdateCharts;
  readonly createId: () => string;
  readonly minimumPosition?: WorkbookChart['position'] | undefined;
  readonly disabled?: boolean | undefined;
}

interface ChartPickerAnchor {
  readonly trigger: HTMLButtonElement;
  readonly root: HTMLElement | null;
}

export function WorkbookChartToolbar({
  selection,
  charts,
  onChange,
  createId,
  minimumPosition,
  disabled,
}: WorkbookChartToolbarProps) {
  const trigger = useRef<HTMLButtonElement>(null);
  const firstType = useRef<HTMLButtonElement>(null);
  const [anchor, setAnchor] = useState<ChartPickerAnchor | null>(null);
  const [draft, setDraft] = useState<WorkbookChartType>();

  function restoreTrigger() {
    trigger.current?.focus({ preventScroll: true });
  }

  function handleTogglePicker(event: MouseEvent<HTMLButtonElement>) {
    const button = event.currentTarget;
    setAnchor(anchor ? null : { trigger: button, root: button.closest('.workbook-editor') });
  }

  function insertChart(chart: Omit<WorkbookChart, 'id'>) {
    onChange([...charts, { ...chart, id: createId() }]);
  }

  function automaticPosition(range: WorkbookChart['source']) {
    return nextChartPosition(range, charts, minimumPosition);
  }

  function handleChooseChart(type: WorkbookChartType) {
    setAnchor(null);
    if (!isChartRange(selection)) {
      setDraft(type);
      return;
    }

    insertChart({
      type,
      title: chartLabel(type),
      source: selection,
      position: automaticPosition(selection),
    });
  }

  function handleApplyChart(chart: Omit<WorkbookChart, 'id'>) {
    insertChart(chart);
    setDraft(undefined);
  }

  return (
    <>
      <button
        ref={trigger}
        className="workbook-chart-trigger"
        type="button"
        aria-haspopup="dialog"
        aria-expanded={Boolean(anchor)}
        disabled={disabled}
        onClick={handleTogglePicker}
      >
        <ChartNoAxesColumn size={15} aria-hidden="true" />
        插入图表
      </button>
      <AnchoredPopover
        open={Boolean(anchor)}
        anchor={anchor?.trigger ?? null}
        portalRoot={anchor?.root}
        label="插入图表"
        placement="bottom"
        align="end"
        arrow
        onRequestClose={() => setAnchor(null)}
        initialFocus={() => firstType.current?.focus()}
        restoreFocus={restoreTrigger}
      >
        <div className="workbook-chart-picker">
          <h2>插入图表</h2>
          <div className="workbook-chart-picker__options">
            {chartTypes.map(({ id, label }, index) => (
              <button
                key={id}
                ref={index === 0 ? firstType : undefined}
                type="button"
                onClick={() => handleChooseChart(id)}
              >
                <span
                  className="workbook-chart-picker__preview"
                  data-chart-type={id}
                  aria-hidden="true"
                >
                  <i />
                  <i />
                  <i />
                  <i />
                </span>
                {label}
              </button>
            ))}
          </div>
        </div>
      </AnchoredPopover>
      {draft && (
        <WorkbookChartDialog
          type={draft}
          automaticPosition={automaticPosition}
          onApply={handleApplyChart}
          onClose={() => setDraft(undefined)}
          restoreFocus={restoreTrigger}
        />
      )}
    </>
  );
}

function WorkbookChartCard({
  chart,
  readCell,
  onChange,
  onDelete,
  anchor,
  viewport,
  getPositionAt,
  disabled,
}: {
  readonly chart: WorkbookChart;
  readonly readCell: ReadChartCell;
  readonly onChange: (chart: WorkbookChart) => void;
  readonly onDelete: () => void;
  readonly anchor: ChartPoint;
  readonly viewport: WorkbookChartViewport;
  readonly getPositionAt: ChartPositionResolver;
  readonly disabled?: boolean | undefined;
}) {
  const [editing, setEditing] = useState(false);
  const editButton = useRef<HTMLButtonElement>(null);
  const data = useMemo(() => readChartSeries(chart.source, readCell), [chart.source, readCell]);
  const motion = useWorkbookChartMotion({
    anchor,
    viewport,
    position: chart.position,
    getPositionAt,
    disabled,
    onMove: (position) => onChange({ ...chart, position }),
  });
  const style: CSSProperties & Record<`--workbook-chart-${'x' | 'y'}`, string> = {
    '--workbook-chart-x': motion.point.x + 'px',
    '--workbook-chart-y': motion.point.y + 'px',
  };

  function handleApplyChart(update: Omit<WorkbookChart, 'id'>) {
    onChange({ ...update, id: chart.id });
    setEditing(false);
  }

  return (
    <section
      className="workbook-chart"
      aria-label={chart.title}
      data-moving={motion.moving || undefined}
      style={style}
    >
      <header className="workbook-chart__header">
        <h2>
          <button
            className="workbook-chart__move"
            type="button"
            aria-label={'移动图表 · ' + chart.title}
            title="拖动或按方向键移动图表"
            disabled={disabled}
            {...motion.handlers}
          >
            <span className="workbook-chart__title">{chart.title}</span>
            <span>{chartRangeAddress(chart.source)}</span>
          </button>
        </h2>
        <button
          ref={editButton}
          type="button"
          aria-label="编辑图表"
          disabled={disabled}
          onClick={() => setEditing(true)}
        >
          <Pencil size={15} aria-hidden="true" />
        </button>
        <button type="button" aria-label="删除图表" disabled={disabled} onClick={onDelete}>
          <Trash2 size={15} aria-hidden="true" />
        </button>
      </header>
      {data.series.length ? (
        <Suspense fallback={<p role="status">正在绘制图表…</p>}>
          <ChartPlot title={chart.title} type={chart.type} data={data} />
        </Suspense>
      ) : (
        <p role="status">所选范围没有数值。</p>
      )}
      {editing && (
        <WorkbookChartDialog
          chart={chart}
          type={chart.type}
          automaticPosition={(range) => nextChartPosition(range, [])}
          onApply={handleApplyChart}
          onClose={() => setEditing(false)}
          restoreFocus={() => editButton.current?.focus({ preventScroll: true })}
        />
      )}
    </section>
  );
}

interface WorkbookChartLayerProps {
  readonly charts: readonly WorkbookChart[];
  readonly onChange: UpdateCharts;
  readonly readCell: ReadChartCell;
  readonly viewport?: WorkbookChartViewport | undefined;
  readonly getCellPosition?: ChartAnchorResolver | undefined;
  readonly getPositionAt?: ChartPositionResolver | undefined;
  readonly disabled?: boolean | undefined;
}

export function WorkbookChartLayer({
  charts,
  onChange,
  readCell,
  viewport,
  getCellPosition,
  getPositionAt,
  disabled,
}: WorkbookChartLayerProps) {
  const geometryAvailable = viewport && getCellPosition && getPositionAt;
  if (!charts.length || !geometryAvailable) {
    return null;
  }

  const { left, top, width, height, scale = 1 } = viewport;
  const style: CSSProperties & Record<'--workbook-chart-scale', number> = {
    left,
    top,
    width,
    height,
    '--workbook-chart-scale': scale,
  };

  return (
    <div className="workbook-chart-layer" style={style}>
      {charts.flatMap((chart) => {
        const anchor = getCellPosition(chart.position);
        if (!anchor || anchor.visible === false) {
          return [];
        }

        return [
          <WorkbookChartCard
            key={chart.id}
            chart={chart}
            readCell={readCell}
            anchor={anchor}
            viewport={viewport}
            getPositionAt={getPositionAt}
            disabled={disabled}
            onChange={(update) =>
              onChange(charts.map((item) => (item.id === chart.id ? update : item)))
            }
            onDelete={() => onChange(charts.filter((item) => item.id !== chart.id))}
          />,
        ];
      })}
    </div>
  );
}
