import type { SessionBinding, SessionKey, TaskRef } from '../../src/contracts/identity.ts';

type Assert<T extends true> = T;
type Distinct<A, B> = A extends B ? false : B extends A ? false : true;

export type MemberAndProjectAreDistinct = Assert<
  Distinct<SessionKey['memberId'], SessionKey['projectId']>
>;
export type TaskAndSessionAreDistinct = Assert<
  Distinct<TaskRef['taskId'], SessionBinding['sessionId']>
>;
export type BothKeysRequired = Assert<
  SessionKey extends { memberId: string; projectId: string } ? true : false
>;
export type NoThreadOrTaskInKey = Assert<
  keyof SessionKey extends 'memberId' | 'projectId' ? true : false
>;
