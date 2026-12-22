import type { CardView } from '../../contracts/card.ts';
import type { TaskMessage } from '../../contracts/communication.ts';
import { dateLabel } from '../ui/task-display.tsx';

export function messageLabel(message: TaskMessage) {
  switch (message.kind) {
    case 'report':
      return message.sender === 'member' ? '成员汇报' : '主代理汇报';
    case 'question':
      return '提问';
    case 'answer':
      return message.sender === 'leader' ? '主代理回复' : '成员回复';
    case 'instruction':
      return '任务指令';
    case 'information':
      return '补充信息';
    case 'decision':
      return '决策请求';
  }
}

export function messageStatusLabel(message: TaskMessage) {
  switch (message.status) {
    case 'queued':
      return '待投递';
    case 'offered':
      return '已取回待确认';
    case 'acknowledged':
      return message.sender === 'leader' && message.kind !== 'decision' ? '成员已确认' : undefined;
    case 'replied':
      return '已回复';
    case 'expired':
      return '已过期';
    case 'cancelled':
      return '已取消';
    case 'unknown':
      return '状态待核实';
  }
}

export function reportNumber(task: CardView, message: TaskMessage) {
  if (!task.reportCount || message.kind !== 'report' || message.sender !== 'member') {
    return undefined;
  }

  const subsequent =
    task.messages?.filter(
      (item) =>
        item.kind === 'report' && item.sender === 'member' && item.sequence > message.sequence,
    ).length ?? 0;

  return task.reportCount - subsequent;
}

function historyLabel(message: TaskMessage, number?: number) {
  if (number !== undefined) {
    return `第 ${number} 次汇报`;
  }

  return message.kind === 'answer' ? '回复' : messageLabel(message);
}

export function TaskMessageHistory({ task, preview }: { task: CardView; preview?: TaskMessage }) {
  const messages = task.messages ?? [];
  const history = messages.filter((message) => message.sequence !== preview?.sequence);

  if (!history.length) {
    return null;
  }

  const clock = new Intl.DateTimeFormat('zh-CN', { timeStyle: 'medium' });

  return (
    <section className="message-history" aria-label="近期汇报与问答">
      <h3>近期汇报与问答</h3>
      <ol className="message-track">
        {history.toReversed().map((message) => {
          const number = reportNumber(task, message);
          const status = messageStatusLabel(message);
          return (
            <li key={message.sequence} data-kind={message.kind}>
              <div className="message-heading">
                <span>
                  <strong>
                    {message.sender === 'leader' ? '主代理' : task.memberName || '团队成员'}
                  </strong>{' '}
                  <span className="message-kind">
                    {historyLabel(message, number)}
                    {status && ` · ${status}`}
                  </span>
                </span>
                <time dateTime={new Date(message.at).toISOString()} title={dateLabel(message.at)}>
                  {clock.format(message.at)}
                </time>
              </div>
              <p className="message-text">{message.text}</p>
              {message.stage && <p className="message-context">阶段 · {message.stage}</p>}
              {message.next && <p className="message-context">下一步 · {message.next}</p>}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
