import { BlockNoteView } from '@blocknote/ariakit';
import {
  BlockNoteSchema,
  createHeadingBlockSpec,
  defaultBlockSpecs,
  defaultStyleSpecs,
} from '@blocknote/core';
import { zh } from '@blocknote/core/locales';
import {
  BasicTextStyleButton,
  BlockTypeSelect,
  CreateLinkButton,
  FormattingToolbar,
  FormattingToolbarController,
  useCreateBlockNote,
} from '@blocknote/react';
import { useLayoutEffect, useRef } from 'react';
import '@blocknote/ariakit/style.css';

const schema = BlockNoteSchema.create({
  styleSpecs: {
    bold: defaultStyleSpecs.bold,
    italic: defaultStyleSpecs.italic,
    strike: defaultStyleSpecs.strike,
    code: defaultStyleSpecs.code,
  },
  blockSpecs: {
    paragraph: defaultBlockSpecs.paragraph,
    heading: createHeadingBlockSpec({ levels: [1, 2, 3] }),
    bulletListItem: defaultBlockSpecs.bulletListItem,
    numberedListItem: defaultBlockSpecs.numberedListItem,
    checkListItem: defaultBlockSpecs.checkListItem,
    quote: defaultBlockSpecs.quote,
    codeBlock: defaultBlockSpecs.codeBlock,
    divider: defaultBlockSpecs.divider,
  },
});

interface Props {
  readonly markdown: string;
  readonly editable: boolean;
  readonly label: string;
  readonly onChange: (markdown: string) => void;
  readonly onFormatting: (commands: DocumentFormatCommands) => void;
}

export interface DocumentFormatCommands {
  readonly undo: () => void;
  readonly redo: () => void;
  readonly bold: () => void;
  readonly italic: () => void;
}

function DocumentInlineToolbar() {
  return (
    <FormattingToolbar>
      <BlockTypeSelect />
      <BasicTextStyleButton basicTextStyle="bold" />
      <BasicTextStyleButton basicTextStyle="italic" />
      <BasicTextStyleButton basicTextStyle="strike" />
      <BasicTextStyleButton basicTextStyle="code" />
      <CreateLinkButton />
    </FormattingToolbar>
  );
}

export default function DocumentMarkdownEditor({
  markdown,
  editable,
  label,
  onChange,
  onFormatting,
}: Props) {
  const editor = useCreateBlockNote({ schema, dictionary: zh });
  const applied = useRef<string | undefined>(undefined);
  const replacing = useRef(false);

  useLayoutEffect(() => {
    if (applied.current === markdown) {
      return;
    }

    applied.current = markdown;
    const blocks = markdown ? editor.tryParseMarkdownToBlocks(markdown) : [];

    replacing.current = true;
    editor.replaceBlocks(editor.document, blocks.length > 0 ? blocks : [{ type: 'paragraph' }]);
    replacing.current = false;
  }, [editor, markdown]);

  return (
    <BlockNoteView
      className="document-rich-text"
      editor={editor}
      editable={editable}
      theme="light"
      aria-label={label}
      slashMenu={false}
      sideMenu={false}
      formattingToolbar={false}
      onFocusCapture={() =>
        onFormatting({
          undo: () => {
            editor.undo();
            editor.focus();
          },
          redo: () => {
            editor.redo();
            editor.focus();
          },
          bold: () => {
            editor.toggleStyles({ bold: true });
            editor.focus();
          },
          italic: () => {
            editor.toggleStyles({ italic: true });
            editor.focus();
          },
        })
      }
      onChange={() => {
        if (replacing.current || !editable) {
          return;
        }

        const next = editor.blocksToMarkdownLossy();
        if (next !== applied.current) {
          applied.current = next;
          onChange(next);
        }
      }}
    >
      <FormattingToolbarController formattingToolbar={DocumentInlineToolbar} />
    </BlockNoteView>
  );
}
