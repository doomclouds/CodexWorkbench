import { TextAlignment } from '@codexworkbench/luming-studio-ii-contracts/whiteboard/payload';
import {
  BendAxis,
  ConnectorHead,
  ConnectorPort,
} from '@codexworkbench/luming-studio-ii-contracts/whiteboard/scene';

export const alignments = {
  left: TextAlignment.LEFT,
  center: TextAlignment.CENTER,
  right: TextAlignment.RIGHT,
};
export const ports = {
  top: ConnectorPort.TOP,
  bottom: ConnectorPort.BOTTOM,
  left: ConnectorPort.LEFT,
  right: ConnectorPort.RIGHT,
};
export const heads = {
  none: ConnectorHead.NONE,
  arrow: ConnectorHead.ARROW,
  circle: ConnectorHead.CIRCLE,
};
export const axes = {
  horizontal: BendAxis.HORIZONTAL,
  vertical: BendAxis.VERTICAL,
};

export function enumNames<Name extends string>(values: Record<Name, number>) {
  const names = new Map<number, Name>();
  for (const name in values) {
    if (Object.hasOwn(values, name)) {
      names.set(values[name], name);
    }
  }

  return names;
}

export function requireField<Value>(value: Value | undefined, name: string): Value {
  if (value === undefined) {
    throw new Error('Whiteboard response is missing ' + name + '.');
  }

  return value;
}

export function matchIdentity(actual: string, expected: string, name: string): void {
  if (actual !== expected) {
    throw new Error('Whiteboard response has an unexpected ' + name + '.');
  }
}
