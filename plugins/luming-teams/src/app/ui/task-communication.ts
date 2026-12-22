import type { TaskStatus } from '../../contracts/task.ts';
import type { TaskMessage } from '../../contracts/communication.ts';

export function pendingCommunication(task: { status: TaskStatus; messages?: TaskMessage[] }) {
  if (task.status !== 'running') {
    return undefined;
  }

  const messages = task.messages ?? [];
  const decision = messages.findLast(
    (message) =>
      message.kind === 'decision' &&
      message.sender === 'leader' &&
      message.status === 'acknowledged',
  );

  if (decision) {
    return { message: decision, label: '等你确认' };
  }

  const question = messages.findLast(
    (message) =>
      message.kind === 'question' &&
      message.sender === 'member' &&
      message.status === 'acknowledged',
  );

  if (question) {
    return { message: question, label: '等主代理回复' };
  }

  const outgoing = messages.findLast(
    (message) =>
      message.sender === 'leader' &&
      message.recipient === 'member' &&
      (message.status === 'queued' || message.status === 'offered'),
  );

  if (outgoing) {
    const subject = outgoing.kind === 'answer' ? '回复' : '消息';
    return {
      message: outgoing,
      label: subject + (outgoing.status === 'queued' ? '待投递' : '待成员确认'),
    };
  }
  return undefined;
}
