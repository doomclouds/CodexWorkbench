export type {
  AgentActivityArea,
  AgentActivityBounds,
  AgentActivityEndReason,
  AgentActivityOperation,
  AgentActivityPhase,
  AgentActivityResult,
  AgentActivityScope,
  AgentWorkspace,
  BeginAgentActivity,
  UpdateAgentActivity,
} from './agent-activity.js';
export {
  maxAgentActivityObjects,
  normalizedActivityScope,
  overlappingWorkspaces,
  projectedActivityAreas,
  sameActivityScope,
  validActivityObjectIds,
  validActivityPhase,
  validAgentActivityId,
} from './agent-activity.js';
export type {
  GesturePreview,
  Participant,
  ParticipantChanges,
  ParticipantKey,
  PresenceInput,
  RoomAccess,
  RoomContentChange,
  RoomEvent,
  RoomEventPayload,
  RoomTimer,
  RoomTimerPhase,
  RoomTimerReceipt,
  RoomTimerState,
  StoredTimerReceipt,
  TimerAction,
  TimerCommand,
  TimerCommandKey,
  TimerRejection,
} from './model.js';
export { validPresence, validViewId } from './presence.js';
export { changeTimer, initialTimer, timerView } from './timer.js';
