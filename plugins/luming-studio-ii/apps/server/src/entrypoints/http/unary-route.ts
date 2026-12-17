import {
  create,
  toBinary,
  type DescMessage,
  type DescMethod,
  type DescMethodUnary,
  type MessageInitShape,
  type MessageShape,
} from '@bufbuild/protobuf';
import { decodeRequest } from './request.js';
import type { SharingScope } from '../../modules/sharing/application/index.js';

export interface HttpActor {
  readonly id: string;
  readonly kind?: 'human' | 'agent';
  readonly feedbackAuthorId?: string;
  readonly creationAuthorId?: string;
  readonly guestScope?: SharingScope;
  readonly authorize?: (request: object) => void;
  readonly authorizeRead?: (boardId: string) => void;
}

export function methodPath(method: DescMethod) {
  return `/${method.parent.typeName}/${method.name}`;
}

export function canReadTrashedBoard(actor: HttpActor): boolean {
  return actor.kind !== 'agent' && actor.guestScope === undefined;
}

type AsyncResponse<Output extends DescMessage> = MessageInitShape<Output> | undefined;
type RouteResult = Uint8Array | Promise<Uint8Array | undefined>;

export type ProtobufRoute = (
  actor: HttpActor,
  body: Uint8Array,
  disconnected: () => boolean,
) => RouteResult;
export type RouteEntry = readonly [string, ProtobufRoute];

type RouteHandler<Input extends DescMessage, Output extends DescMessage> = (
  actor: HttpActor,
  request: MessageShape<Input>,
) => MessageInitShape<Output>;

export function unaryRoute<Input extends DescMessage, Output extends DescMessage>(
  method: DescMethodUnary<Input, Output>,
  handle: RouteHandler<Input, Output>,
): RouteEntry {
  return [
    methodPath(method),
    (actor, body) => {
      const request = decodeRequest(method.input, body);
      actor.authorize?.(request);
      const response = handle(actor, request);
      return toBinary(method.output, create(method.output, response));
    },
  ];
}

export function asyncUnaryRoute<Input extends DescMessage, Output extends DescMessage>(
  method: DescMethodUnary<Input, Output>,
  handle: (
    actor: HttpActor,
    request: MessageShape<Input>,
    disconnected: () => boolean,
  ) => Promise<AsyncResponse<Output>>,
): RouteEntry {
  return [
    methodPath(method),
    async (actor, body, disconnected) => {
      const request = decodeRequest(method.input, body);
      actor.authorize?.(request);
      const response = await handle(actor, request, disconnected);

      return response === undefined
        ? undefined
        : toBinary(method.output, create(method.output, response));
    },
  ];
}
