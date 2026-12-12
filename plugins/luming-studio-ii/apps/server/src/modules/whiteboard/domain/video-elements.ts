export interface VideoElement<Id> {
  readonly id: Id;
  readonly data: number;
  readonly end: number;
}

const maximumElements = 65_536;

export function videoElements<View, Id>(
  read: (view: View, offset: number, bound: number) => VideoElement<Id> | undefined,
) {
  function* elements(view: View, start: number, end: number) {
    let offset = start;
    for (let count = 0; count < maximumElements && offset < end; count += 1) {
      const element = read(view, offset, end);
      if (!element) {
        return;
      }

      yield element;
      offset = element.end;
    }
  }

  function child(view: View, parent: VideoElement<Id>, id: Id) {
    for (const part of elements(view, parent.data, parent.end)) {
      if (part.id === id) {
        return part;
      }
    }
  }

  return { elements, child };
}
