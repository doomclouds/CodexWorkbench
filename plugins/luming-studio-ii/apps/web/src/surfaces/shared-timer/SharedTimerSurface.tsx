import { Minus, Pause, Play, Plus, RotateCcw, Timer } from 'lucide-react';
import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import type { BoardRoomSession, BoardRoomState } from '../../data/rooms/index.js';
import {
  AnchoredPopover,
  Button,
  DurationInput,
  StatusText,
  type AnchoredPopoverCloseReason,
} from '../../ui/base/index.js';
import {
  adjustedIdleSeconds,
  maxSeconds,
  milliseconds,
  minute,
  timerDigits,
  timerPhase,
  timerRemaining,
  useTimerClock,
} from './timer-display.js';
import { TimerDigits, useTimerEntry } from './timer-entry.js';
import { useTimerCommands } from './use-timer-commands.js';
import './shared-timer.css';

export interface SharedTimerSurfaceProps {
  readonly session: BoardRoomSession;
  readonly createCommandId: () => string;
}

interface TimerControlsProps extends SharedTimerSurfaceProps {
  readonly state: BoardRoomState;
}

const statuses = { idle: '待开始', running: '计时中', paused: '已暂停', ended: '已结束' };
const actions = { idle: '开始', running: '暂停', paused: '继续', ended: '开始' };
const minuteMs = minute * milliseconds;
const maxWholeMinuteSeconds = maxSeconds - (maxSeconds % minute);

function isDuration(seconds: number) {
  return seconds >= 1 && seconds <= maxSeconds;
}

function isWholeMinuteDuration(seconds: number) {
  return seconds >= minute && seconds <= maxWholeMinuteSeconds;
}

const adjustments = [
  { label: '增加一分钟', direction: 1, Icon: Plus },
  { label: '减少一分钟', direction: -1, Icon: Minus },
] as const;

