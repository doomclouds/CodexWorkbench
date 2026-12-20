import type { DocumentBlock } from '../../data/documents/index.js';

export interface MarkdownHeading {
  readonly level: number;
  readonly text: string;
  readonly sourceOffset?: number;
}

interface SourceHeading {
  readonly level: number;
  readonly markdown: string;
  readonly source: string;
  readonly sourceOffset: number;
}

function sourceHeadings(markdown: string) {
  const headings: SourceHeading[] = [];
  let offset = 0;
  let fence: string | undefined;
  let previous: { markdown: string; sourceOffset: number } | undefined;
  for (const rawLine of markdown.split('\n')) {
    const line = rawLine.trimEnd();
    const fenceMarker = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);
    const heading = /^ {0,3}(#{1,6})(?:[ \t]+(.*)|$)/.exec(line);
    if (fence) {
      const closes =
        fenceMarker && fenceMarker[1]![0] === fence[0] && fenceMarker[1]!.length >= fence.length;

      if (closes && !fenceMarker[2]) {
        fence = undefined;
      }
      previous = undefined;
    } else if (fenceMarker) {
      fence = fenceMarker[1];
      previous = undefined;
    } else if (heading) {
      headings.push({
        level: heading[1]!.length,
        markdown: (heading[2] ?? '').replace(/[ \t]+#+$/, '').trim(),
        source: line.trimStart(),
        sourceOffset: offset,
      });
      previous = undefined;
    } else if (previous && /^ {0,3}(=+|-+)$/.test(line)) {
      headings.push({
        ...previous,
        level: line.trimStart()[0] === '=' ? 1 : 2,
        source: previous.markdown + '\n' + line.trimStart(),
      });
      previous = undefined;
    } else {
      previous =
        line.trim() && !/^ {4}|^\t/.test(line)
          ? { markdown: line.trim(), sourceOffset: offset }
          : undefined;
    }
    offset += rawLine.length + 1;
  }

  return headings;
}

export function matchMarkdownHeadings(
  markdown: string,
  rendered: readonly (MarkdownHeading & { readonly markdown: string })[],
  parseHeading: (source: string) => { level: number; markdown: string } | undefined,
): MarkdownHeading[] {
  if (rendered.length === 0) {
    return [];
  }

  const candidates = sourceHeadings(markdown);
  const key = ({ level, markdown }: { level: number; markdown: string }) => level + ':' + markdown;
  const matchesInOrder = (sources: readonly SourceHeading[]) =>
    sources.length === rendered.length &&
    rendered.every((heading, index) => key(heading) === key(sources[index]!));

  if (matchesInOrder(candidates)) {
    return rendered.map(({ level, text }, index) => ({
      level,
      text,
      sourceOffset: candidates[index]!.sourceOffset,
    }));
  }

  const sources = candidates.flatMap((candidate) => {
    const parsed = parseHeading(candidate.source);
    return parsed?.level === candidate.level ? [{ ...candidate, markdown: parsed.markdown }] : [];
  });

  if (matchesInOrder(sources)) {
    return rendered.map(({ level, text }, index) => ({
      level,
      text,
      sourceOffset: sources[index]!.sourceOffset,
    }));
  }

  const offsets = new Map<string, number | undefined>();
  for (const source of sources) {
    const signature = key(source);
    offsets.set(signature, offsets.has(signature) ? undefined : source.sourceOffset);
  }
  const seen = new Set<string>();
  for (const heading of rendered) {
    const signature = key(heading);
    if (seen.has(signature)) {
      offsets.delete(signature);
    }
    seen.add(signature);
  }

  return rendered.map(({ markdown: content, level, text }) => {
    const sourceOffset = offsets.get(key({ level, markdown: content }));
    return sourceOffset === undefined ? { level, text } : { level, text, sourceOffset };
  });
}

export interface OutlineHeading extends MarkdownHeading {
  readonly id: string;
  readonly blockId: string;
  readonly index?: number;
}

export function outlineHeadings(
  order: readonly string[],
  structural: readonly Extract<DocumentBlock, { readonly kind: 'heading' }>[],
  markdownHeadings: ReadonlyMap<string, readonly MarkdownHeading[]>,
) {
  const entries = new Map(structural.map((heading) => [heading.id, heading]));
  return order.flatMap((id): readonly OutlineHeading[] => {
    const block = entries.get(id);
    if (block) {
      return [{ ...block, blockId: id }];
    }

    return (markdownHeadings.get(id) ?? []).map((heading, index) => ({
      ...heading,
      id: id + '#heading-' + index,
      blockId: id,
      index,
    }));
  });
}
