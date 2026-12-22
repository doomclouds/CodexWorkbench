import type { MemberChannel } from '../../contracts/communication.ts';
import type { ProviderId, ProviderSessionId } from '../../contracts/identity.ts';
import type { ProviderOption, ProviderReply } from '../../contracts/provider.ts';

export interface PromptActivity {
  kind: 'analysis' | 'reply' | 'tool_started' | 'tool_completed' | 'tool_failed' | 'heartbeat';
  message: string;
  toolsActive: boolean;
}

export interface PromptControls {
  readonly signal: AbortSignal;
  onActivity?(activity: PromptActivity): void;
  onPartial?(text: string): void;
}

export interface SessionOpenObserver {
  readonly channel?: MemberChannel;
  connecting(): void;
  opening(previous: boolean): void;
}

interface MemberBridge {
  url: string;
  token: string;
  close(): Promise<void>;
}

export type OpenMemberBridge = (channel: MemberChannel) => Promise<MemberBridge>;

export interface ProviderSession {
  readonly id: ProviderSessionId;
  readonly options: readonly ProviderOption[];
  setOption(id: string, value: string): Promise<void>;
  prompt(text: string, controls?: PromptControls): Promise<ProviderReply>;
  close(): Promise<void>;
}

export interface SessionProvider {
  readonly id: ProviderId;
  open(
    cwd: string,
    previous?: ProviderSessionId,
    observer?: SessionOpenObserver,
  ): Promise<ProviderSession>;
}
