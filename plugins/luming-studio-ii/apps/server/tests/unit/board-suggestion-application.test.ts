import { expectTypeOf, test } from 'vitest';
import type { BoardSuggestionApplication } from '../../src/modules/whiteboard/application/index.js';

test('keeps suggestion decoding outside application calls', () => {
  expectTypeOf<Parameters<BoardSuggestionApplication['submit']>['length']>().toEqualTypeOf<2>();
  expectTypeOf<Parameters<BoardSuggestionApplication['preview']>['length']>().toEqualTypeOf<2>();
  expectTypeOf<Parameters<BoardSuggestionApplication['accept']>['length']>().toEqualTypeOf<2>();
  expectTypeOf<
    Parameters<BoardSuggestionApplication['acceptAgent']>['length']
  >().toEqualTypeOf<2>();
});
