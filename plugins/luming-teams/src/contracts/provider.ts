export interface ProviderChoice {
  readonly value: string;
  readonly group?: string;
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
  | 'provider_auth_required'
  | 'provider_model_unavailable'
  | 'provider_reasoning_effort_unavailable'
  | 'credential_unavailable'
  | 'credential_untrusted'
  | 'provider_request_failed';

const failureMessages: Record<ProviderFailureCode, string> = {
  provider_timeout: 'ACP prompt timeout',
  provider_control_timeout: 'ACP control timeout',
  provider_disconnected: 'ACP provider disconnected',
  provider_update_failed: 'ACP update processing failed',
  provider_auth_required: 'ACP authentication required',
  provider_model_unavailable: 'ACP model unavailable',
  provider_reasoning_effort_unavailable: 'ACP reasoning effort unavailable',
  credential_unavailable: 'Provider credential unavailable',
  credential_untrusted: 'Provider credential untrusted',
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
