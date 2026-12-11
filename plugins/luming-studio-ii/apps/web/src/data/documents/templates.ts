import type { DocumentBlock } from '@codexworkbench/luming-studio-ii-contracts/documents/model';

export function documentTemplateBlocks(template: 'blank' | 'plan'): readonly DocumentBlock[] {
  if (template === 'blank') {
    return [];
  }

  return [
    { id: 'scope', kind: 'heading', level: 1, text: '目标与范围' },
    { id: 'design', kind: 'heading', level: 1, text: '设计决定' },
    { id: 'sources', kind: 'heading', level: 2, text: '设计依据' },
    { id: 'questions', kind: 'heading', level: 2, text: '待决定事项' },
    { id: 'delivery', kind: 'heading', level: 1, text: '实施任务与验收' },
  ];
}
