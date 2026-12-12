import {
  create,
  fromBinary,
  toBinary,
  type DescMessage,
  type DescMethodUnary,
  type MessageInitShape,
} from '@bufbuild/protobuf';

export type UnaryPost = (
  path: string,
  body: Uint8Array,
  signal?: AbortSignal,
) => Promise<Uint8Array>;

export function createRequest(post: UnaryPost, { checkAbort = false } = {}) {
  return async function request<Input extends DescMessage, Output extends DescMessage>(
    method: DescMethodUnary<Input, Output>,
    input: MessageInitShape<Input>,
    signal?: AbortSignal,
  ) {
    if (checkAbort) {
      signal?.throwIfAborted();
    }

    const path = '/' + method.parent.typeName + '/' + method.name;
    const body = toBinary(method.input, create(method.input, input));
    const response = await post(path, body, signal);
    if (checkAbort) {
      signal?.throwIfAborted();
    }

    return fromBinary(method.output, response, { readUnknownFields: false });
  };
}
