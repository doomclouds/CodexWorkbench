import { BlockNoteView } from '@blocknote/ariakit';
import {
  BlockNoteEditor,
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
} from '@blocknote/react';
import { useLayoutEffect, useRef, useState } from 'react';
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

function replaceMarkdown(editor: typeof schema.BlockNoteEditor, markdown: string) {
  const blocks = markdown ? editor.tryParseMarkdownToBlocks(markdown) : [];
  editor.replaceBlocks(editor.document, blocks.length > 0 ? blocks : [{ type: 'paragraph' }]);
}

export default function DocumentMarkdownEditor({
  markdown,
  editable,
  label,
  onChange,
  onFormatting,
}: Props) {
  const [editor] = useState(() => {
    const instance = BlockNoteEditor.create({ schema, dictionary: zh });
    if (markdown) {
      replaceMarkdown(instance, markdown);
    }

    return instance;
  });
  const applied = useRef(markdown);
  const replacing = useRef(false);

  useLayoutEffect(() => {
    if (applied.current === markdown) {
      return;
    }

    replacing.current = true;
    try {
      replaceMarkdown(editor, markdown);
      applied.current = markdown;
    } finally {
      replacing.current = false;
    }
  }, [editor, markdown]);

  function command(apply: () => void) {
    return () => {
      apply();
      editor.focus();
    };
  }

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
          undo: command(() => editor.undo()),
          redo: command(() => editor.redo()),
          bold: command(() => editor.toggleStyles({ bold: true })),
          italic: command(() => editor.toggleStyles({ italic: true })),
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
