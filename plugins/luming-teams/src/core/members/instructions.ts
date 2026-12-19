import type { MemberInput } from '../../contracts/configuration.ts';

export function memberPrompt(member: Pick<MemberInput, 'name' | 'instructions'>, task: string) {
  return ['当前职位', member.name, '', '当前职责', member.instructions, '', '本次任务', task].join(
    '\n',
  );
}
