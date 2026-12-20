import { BlockNoteView } from '@blocknote/ariakit';
import {
  BlockNoteEditor,
  BlockNoteSchema,
  PlaceholderExtension,
  cleanHTMLToMarkdown,
  createHeadingBlockSpec,
  defaultBlockSpecs,
  defaultStyleSpecs,
  editorHasBlockWithType,
} from '@blocknote/core';
import { zh } from '@blocknote/core/locales';
import {
  BasicTextStyleButton,
  blockTypeSelectItems,
  CreateLinkButton,
  FormattingToolbar,
  FormattingToolbarController,
  useBlockNoteEditor,
  useComponentsContext,
  useEditorState,
} from '@blocknote/react';
import { useCallback, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { matchMarkdownHeadings, type MarkdownHeading } from './document-outline-headings.js';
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
    heading: createHeadingBlockSpec({ levels: [1, 2, 3, 4, 5, 6] }),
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
  readonly selecting: boolean;
  readonly label: string;
  readonly onChange: (markdown: string) => void;
  readonly onFormatting: (commands: DocumentFormatCommands) => void;
  readonly onHeadings: (headings: readonly MarkdownHeading[]) => void;
}

export interface DocumentFormatCommands {
  readonly undo: () => void;
  readonly redo: () => void;
  readonly bold: () => void;
  readonly italic: () => void;
}

function DocumentBlockTypeSelect() {
  const components = useComponentsContext();
  const editor = useBlockNoteEditor();
  const selected = useEditorState({
    editor,
    selector: ({ editor }) =>
      editor.getSelection()?.blocks ?? [editor.getTextCursorPosition().block],
  });
  const first = selected[0];
  if (!components || !first || !editor.isEditable) {
    return null;
  }

  const entries = blockTypeSelectItems(editor.dictionary)
    .filter((item) => editorHasBlockWithType(editor, item.type, {}))
    .map((item) => {
      const unavailable = item.props?.isToggleable === true;
      const Icon = item.icon;
      return {
        text: item.name + (unavailable ? '（暂不可保存）' : ''),
        icon: <Icon size={16} />,
        isSelected:
          first.type === item.type &&
          Object.entries(item.props ?? {}).every(([name, value]) => first.props[name] === value),
        onClick: () => {
          editor.focus();
          if (!unavailable) {
            editor.transact(() => {
              for (const block of selected) {
                editor.updateBlock(block, {
                  type: item.type as typeof first.type,
                  props: item.props ?? {},
                });
              }
            });
          }
        },
        isDisabled: unavailable,
      };
    });

  if (!entries.some(({ isSelected }) => isSelected)) {
    return null;
  }

  return <components.FormattingToolbar.Select className="bn-select" items={entries} />;
}

function DocumentInlineToolbar() {
  return (
    <FormattingToolbar>
      <DocumentBlockTypeSelect />
      <BasicTextStyleButton basicTextStyle="bold" />
      <BasicTextStyleButton basicTextStyle="italic" />
      <BasicTextStyleButton basicTextStyle="strike" />
      <BasicTextStyleButton basicTextStyle="code" />
      <CreateLinkButton />
    </FormattingToolbar>
  );
}

const dictionary = { ...zh, placeholders: { ...zh.placeholders, default: '输入正文' } };
const parser = BlockNoteEditor.create({ schema, dictionary });
const placeholder = PlaceholderExtension({ placeholders: dictionary.placeholders });

