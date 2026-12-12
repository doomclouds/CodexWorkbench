import { useRef, useState } from 'react';
import type { WhiteboardEditorFeatures } from './board-features.js';

type Panel = 'export' | 'history' | 'suggestions';
interface OpenPanel {
  readonly kind: Panel;
  readonly anchor: HTMLButtonElement;
}

export function useBoardPanels(features: WhiteboardEditorFeatures) {
  const suggestionTrigger = useRef<HTMLButtonElement>(null);
  const [lanSharing, setLanSharing] = useState(false);
  const [panel, setPanel] = useState<OpenPanel>();
  const [historyPreview, setHistoryPreview] = useState(false);
  const [feedbackAnchor, setFeedbackAnchor] = useState<HTMLButtonElement | null>(null);
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [suggestionPreview, setSuggestionPreview] = useState(false);
  const [participantsOpen, setParticipantsOpen] = useState(false);

  function close(kind: Panel) {
    setPanel((current) => (current?.kind === kind ? undefined : current));
    if (kind === 'suggestions') {
      setSuggestionPreview(false);
    }
  }

  function toggle(kind: Panel) {
    return (anchor: HTMLButtonElement) => {
      setParticipantsOpen(false);
      setFeedbackOpen(false);
      if (kind !== 'suggestions') {
        setSuggestionPreview(false);
      }

      setPanel((current) =>
        current?.kind === kind && current.anchor === anchor ? undefined : { kind, anchor },
      );
    };
  }

  function toggleFeedback(anchor: HTMLButtonElement) {
    setParticipantsOpen(false);
    setPanel(undefined);
    setSuggestionPreview(false);
    setFeedbackAnchor(anchor);
    setFeedbackOpen((open) => !open);
  }

  function closeAll() {
    setPanel(undefined);
    setSuggestionPreview(false);
    setFeedbackOpen(false);
    setParticipantsOpen(false);
  }

  function changeParticipantsOpen(open: boolean) {
    if (open) {
      closeAll();
    }

    setParticipantsOpen(open);
  }

  function restoreSuggestionsFocus() {
    suggestionTrigger.current?.focus({ preventScroll: true });
  }

  const previewing = historyPreview || suggestionPreview;
  const standaloneSuggestions = features.renderSuggestions && !features.renderFeedback;
  return {
    actions: {
      onOpenShare: features.renderExport && !previewing ? toggle('export') : undefined,
      onOpenHistory: features.renderHistory ? toggle('history') : undefined,
      onToggleFeedback: features.renderFeedback ? toggleFeedback : undefined,
      onOpenSuggestions: standaloneSuggestions ? toggle('suggestions') : undefined,
    },
    suggestionTrigger,
    restoreSuggestionsFocus,
    lanSharing,
    setLanSharing,
    exportAnchor: panel?.kind === 'export' ? panel.anchor : undefined,
    historyAnchor: panel?.kind === 'history' ? panel.anchor : null,
    historyPreview,
    feedbackAnchor,
    feedbackOpen,
    suggestionAnchor: panel?.kind === 'suggestions' ? panel.anchor : null,
    previewing,
    participantsOpen,
    changeParticipantsOpen,
    closeSuggestions: () => close('suggestions'),
    setSuggestionPreview,
    closeExport: () => close('export'),
    closeHistory: () => close('history'),
    closeAll,
    setHistoryPreview,
    setFeedbackOpen,
  };
}
