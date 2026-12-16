import { Check } from 'lucide-react';
import type { CanvasPlacement } from '../../ui/domain/canvas/index.js';

const papers = [
  ['浅黄', '#FCE9C2'],
  ['柠檬黄', '#FFE670'],
  ['浅橙', '#FFCE9E'],
  ['橙色', '#FFAD69'],
  ['珊瑚粉', '#FFB7AD'],
  ['西瓜红', '#FF747E'],
  ['浅粉', '#FFBAF3'],
  ['桃粉', '#FF86D6'],
  ['薰衣草', '#CDC4FF'],
  ['紫色', '#B29AFF'],
  ['浅蓝', '#B5D5FF'],
  ['天蓝', '#91BDFA'],
  ['冰蓝', '#BFF0FF'],
  ['青蓝', '#8AE4FF'],
  ['薄荷', '#B0F5ED'],
  ['碧绿', '#85E8E0'],
  ['浅绿', '#ACF5CE'],
  ['绿色', '#6BDE9A'],
  ['黄绿', '#DAF49B'],
  ['草绿', '#B0EB62'],
  ['白色', '#FCFCFA'],
  ['浅灰', '#D7D7D2'],
  ['灰色', '#A6A69F'],
  ['炭黑', '#292924'],
] as const;

interface NoteChoicesProps {
  readonly note: CanvasPlacement;
  readonly onPick: (note: CanvasPlacement) => void;
}

export function NoteChoices({ note, onPick }: NoteChoicesProps) {
  return (
    <div className="whiteboard-editor__papers" role="group" aria-label="便签纸色">
      {papers.map(([label, fill]) => (
        <button
          key={fill}
          type="button"
          title={label}
          aria-label={'便签 ' + label}
          aria-pressed={note.fill === fill}
          style={{ backgroundColor: fill }}
          onClick={() => onPick({ ...note, fill })}
        >
          {note.fill === fill && <Check size={18} />}
        </button>
      ))}
    </div>
  );
}
