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
