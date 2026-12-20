import { act } from 'react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type {
  BoardRoomSession,
  BoardRoomState,
  BoardRoomTimer,
  BoardRoomTimerReceipt,
} from '../../src/data/rooms/index.js';
import { SharedTimerSurface } from '../../src/surfaces/shared-timer/index.js';
import { createControlFixture } from '../support/render-control.js';

const serverTime = 1_786_000_000_000;
const idleTimer: BoardRoomTimer = {
  version: 0n,
  phase: 'idle',
  durationMs: 300_000,
  remainingMs: 300_000,
};

let fixture: ReturnType<typeof createControlFixture>;

beforeEach(() => {
  fixture = createControlFixture();
});

afterEach(() => {
  fixture.dispose();
});

function mockTimer(initial: Partial<BoardRoomState> = {}, initialTime = serverTime) {
  const listeners = new Set<() => void>();
  let snapshot: BoardRoomState = {
    status: 'online',
    viewId: 'view-a',
    canEdit: true,
    participants: [],
    ...(initial.status !== 'connecting' && { timer: idleTimer }),
    ...initial,
  };
  let now = initialTime;
  const tasks = new Map<() => void, number>();

  function update(change: Partial<BoardRoomState>) {
    snapshot = { ...snapshot, ...change };
    listeners.forEach((listener) => listener());
  }

  function advance(delayMs: number) {
    now += delayMs;
    for (const [task, due] of [...tasks]) {
      if (due <= now) {
        tasks.delete(task);
        task();
      }
    }
  }

  function schedule(delayMs: number, task: () => void) {
    tasks.set(task, now + delayMs);

    return () => {
      tasks.delete(task);
    };
  }

  const changeTimer = vi.fn<BoardRoomSession['changeTimer']>();
  const getTimerReceipt = vi.fn<BoardRoomSession['getTimerReceipt']>();
  let serial = 0;
  const createCommandId = vi.fn(() => 'timer-op-' + ++serial);
  const session: BoardRoomSession = {
    open: () => () => undefined,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    getSnapshot: () => snapshot,
    publishPresence: () => undefined,
    changeTimer,
    getTimerReceipt,
    now: () => now,
    schedule,
  };
  fixture.render(<SharedTimerSurface session={session} createCommandId={createCommandId} />);

  return { update, advance, changeTimer, getTimerReceipt, createCommandId, tasks };
}

function findButton(label: string) {
  return [...fixture.host.querySelectorAll('button')].find(
    (button) => (button.getAttribute('aria-label') ?? button.textContent?.trim()) === label,
  );
}

async function press(label: string) {
  const button = findButton(label);
  if (!button) {
    throw new Error('Timer test could not find ' + label);
  }

  await act(async () => button.click());
}

function durationField(name: string) {
  const input = fixture.host.querySelector<HTMLInputElement>('input[aria-label="' + name + '"]');
  if (!input) {
    throw new Error('Timer duration field is missing');
  }

  return input;
}

function pasteDuration(value: string) {
  const event = new Event('paste', { bubbles: true, cancelable: true });
  Object.defineProperty(event, 'clipboardData', { value: { getData: () => value } });
  act(() => {
    durationField('计时分钟').dispatchEvent(event);
  });
}

function output() {
  return fixture.host.querySelector('output[aria-label="剩余时间"]')?.textContent;
}

function timerPanel() {
  return fixture.host.querySelector<HTMLElement>('[role="dialog"][aria-label="共享计时器"]');
}

function deferredReceipt() {
  let resolve!: (receipt: BoardRoomTimerReceipt) => void;
  const promise = new Promise<BoardRoomTimerReceipt>((complete) => {
    resolve = complete;
  });

  return { promise, resolve };
}

async function pressKey(key: string, type = 'keydown', repeat = false) {
  await act(async () => {
    fixture.host.ownerDocument.activeElement?.dispatchEvent(
      new KeyboardEvent(type, { key, repeat, bubbles: true, cancelable: true }),
    );
  });
}

test('opens directly on the clock when an early click precedes the first room snapshot', async () => {
  const room = mockTimer({ status: 'connecting' });
  await press('共享计时器');
  expect(fixture.host.querySelector('[role="dialog"]')).toBeNull();
  expect(findButton('共享计时器')?.getAttribute('aria-busy')).toBe('true');
  act(() => room.update({ status: 'online', timer: idleTimer }));
  expect(durationField('计时分钟').value).toBe('05');
});

