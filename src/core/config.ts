import { ProviderMode } from './contracts';

export interface LocalProviderConfig {
  id: 'ollama';
  endpoint: string;
  model: string;
}

export interface CloudProviderConfig {
  id: 'openai-compatible';
  endpoint: string;
  model: string;
  apiKeyEnvVar: string;
}

export interface V1Config {
  providerMode: ProviderMode;
  timeoutMs: number;
  localProvider: LocalProviderConfig;
  cloudProvider: CloudProviderConfig;
}

export interface V1ConfigInput {
  providerMode: string;
  timeoutMs?: number;
  localProvider?: Partial<Omit<LocalProviderConfig, 'id'>>;
  cloudProvider?: Partial<Omit<CloudProviderConfig, 'id'>>;
}

export function parseProviderMode(input: string): ProviderMode {
  if (input === 'local' || input === 'cloud' || input === 'hybrid') {
    return input;
  }

  throw new Error(`Unsupported provider mode: ${input}`);
}

export function createV1Config(input: V1ConfigInput): V1Config {
  return {
    providerMode: parseProviderMode(input.providerMode),
    timeoutMs: input.timeoutMs ?? 500,
    localProvider: {
      id: 'ollama',
      endpoint: input.localProvider?.endpoint ?? 'http://localhost:11434',
      model: input.localProvider?.model ?? 'qwen2.5-coder:7b',
    },
    cloudProvider: {
      id: 'openai-compatible',
      endpoint: input.cloudProvider?.endpoint ?? 'https://api.example.com/v1',
      model: input.cloudProvider?.model ?? 'code-model',
      apiKeyEnvVar: input.cloudProvider?.apiKeyEnvVar ?? 'OPENAI_API_KEY',
    },
  };
}
