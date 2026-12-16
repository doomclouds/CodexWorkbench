import './WorkNoteHint.css';

export interface WorkNoteHintProps {
  readonly children: string;
}

export function WorkNoteHint({ children }: WorkNoteHintProps) {
  return (
    <span className="work-note-hint" role="status">
      {children}
    </span>
  );
}
