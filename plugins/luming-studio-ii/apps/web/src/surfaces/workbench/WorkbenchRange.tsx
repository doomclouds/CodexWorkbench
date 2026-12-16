import { Check, ChevronDown } from 'lucide-react';
import { WorkbenchMenu, useActionMenu } from './WorkbenchMenu.js';
import type { SearchRange } from './useWorkbenchProject.js';

const choices = [
  ['folder', '当前文件夹'],
  ['subtree', '当前文件夹及子目录'],
  ['project', '整个项目'],
  ['global', '全部作品'],
] as const;

export function WorkbenchRange({
  range,
  project,
  onChange,
  onGlobal,
}: {
  readonly range?: SearchRange;
  readonly project: boolean;
  readonly onChange: (next: SearchRange) => void;
  readonly onGlobal: () => void;
}) {
  const { menu, trigger, activate } = useActionMenu();
  const current = range ?? 'project';
  const label = choices.find(([key]) => key === current)?.[1];
  return (
    <>
      <button
        type="button"
        className="studio-space-range"
        aria-label="筛选范围"
        title={label}
        {...trigger}
      >
        <span>{label}</span>
        <ChevronDown size={15} />
      </button>
      {menu && (
        <WorkbenchMenu {...menu} align="start" label="筛选范围">
          {choices.map(([key, text]) => {
            const needsFolder = key === 'folder' || key === 'subtree';
            const unavailable = key === 'project' && !project;
            if (unavailable || (!range && needsFolder)) {
              return null;
            }

            return (
              <button
                type="button"
                key={key}
                role="menuitemradio"
                aria-checked={current === key}
                onClick={() => activate(key === 'global' ? onGlobal : () => onChange(key))}
              >
                <span>{text}</span>
                {current === key && <Check size={14} />}
              </button>
            );
          })}
        </WorkbenchMenu>
      )}
    </>
  );
}
