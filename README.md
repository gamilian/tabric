# Tabric

Tabric is a performance-first VS Code extension for inline Tab autocomplete. It provides fast, grey-text completions using local or cloud LLM providers, supplemented by a deterministic project-local memory layer.

## Features

- **Inline Autocomplete**: Fast, non-intrusive completions as you type.
- **Provider Choice**: Support for local (Ollama-compatible) and cloud (OpenAI-compatible) providers.
- **Deterministic Memory**: Use project-specific rules to guide completions without the overhead of vector databases.
- **Hybrid Mode**: Automatic fallback from local to cloud providers.

## Extension Settings

Tabric contributes the following settings:

- `tabric.providerMode`: Switch between `local`, `cloud`, and `hybrid` (default: `local`).
- `tabric.localEndpoint`: HTTP endpoint for the local provider (default: `http://localhost:11434`).
- `tabric.cloudEndpoint`: HTTP endpoint for the cloud provider.
- `tabric.localModel`: Model identifier for the local provider.
- `tabric.cloudModel`: Model identifier for the cloud provider.

## Usage

1. **Configure Provider**: Set your preferred provider and endpoint in VS Code settings.
2. **Initialize Memory**: Run `Tabric: Initialize Memory` from the command palette to set up project rules.
3. **Enjoy Autocomplete**: As you type, Tabric will suggest completions. Press `Tab` to accept.

