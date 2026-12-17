import { BlockNoteView } from '@blocknote/ariakit';
import {
  BlockNoteEditor,
  BlockNoteSchema,
  PlaceholderExtension,
  cleanHTMLToMarkdown,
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

const parser = BlockNoteEditor.create({ schema, dictionary: zh });
const placeholder = PlaceholderExtension({ placeholders: zh.placeholders });

function createEditor(markdown: string) {
  const blocks = markdown ? parser.tryParseMarkdownToBlocks(markdown) : [];
  const filled =
    blocks.length > 0 && blocks.every((block) => !block.children.length && block.content?.length);

  const editor = BlockNoteEditor.create({
    schema,
    dictionary: zh,
    initialContent: blocks.length ? blocks : undefined,
    disableExtensions: filled ? ['placeholder'] : [],
  });

  type Blocks = typeof editor.document;
  let chunks: { blocks: Blocks; html: string }[] = [];
  const size = 32;

  function exportMarkdown() {
    const blocks = editor.document;
    if (
      blocks.length <= size ||
      blocks.some((block) => block.type !== 'paragraph' || block.children.length)
    ) {
      chunks = [];
      return editor.blocksToMarkdownLossy(blocks);
    }
    const next: typeof chunks = [];
    for (let offset = 0; offset < blocks.length; offset += size) {
      const previous = chunks[next.length];
      const part = blocks.slice(offset, offset + size);
      if (
        previous &&
        previous.blocks.length === part.length &&
        part.every((block, index) => block === previous.blocks[index])
      ) {
        next.push(previous);
      } else {
        next.push({ blocks: part, html: editor.blocksToHTMLLossy(part) });
      }
    }
    chunks = next;
    return cleanHTMLToMarkdown(chunks.map((part) => part.html).join(''));
  }

  function resetExport() {
    chunks = [];
  }

  return { editor, exportMarkdown, resetExport };
}

function enablePlaceholder(editor: typeof schema.BlockNoteEditor) {
  if (!editor.getExtension(PlaceholderExtension) && !editor.getExtension('documentPlaceholder')) {
    editor.registerExtension((context) => ({
      ...placeholder(context),
      key: 'documentPlaceholder',
    }));
  }
}

export default function DocumentMarkdownEditor({
  markdown,
  editable,
  label,
  onChange,
  onFormatting,
}: Props) {
  const [{ editor, exportMarkdown, resetExport }] = useState(() => createEditor(markdown));
  const applied = useRef(markdown);
  const replacing = useRef(false);

  useLayoutEffect(() => {
    if (applied.current === markdown) {
      return;
    }

    replacing.current = true;
    try {
      resetExport();
      enablePlaceholder(editor);
      const blocks = markdown ? editor.tryParseMarkdownToBlocks(markdown) : [];
      editor.replaceBlocks(editor.document, blocks.length ? blocks : [{ type: 'paragraph' }]);
      applied.current = markdown;
    } finally {
      replacing.current = false;
    }
  }, [editor, markdown, resetExport]);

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
      onFocusCapture={() => {
        enablePlaceholder(editor);
        onFormatting({
          undo: command(() => editor.undo()),
          redo: command(() => editor.redo()),
          bold: command(() => editor.toggleStyles({ bold: true })),
          italic: command(() => editor.toggleStyles({ italic: true })),
        });
      }}
      onChange={() => {
        if (replacing.current || !editable) {
          return;
        }

        const next = exportMarkdown();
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