test('uses the synchronized room time on the first running frame after connecting', async () => {
  const room = mockTimer({ status: 'connecting' }, 0);
  await press('共享计时器');
  act(() => room.advance(0));
  act(() => {
    room.advance(serverTime);
    room.update({ status: 'online', timer: idleTimer });
  });
  act(() => room.advance(30_000));
  act(() =>
    room.update({
      timer: {
        ...idleTimer,
        phase: 'running',
        version: 1n,
        deadlineUnixMs: serverTime + 30_000 + idleTimer.durationMs,
      },
    }),
  );
  expect(output()).toBe('05:00');
  expect(findButton('共享计时器')?.title).toBe('共享计时器 05:00');
  act(() => room.advance(1000));
  expect(output()).toBe('04:59');
});

test('an early second click cancels opening the timer after connection', async () => {
  const room = mockTimer({ status: 'connecting' });
  await press('共享计时器');
  await press('共享计时器');
  act(() => room.update({ status: 'online', timer: idleTimer }));
  expect(fixture.host.querySelector('[role="dialog"]')).toBeNull();
});

test('aligns the popup to the end of the timer button and places its arrow at the button center', async () => {
  mockTimer();
  const trigger = findButton('共享计时器');
  if (!trigger) {
    throw new Error('Timer trigger is missing');
  }

  const triggerBounds = vi
    .spyOn(trigger, 'getBoundingClientRect')
    .mockReturnValue(new DOMRect(420, 12, 34, 33));
  const panelBounds = vi
    .spyOn(HTMLDivElement.prototype, 'getBoundingClientRect')
    .mockReturnValue(new DOMRect(0, 0, 268, 88));

  try {
    await press('共享计时器');
    const panel = timerPanel();
    expect(panel?.dataset.placement).toBe('bottom');
    expect(panel?.style.left).toBe('186px');
    expect(panel?.style.getPropertyValue('--studio-ui-anchor-offset')).toBe('251px');
  } finally {
    panelBounds.mockRestore();
    triggerBounds.mockRestore();
  }
});

test('cancels a timer draft with Escape, moves between fields and saves on arrow keyup', async () => {
  const room = mockTimer();
  const configured = { ...idleTimer, version: 1n, durationMs: 359_000, remainingMs: 359_000 };
  room.changeTimer.mockImplementationOnce(async ({ commandId }) => {
    room.update({ timer: configured });
    return { kind: 'applied', commandId, timer: configured };
  });
  await press('共享计时器');
  pasteDuration('3,27');
  expect(document.activeElement).toBe(durationField('计时秒数'));
  await pressKey('Escape');
  expect(timerPanel()).not.toBeNull();
  expect(durationField('计时分钟').value).toBe('05');
  expect(room.changeTimer).not.toHaveBeenCalled();
  await pressKey('Escape', 'keydown', true);
  expect(timerPanel()).not.toBeNull();
  expect(document.activeElement).toBe(durationField('计时秒数'));
  await pressKey('ArrowLeft');
  expect(document.activeElement).toBe(durationField('计时分钟'));
  await pressKey('.');
  expect(document.activeElement).toBe(durationField('计时秒数'));
  await pressKey('ArrowDown');
  expect(durationField('计时秒数').value).toBe('59');
  expect(room.changeTimer).not.toHaveBeenCalled();
  await pressKey('ArrowDown', 'keyup');
  expect(room.changeTimer.mock.calls[0]?.[0]?.action).toEqual({
    kind: 'setDuration',
    durationMs: 359_000,
  });
  pasteDuration('00:00');
  await pressKey('Enter');
  expect(room.changeTimer).toHaveBeenCalledTimes(1);
  expect(fixture.host.textContent).toContain('计时时长至少为 1 秒。');
  expect(durationField('计时分钟').value).toBe('05');
  await pressKey('Escape');
  expect(timerPanel()).toBeNull();
  expect(document.activeElement).toBe(findButton('共享计时器'));
});

