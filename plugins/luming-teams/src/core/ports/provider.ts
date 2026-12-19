import type { ProviderId, ProviderSessionId } from '../../contracts/identity.ts';
import type { ProviderOption, ProviderReply } from '../../contracts/provider.ts';

export interface ProviderSession {
  readonly id: ProviderSessionId;
  readonly options: readonly ProviderOption[];
  setOption(id: string, value: string): Promise<void>;
  prompt(text: string): Promise<ProviderReply>;
  close(): Promise<void>;
}

export interface SessionProvider {
  readonly id: ProviderId;
  open(cwd: string, previous?: ProviderSessionId): Promise<ProviderSession>;
}
