const count = 24;
const entries = Array.from({ length: count }, (_, index) => index + 1);

const mixedDocument = {
  schemaVersion: 1,
  blocks: entries.map((index) => ({
    id: "mixed-block-" + index,
    type: "paragraph",
    content: "文档段落 " + index,
  })),
};

const mixedItems = entries.map((index) => ({
  id: "mixed-item-" + index,
  text: "待办任务 " + index,
  checked: index % 2 === 0,
}));

const card = { y: 100, width: 360, height: 300 };

export const mixedBoard = {
  title: "混合内容白板",
  objects: [
    {
      id: "mixed-document",
      kind: "document",
      label: "原生文档",
      x: 500,
      document: mixedDocument,
      ...card,
    },
    { id: "mixed-todo", kind: "todo", label: "待办清单", x: 920, items: mixedItems, ...card },
  ],
};