test('nudges idle values only to whole minutes while manual entry can reach 99:59', async () => {
  const timer = { ...idleTimer, durationMs: 5_939_000, remainingMs: 5_939_000 };
  const wholeMinute = { ...timer, version: 1n, durationMs: 5_940_000, remainingMs: 5_940_000 };
  const manual = { ...timer, version: 2n, durationMs: 5_999_000, remainingMs: 5_999_000 };
  const room = mockTimer({ timer });
  for (const next of [wholeMinute, manual]) {
    room.changeTimer.mockImplementationOnce(async ({ commandId }) => {
      room.update({ timer: next });
      return { kind: 'applied', commandId, timer: next };
    });
  }
  await press('共享计时器');
  await press('增加一分钟');
  expect(findButton('增加一分钟')?.disabled).toBe(true);
  expect(findButton('减少一分钟')?.disabled).toBe(false);
  pasteDuration('99:59');
  await pressKey('Enter');
  act(() => room.update({ timer: { ...manual, durationMs: 60_000, remainingMs: 60_000 } }));
  expect(findButton('减少一分钟')?.disabled).toBe(true);
  expect(room.changeTimer.mock.calls.map(([command]) => command.action)).toEqual([
    { kind: 'setDuration', durationMs: 5_940_000 },
    { kind: 'setDuration', durationMs: 5_999_000 },
  ]);
});

test.each(['running', 'paused'] as const)(
  'keeps the timer open and leaves the focused canvas Escape and click alone when %s',
  async (phase) => {
    const room = mockTimer();
    const canvasInput = document.createElement('input');
    const onCanvasKey = vi.fn();
    const onCanvasClick = vi.fn();
    canvasInput.addEventListener('keydown', onCanvasKey);
    canvasInput.addEventListener('click', onCanvasClick);
    fixture.host.prepend(canvasInput);
    canvasInput.focus();
    const timer = {
      ...idleTimer,
      phase,
      deadlineUnixMs: phase === 'running' ? serverTime + 125_000 : undefined,
      remainingMs: 125_000,
    };
    act(() => room.update({ timer }));
    act(() => room.advance(0));
    expect(timerPanel()).not.toBeNull();
    expect(document.activeElement).toBe(canvasInput);
    await pressKey('Escape');
    expect(onCanvasKey).toHaveBeenCalledOnce();
    act(() => canvasInput.click());
    expect(onCanvasClick).toHaveBeenCalledOnce();
    expect(timerPanel()).not.toBeNull();
    expect(document.activeElement).toBe(canvasInput);
    expect(room.changeTimer).not.toHaveBeenCalled();
  },
);

test('displays an authoritative running deadline and the ended grace period to a viewer', () => {
  const timer: BoardRoomTimer = {
    ...idleTimer,
    version: 3n,
    phase: 'running',
    deadlineUnixMs: serverTime + 3201,
    remainingMs: 4300,
  };
  const room = mockTimer({ canEdit: false, timer });
  expect(output()).toBe('00:04');
  expect(findButton('暂停')).toBeUndefined();
  act(() => room.advance(1200));
  expect(output()).toBe('00:03');
  act(() => room.advance(2100));
  expect(output()).toBe('00:00');
  expect(fixture.host.querySelector('[aria-label="计时状态"]')?.textContent).toBe('已结束');
  act(() => room.advance(2400));
  expect(output()).toBe('05:00');
  expect(room.tasks.size).toBe(0);
  expect(room.changeTimer).not.toHaveBeenCalled();
});

test('allows resetting and editing the duration immediately after expiry', async () => {
  const room = mockTimer({
    timer: {
      ...idleTimer,
      phase: 'ended',
      version: 3n,
      deadlineUnixMs: serverTime,
      remainingMs: 0,
    },
  });
  const reset = { ...idleTimer, version: 4n };
  room.changeTimer.mockImplementationOnce(async ({ commandId }) => {
    room.update({ timer: reset });
    return { kind: 'applied', commandId, timer: reset };
  });
  await press('共享计时器');
  expect(output()).toBe('00:00');
  await press('重置');
  expect(room.changeTimer.mock.calls[0]?.[0]).toMatchObject({
    expectedVersion: 3n,
    action: { kind: 'reset' },
  });
  expect(durationField('计时分钟').value).toBe('05');
  pasteDuration('01:10');
  expect(durationField('计时分钟').value).toBe('01');
  expect(durationField('计时秒数').value).toBe('10');
});