function createEditor(markdown: string) {
  const blocks = markdown ? parser.tryParseMarkdownToBlocks(markdown) : [];
  const filled =
    blocks.length > 0 && blocks.every((block) => !block.children.length && block.content?.length);

  const editor = BlockNoteEditor.create({
    schema,
    dictionary,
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

function headingMarkdown(
  editor: typeof schema.BlockNoteEditor,
  block: Extract<(typeof editor.document)[number], { type: 'heading' }>,
) {
  return editor
    .blocksToMarkdownLossy([{ ...block, children: [] }])
    .trim()
    .replace(/^#{1,6}[ \t]*/, '');
}

function collectHeadings(
  editor: typeof schema.BlockNoteEditor,
  markdown: string,
): MarkdownHeading[] {
  const headings: (MarkdownHeading & { markdown: string })[] = [];
  function visit(blocks: typeof editor.document) {
    for (const block of blocks) {
      if (block.type === 'heading') {
        const text = block.content
          .map((inline) =>
            inline.type === 'text' ? inline.text : inline.content.map((part) => part.text).join(''),
          )
          .join('');
        headings.push({ level: block.props.level, text, markdown: headingMarkdown(editor, block) });
      }
      visit(block.children);
    }
  }
  visit(editor.document);
  return matchMarkdownHeadings(markdown, headings, (source) => {
    const [block, ...other] = parser.tryParseMarkdownToBlocks(source);
    if (block?.type === 'heading' && other.length === 0) {
      return {
        level: block.props.level,
        markdown: headingMarkdown(parser, block),
      };
    }
  });
}

export default function DocumentMarkdownEditor({
  markdown,
  editable,
  selecting,
  label,
  onChange,
  onFormatting,
  onHeadings,
}: Props) {
  const [{ editor, exportMarkdown, resetExport }] = useState(() => createEditor(markdown));
  const applied = useRef(markdown);
  const replacing = useRef(false);
  const pendingLink = useRef<
    { observer: MutationObserver; reveal: () => void; frame: number | undefined } | undefined
  >(undefined);
  const handlePendingLinkCancel = useCallback(() => {
    pendingLink.current?.observer.disconnect();
    if (pendingLink.current?.frame !== undefined) {
      cancelAnimationFrame(pendingLink.current.frame);
    }
    pendingLink.current = undefined;
  }, []);

  function handleLinkSelectionChange() {
    pendingLink.current?.reveal();
  }

  useLayoutEffect(() => handlePendingLinkCancel, [handlePendingLinkCancel]);

  function handleLinkShortcut(event: KeyboardEvent<HTMLDivElement>) {
    handlePendingLinkCancel();
    if (event.nativeEvent.isComposing) {
      return;
    }

    const shortcut =
      (event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === 'k';
    const editing =
      event.target instanceof Element && event.target.closest('[contenteditable="true"]');

    if (!shortcut || !editing) {
      return;
    }

    const selected = editing.ownerDocument.getSelection()?.toString() || editor.getSelectedText();
    if (!selected) {
      return;
    }

    event.preventDefault();
    event.stopPropagation();
    const portal = editor.portalElement;
    if (!portal) {
      return;
    }

    function linkButton() {
      return portal?.querySelector<HTMLButtonElement>(
        'button[aria-label="' + dictionary.formatting_toolbar.link.tooltip + '"]',
      );
    }
    const pending = {
      observer: new MutationObserver(reveal),
      frame: undefined as number | undefined,
      reveal,
    };
    pendingLink.current = pending;
    pending.observer.observe(portal, { childList: true, subtree: true });

    function activate() {
      const button = linkButton();
      handlePendingLinkCancel();
      if (button && editor.getSelectedText() === selected) {
        button.click();
      }
    }

    function reveal() {
      if (pending.frame !== undefined || !linkButton() || editor.getSelectedText() !== selected) {
        return;
      }

      pending.frame = requestAnimationFrame(() => {
        pending.frame = requestAnimationFrame(activate);
      });
    }
    reveal();
  }

  useLayoutEffect(() => {
    onHeadings(collectHeadings(editor, applied.current));
  }, [editor, onHeadings]);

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
      onHeadings(collectHeadings(editor, markdown));
    } finally {
      replacing.current = false;
    }
  }, [editor, markdown, resetExport, onHeadings]);

  function command(apply: () => void) {
    return () => {
      apply();
      editor.focus();
    };
  }

  if (selecting) {
    return null;
  }

  return (
    <BlockNoteView
      className="document-rich-text"
      editor={editor}
      editable={editable}
      theme="light"
      portalElements={{ default: null }}
      aria-label={label}
      slashMenu={false}
      sideMenu={false}
      formattingToolbar={false}
      onKeyDownCapture={handleLinkShortcut}
      onPointerDownCapture={handlePendingLinkCancel}
      onBlurCapture={handlePendingLinkCancel}
      onSelectionChange={handleLinkSelectionChange}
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
        onHeadings(collectHeadings(editor, next));
        if (next !== applied.current) {
          applied.current = next;
          onChange(next);
        }
      }}
    >
      <FormattingToolbarController
        formattingToolbar={DocumentInlineToolbar}
        floatingUIOptions={{ useTransitionStylesProps: { initial: { opacity: 1 } } }}
      />
    </BlockNoteView>
  );
}
