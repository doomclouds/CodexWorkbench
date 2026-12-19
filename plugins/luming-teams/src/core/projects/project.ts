import type { MemberId, ProjectId, SessionKey } from '../../contracts/identity.ts';

export function memberId(member: string): MemberId {
  if (!member.isWellFormed() || !member.trim() || member.includes('\0')) {
    throw new Error('Expected a nonempty, well-formed member ID without NUL.');
  }

  return member as MemberId;
}

export function sessionKey(projectId: ProjectId, member: string): SessionKey {
  return { projectId, memberId: memberId(member) };
}