test('keeps the local duration draft while authorization temporarily becomes read-only', async () => {
  const room = mockTimer();
  await press('共享计时器');
  pasteDuration('１２：０９');
  expect(durationField('计时分钟').value).toBe('12');
  expect(durationField('计时秒数').value).toBe('09');
  act(() => room.update({ canEdit: false }));
  expect(fixture.host.querySelector('[aria-label="计时时长"]')).toBeNull();
  expect(output()).toBe('05:00');
  expect(findButton('开始')).toBeUndefined();
  act(() => room.update({ canEdit: true }));
  expect(durationField('计时分钟').value).toBe('12');
  expect(durationField('计时秒数').value).toBe('09');
  expect(room.changeTimer).not.toHaveBeenCalled();
});

test('commits a typed duration then starts at the confirmed state version', async () => {
  const room = mockTimer();
  const configured = { ...idleTimer, version: 1n, durationMs: 81_000, remainingMs: 81_000 };
  const running: BoardRoomTimer = {
    ...configured,
    version: 2n,
    phase: 'running',
    deadlineUnixMs: serverTime + configured.durationMs,
  };
  room.changeTimer.mockImplementationOnce(async ({ commandId }) => {
    room.update({ timer: configured });
    return { kind: 'applied', commandId, timer: configured };
  });
  room.changeTimer.mockImplementationOnce(async ({ commandId }) => {
    room.update({ timer: running });
    return { kind: 'applied', commandId, timer: running };
  });
  await press('共享计时器');
  pasteDuration('01:21');
  act(() => findButton('开始')?.focus());
  expect(room.changeTimer).not.toHaveBeenCalled();
  await press('开始');

  expect(room.changeTimer.mock.calls.map(([command]) => command)).toEqual([
    {
      commandId: 'timer-op-1',
      expectedVersion: 0n,
      action: { kind: 'setDuration', durationMs: 81_000 },
    },
    { commandId: 'timer-op-2', expectedVersion: 1n, action: { kind: 'start' } },
  ]);
  expect(output()).toBe('01:21');
  expect(findButton('暂停')).toBeDefined();
});

test('pauses, resumes and resets using the latest room versions', async () => {
  const timer: BoardRoomTimer = {
    ...idleTimer,
    version: 3n,
    phase: 'running',
    deadlineUnixMs: serverTime + 75_000,
    remainingMs: 75_000,
  };
  const paused: BoardRoomTimer = {
    ...idleTimer,
    version: 4n,
    phase: 'paused',
    remainingMs: 75_000,
  };
  const resumed: BoardRoomTimer = { ...timer, version: 5n };
  const room = mockTimer({ timer });
  for (const next of [paused, resumed, { ...paused, version: 6n }, { ...idleTimer, version: 7n }]) {
    room.changeTimer.mockImplementationOnce(async ({ commandId }) => {
      room.update({ timer: next });
      return { kind: 'applied', commandId, timer: next };
    });
  }
  await press('暂停');
  await press('继续');
  await press('暂停');
  await press('重置');

  expect(
    room.changeTimer.mock.calls.map(([command]) => [command.expectedVersion, command.action]),
  ).toEqual([
    [3n, { kind: 'pause' }],
    [4n, { kind: 'resume' }],
    [5n, { kind: 'pause' }],
    [6n, { kind: 'reset' }],
  ]);
  expect(durationField('计时分钟').value).toBe('05');
});

test('keeps the panel and play button steady while start and pause await room replies', async () => {
  const room = mockTimer();
  const running: BoardRoomTimer = {
    ...idleTimer,
    phase: 'running',
    version: 1n,
    deadlineUnixMs: serverTime + idleTimer.durationMs,
  };
  const paused: BoardRoomTimer = {
    ...idleTimer,
    phase: 'paused',
    version: 2n,
    remainingMs: idleTimer.durationMs - 650,
  };

  for (const [action, nextLabel, nextTimer] of [
    ['开始', '暂停', running],
    ['暂停', '继续', paused],
  ] as const) {
    const reply = deferredReceipt();
    room.changeTimer.mockReturnValueOnce(reply.promise);
    if (!timerPanel()) {
      await press('共享计时器');
    }
    const panel = timerPanel();
    const play = findButton(action);
    const announcement = panel?.querySelector('[role="status"]');
    play?.focus();
    await press(action);
    await press(action);
    await press('增加一分钟');
    act(() => room.advance(650));

    expect(room.changeTimer).toHaveBeenCalledTimes(Number(nextTimer.version));
    expect(timerPanel()).toBe(panel);
    expect(document.activeElement).toBe(play);
    expect(play?.disabled).toBe(false);
    expect(play?.getAttribute('aria-disabled')).toBe('true');
    expect(findButton(nextLabel)).toBeUndefined();
    expect(announcement?.className).toBe('whiteboard-shared-timer__status');
    expect(announcement?.textContent).toBe('正在核对计时命令…');
    expect(panel?.querySelector('.studio-ui-status-text')).toBeNull();

    const commandId = 'timer-op-' + nextTimer.version;
    await act(async () => {
      room.update({ timer: nextTimer });
      reply.resolve({ kind: 'applied', commandId, timer: nextTimer });
    });

    expect(findButton(nextLabel)).toBe(play);
    expect(document.activeElement).toBe(play);
    expect(play?.hasAttribute('aria-disabled')).toBe(false);
    expect(announcement?.textContent).toBe('');
  }
});

