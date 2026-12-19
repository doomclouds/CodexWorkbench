import type { MemberId, ProjectId, SessionKey } from '../../contracts/identity.ts';

export function sessionKey(canonicalRoot: string, member: string): SessionKey {
  if (!member.isWellFormed() || !member.trim() || member.includes('\0')) {
    throw new Error('Expected a nonempty, well-formed member ID without NUL.');
  }

  return { projectId: canonicalRoot as ProjectId, memberId: member as MemberId };
}
