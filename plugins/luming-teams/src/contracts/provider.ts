export interface ProviderChoice {
  readonly value: string;
  readonly name: string;
}

export interface ProviderOption {
  readonly id: string;
  readonly currentValue: string;
  readonly choices: readonly ProviderChoice[];
}

export interface ProviderReply {
  readonly text: string;
  readonly stopReason: string;
}

export type ProviderFailureCode =
  | 'provider_timeout'
  | 'provider_control_timeout'
  | 'provider_disconnected'
  | 'provider_update_failed'
  | 'provider_request_failed';

const failureMessages: Record<ProviderFailureCode, string> = {
  provider_timeout: 'ACP prompt timeout',
  provider_control_timeout: 'ACP control timeout',
  provider_disconnected: 'ACP provider disconnected',
  provider_update_failed: 'ACP update processing failed',
  provider_request_failed: 'ACP request failed',
};

export class ProviderExecutionError extends Error {
  readonly code: ProviderFailureCode;
  readonly timeoutMs?: number;

  constructor(code: ProviderFailureCode, timeoutMs?: number, cause?: unknown) {
    super(failureMessages[code], { cause });
    this.code = code;
    this.timeoutMs = timeoutMs;
  }
}
