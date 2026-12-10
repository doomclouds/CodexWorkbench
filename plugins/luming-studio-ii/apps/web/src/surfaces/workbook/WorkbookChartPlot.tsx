import { useEffect, useRef } from 'react';
import { BarChart, LineChart, PieChart } from 'echarts/charts';
import { GridComponent, LegendComponent, TooltipComponent } from 'echarts/components';
import {
  init,
  use as registerCharts,
  type EChartsCoreOption,
  type EChartsType,
} from 'echarts/core';
import { SVGRenderer } from 'echarts/renderers';
import type { WorkbookChart } from '../../data/workbooks/index.js';
import { readChartSeries } from './chart-range.js';

registerCharts([
  BarChart,
  LineChart,
  PieChart,
  GridComponent,
  LegendComponent,
  TooltipComponent,
  SVGRenderer,
]);

interface WorkbookChartPlotProps {
  readonly title: string;
  readonly type: WorkbookChart['type'];
  readonly data: ReturnType<typeof readChartSeries>;
}

const palette = ['#bb7812', '#287675', '#607f9c', '#8d567a', '#53714d', '#9d5541'];

function pieSeries({ categories, series }: WorkbookChartPlotProps['data']) {
  const first = series[0];
  return [
    {
      type: 'pie',
      radius: ['0%', '66%'],
      center: ['50%', '44%'],
      label: { show: false },
      name: first?.name,
      stillShowZeroSum: false,
      data: categories.map((name, index) => ({
        name,
        value: Math.max(0, first?.values[index] ?? 0),
      })),
    },
  ];
}

function cartesianOptions({ data, type }: WorkbookChartPlotProps): EChartsCoreOption {
  const horizontal = type === 'bar';
  const category = {
    type: 'category',
    data: data.categories,
    inverse: horizontal,
    axisLabel: { color: 'currentColor', ellipsis: '…', overflow: 'truncate', width: 65 },
  };
  const value = {
    type: 'value',
    axisLabel: { color: 'currentColor', hideOverlap: true },
    splitLine: { lineStyle: { color: '#82919044' } },
  };

  return {
    grid: { outerBoundsMode: 'same', left: 52, right: 16, top: 15, bottom: 48 },
    xAxis: horizontal ? value : category,
    yAxis: horizontal ? category : value,
    series: data.series.map(({ name, values }) => ({
      type: type === 'line' ? 'line' : 'bar',
      name,
      data: values,
      connectNulls: false,
      symbolSize: 5,
    })),
  };
}

function plotOptions(props: WorkbookChartPlotProps): EChartsCoreOption {
  const pie = props.type === 'pie';
  const geometry = pie ? { series: pieSeries(props.data) } : cartesianOptions(props);

  return {
    ...geometry,
    backgroundColor: 'transparent',
    color: palette,
    animation: false,
    textStyle: { color: 'currentColor', fontSize: 11 },
    tooltip: {
      trigger: pie ? 'item' : 'axis',
      renderMode: 'richText',
      confine: true,
    },
    legend: {
      type: 'scroll',
      icon: 'roundRect',
      itemWidth: 12,
      itemHeight: 8,
      bottom: 4,
      textStyle: { color: 'currentColor' },
    },
  };
}

export default function WorkbookChartPlot({ title, type, data }: WorkbookChartPlotProps) {
  const container = useRef<HTMLDivElement>(null);
  const chart = useRef<EChartsType>(null);

  useEffect(() => {
    const element = container.current;
    if (!element) {
      return;
    }

    const instance = init(element, undefined, { renderer: 'svg' });
    chart.current = instance;
    const observer = new ResizeObserver(() => instance.resize());
    observer.observe(element);

    return () => {
      observer.disconnect();
      instance.dispose();
      chart.current = null;
    };
  }, []);

  useEffect(
    () => chart.current?.setOption(plotOptions({ title, type, data }), { notMerge: true }),
    [data, title, type],
  );

  return (
    <div
      ref={container}
      className="workbook-chart__plot"
      role="img"
      aria-label={title + ' · 数据图'}
    />
  );
}