test('keeps the focused duration field read-only until the saved duration is confirmed', async () => {
  const room = mockTimer();
  const reply = deferredReceipt();
  room.changeTimer.mockReturnValueOnce(reply.promise);
  await press('共享计时器');
  pasteDuration('01:21');
  const seconds = durationField('计时秒数');
  await pressKey('Enter');
  await pressKey('ArrowDown');
  await pressKey('ArrowDown', 'keyup');
  pasteDuration('09:59');

  expect(document.activeElement).toBe(seconds);
  expect(seconds.readOnly).toBe(true);
  expect(seconds.value).toBe('21');
  expect(room.changeTimer).toHaveBeenCalledOnce();

  const timer = { ...idleTimer, version: 1n, durationMs: 81_000, remainingMs: 81_000 };
  await act(async () => {
    room.update({ timer });
    reply.resolve({ kind: 'applied', commandId: 'timer-op-1', timer });
  });

  expect(document.activeElement).toBe(seconds);
  expect(seconds.readOnly).toBe(false);
  expect(seconds.value).toBe('21');
});

test('retains the original command across closing and reconnecting, then retries it after lookup', async () => {
  const room = mockTimer();
  room.changeTimer.mockRejectedValueOnce(new Error('写入连接中断'));
  room.getTimerReceipt.mockRejectedValueOnce(new Error('回执连接中断'));
  room.getTimerReceipt.mockResolvedValueOnce(undefined);
  room.changeTimer.mockResolvedValueOnce({
    commandId: 'timer-op-1',
    kind: 'applied',
    timer: { ...idleTimer, version: 1n },
  });
  await press('共享计时器');
  await press('开始');
  expect(fixture.host.textContent).toContain('计时命令结果待确认');
  await press('共享计时器');
  act(() => room.update({ status: 'reconnecting' }));
  await press('共享计时器');
  expect(findButton('重试原命令')).toBeUndefined();
  expect(fixture.host.textContent).toContain('正在重新连接');
  act(() => room.update({ status: 'online' }));
  await press('重试原命令');

  expect(room.createCommandId).toHaveBeenCalledOnce();
  expect(room.getTimerReceipt.mock.calls.map(([commandId]) => commandId)).toEqual([
    'timer-op-1',
    'timer-op-1',
  ]);
  expect(room.changeTimer.mock.calls.map(([command]) => command)).toEqual([
    { commandId: 'timer-op-1', expectedVersion: 0n, action: { kind: 'start' } },
    { commandId: 'timer-op-1', expectedVersion: 0n, action: { kind: 'start' } },
  ]);
  expect(findButton('重试原命令')).toBeUndefined();
});

test('drops timer controls and aborts an inflight mutation on access loss', async () => {
  const room = mockTimer();
  const reply = deferredReceipt();
  room.changeTimer.mockReturnValue(reply.promise);
  await press('共享计时器');
  await press('开始');
  act(() => room.update({ status: 'accessLost', canEdit: false, timer: undefined }));
  expect(fixture.host.textContent).toBe('');
  expect(room.changeTimer.mock.lastCall?.[1]?.aborted).toBe(true);
  expect(room.tasks.size).toBe(0);
  await act(async () =>
    reply.resolve({ commandId: 'timer-op-1', kind: 'applied', timer: idleTimer }),
  );
  expect(room.changeTimer).toHaveBeenCalledOnce();
});
