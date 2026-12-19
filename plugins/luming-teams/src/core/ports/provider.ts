import type { ProviderId, ProviderSessionId } from '../../contracts/identity.ts';
import type { ProviderOption, ProviderReply } from '../../contracts/provider.ts';

export interface PromptControls {
  readonly signal: AbortSignal;
  onWorking?(): void;
  onTool(): void;
  onPartial?(text: string): void;
}

export interface SessionOpenObserver {
  connecting(): void;
  opening(previous: boolean): void;
}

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