function TimerControls({ session, state, createCommandId }: TimerControlsProps) {
  const { timer, status, canEdit } = state;
  const now = useTimerClock(session, timer?.deadlineUnixMs);
  const phase = timer ? timerPhase(timer, now) : 'idle';
  const active = phase === 'running' || phase === 'paused' ? phase : undefined;
  const seconds = timer ? Math.ceil(timerRemaining(timer, now) / milliseconds) : 0;
  const digits = timerDigits(seconds);
  const [anchor, setAnchor] = useState<HTMLButtonElement | null>(null);
  const [open, setOpen] = useState(active !== undefined);
  const waitingForSnapshot = status === 'connecting' && open;
  const showPanel = open && !waitingForSnapshot;
  const commands = useTimerCommands(session, createCommandId);
  const writable = status === 'online' && canEdit;
  const blocked = commands.busy || commands.recovering;
  const running = phase === 'running';
  const entry = useTimerEntry(seconds, handleDuration);

  useEffect(
    () => (active ? session.schedule(0, () => setOpen(true)) : undefined),
    [active, session],
  );

  function saveDuration(duration: number, startAfterSave: boolean) {
    if (!timer || blocked) {
      return;
    }

    commands.submit({ kind: 'setDuration', durationMs: duration * milliseconds }, timer.version, {
      startAfterSave,
      onApplied: entry.discard,
    });
  }

  function handleDuration(duration: number) {
    if (phase === 'idle' && duration === seconds) {
      entry.discard();
    } else {
      saveDuration(duration, false);
    }
  }

  function handleToggle() {
    if (open) {
      entry.discard();
    }

    setOpen(!open);
  }

  function handleDismiss(reason: AnchoredPopoverCloseReason) {
    if (reason === 'escape' && entry.draft) {
      entry.discard();
      return;
    }

    setOpen(false);
    entry.discard();
    if (reason === 'escape') {
      anchor?.focus({ preventScroll: true });
    }
  }

  function handlePlay() {
    if (!timer || blocked) {
      return;
    }

    const current = timerPhase(timer, session.now());
    if (current === 'running') {
      commands.submit({ kind: 'pause' }, timer.version);
    } else if (entry.draft) {
      const duration = entry.finish(false);
      if (duration !== undefined) {
        saveDuration(duration, true);
      }
    } else {
      commands.submit({ kind: current === 'paused' ? 'resume' : 'start' }, timer.version);
    }
  }

  function handleReset() {
    if (timer && !blocked) {
      commands.submit({ kind: 'reset' }, timer.version, { onApplied: entry.discard });
    }
  }

  function canAdjust(direction: number) {
    if (!timer) {
      return false;
    }
    if (running) {
      return isDuration((timerRemaining(timer, now) + direction * minuteMs) / milliseconds);
    }

    return phase === 'idle' && isWholeMinuteDuration(adjustedIdleSeconds(seconds, direction));
  }

  function handleAdjust(direction: number) {
    if (!timer || blocked) {
      return;
    }

    const stamp = session.now();
    const current = timerPhase(timer, stamp);
    if (current === 'running') {
      const deltaMs = direction * minuteMs;
      if (isDuration((timerRemaining(timer, stamp) + deltaMs) / milliseconds)) {
        commands.submit({ kind: 'adjustDuration', deltaMs }, timer.version);
      }

      return;
    }

    if (current === 'idle') {
      const duration = adjustedIdleSeconds(timer.durationMs / milliseconds, direction);
      if (isWholeMinuteDuration(duration)) {
        saveDuration(duration, false);
      }
    }
  }

  function renderPopover() {
    const canReset = phase === 'paused' || phase === 'ended';
    const editable = writable && !running && phase !== 'ended';

    return (
      <AnchoredPopover
        anchor={anchor}
        open={showPanel && anchor !== null}
        label="共享计时器"
        align="end"
        arrow
        persistent
        onRequestClose={handleDismiss}
      >
        <div className="whiteboard-shared-timer__panel">
          {timer ? (
            <div className="whiteboard-shared-timer__layout" data-readonly={!writable || undefined}>
              {writable && (
                <button
                  type="button"
                  data-timer-action
                  className="whiteboard-shared-timer__play"
                  aria-label={actions[phase]}
                  aria-disabled={blocked || undefined}
                  onClick={handlePlay}
                >
                  {running ? (
                    <Pause size={22} fill="currentColor" />
                  ) : (
                    <Play size={22} fill="currentColor" />
                  )}
                </button>
              )}
              <div className="whiteboard-shared-timer__face">
                {editable ? (
                  <>
                    <TimerDigits digits={entry.digits} decorative />
                    <div
                      className="whiteboard-shared-timer__duration"
                      role="group"
                      aria-label="计时时长"
                    >
                      <DurationInput {...entry.input} readOnly={blocked} collapseSelection />
                    </div>
                  </>
                ) : (
                  <output className="whiteboard-shared-timer__display" aria-label="剩余时间">
                    <TimerDigits digits={digits} ended={phase === 'ended'} />
                  </output>
                )}
              </div>
              {writable && (
                <div className="whiteboard-shared-timer__slot">
                  {canReset ? (
                    <button
                      type="button"
                      data-timer-action
                      className="whiteboard-shared-timer__reset"
                      aria-label="重置"
                      title={'重置为 ' + timerDigits(timer.durationMs / milliseconds).join(':')}
                      aria-disabled={blocked || undefined}
                      onClick={handleReset}
                    >
                      <RotateCcw size={21} />
                    </button>
                  ) : (
                    <div className="whiteboard-shared-timer__adjust">
                      {adjustments.map(({ label, direction, Icon }) => (
                        <button
                          key={direction}
                          type="button"
                          data-timer-action
                          aria-disabled={blocked || undefined}
                          aria-label={label}
                          title={label}
                          disabled={!canAdjust(direction)}
                          onClick={() => handleAdjust(direction)}
                        >
                          <Icon size={19} />
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          ) : null}
          {status === 'reconnecting' && (
            <StatusText message="共享计时已断开，正在重新连接。" announcement="polite" />
          )}
          <span className="whiteboard-shared-timer__status" role="status">
            {commands.busy ? '正在核对计时命令…' : ''}
          </span>
          {commands.notice && (
            <StatusText message={commands.notice} announcement="polite" tone="error" />
          )}
          {commands.recovering && writable && (
            <div className="whiteboard-shared-timer__recovery">
              <Button
                label="核对原回执"
                disabled={commands.busy}
                onActivate={commands.handleCheck}
              />
              <Button
                label="重试原命令"
                disabled={commands.busy}
                onActivate={commands.handleRetry}
              />
            </div>
          )}
          {timer && (
            <span className="whiteboard-shared-timer__status" aria-label="计时状态">
              {statuses[phase]}
            </span>
          )}
          <span className="whiteboard-shared-timer__status" aria-live="polite">
            {entry.message}
          </span>
        </div>
      </AnchoredPopover>
    );
  }

  return (
    <div className="whiteboard-shared-timer">
      <button
        ref={setAnchor}
        type="button"
        className="whiteboard-shared-timer__trigger"
        aria-label="共享计时器"
        aria-haspopup="dialog"
        aria-expanded={showPanel}
        aria-busy={waitingForSnapshot || undefined}
        title={phase === 'idle' ? '共享计时器' : '共享计时器 ' + digits.join(':')}
        onClick={handleToggle}
      >
        <Timer size={20} />
      </button>
      {renderPopover()}
    </div>
  );
}

export function SharedTimerSurface(props: SharedTimerSurfaceProps) {
  const { session } = props;
  const subscribe = useCallback((listener: () => void) => session.subscribe(listener), [session]);
  const getSnapshot = useCallback(() => session.getSnapshot(), [session]);
  const state = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);

  return state.status === 'accessLost' ? null : (
    <TimerControls key={state.viewId} {...props} state={state} />
  );
}
