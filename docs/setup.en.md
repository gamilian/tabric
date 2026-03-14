# Tabric Setup and Verification

> **CRITICAL CHECKPOINT**: This setup guide must be reviewed and approved by the user before concluding the local development verification.

## Prerequisites

- **VS Code**: Version 1.108.0 or higher.
- **Node.js**: Version 22.x or higher.
- **Ollama**: Required for running the local provider (not required for tests).

## Local Development Setup

1.  **Clone the repository**:
    ```bash
    git clone <repository-url>
    cd tabric
    ```

2.  **Install dependencies**:
    ```bash
    npm install
    ```

3.  **Compile the extension**:
    ```bash
    npm run compile
    ```

4.  **Run extension in Debug mode**:
    - Open the project in VS Code.
    - Press `F5` to open a new [Extension Development Host] window.

## Provider Configuration

Tabric supports three provider modes: `local`, `cloud`, and `hybrid`. Configure these in your VS Code settings (`settings.json`):

```json
{
  "tabric.providerMode": "local",
  "tabric.localEndpoint": "http://localhost:11434",
  "tabric.localModel": "qwen2.5-coder:7b",
  "tabric.cloudEndpoint": "https://api.example.com/v1",
  "tabric.cloudModel": "code-model"
}
```

- **Local Provider**: Compatible with Ollama.
- **Cloud Provider**: Compatible with OpenAI-style APIs.
- **Hybrid**: Attempts local completion first, falling back to cloud if empty or failing.

## Memory Management

Tabric uses a deterministic memory layer based on project-local rules.

- **Initialize Memory**:
  Run the command `Tabric: Initialize Memory` (`tabric.initMemory`) to create the `.memory/` directory and initial rule templates.
- **Update Memory**:
  Run the command `Tabric: Update Memory` (`tabric.updateMemory`) after modifying memory rules to refresh the resolver.

## Testing

- **Unit Tests**:
  ```bash
  npm test
  ```
- **Integration Tests**:
  ```bash
  npm run test:integration
  ```
- **Type Checking**:
  ```bash
  npm run check-types
  ```

## Packaging and Local Installation

To package the extension into a `.vsix` file for local installation:

1.  **Package the extension**:
    ```bash
    npm run package:vsix
    ```
    This will generate a file named `tabric-0.0.1.vsix`.

2.  **Install locally**:
    - Open VS Code.
    - Go to the Extensions view (`Ctrl+Shift+X`).
    - Click the `...` (More Actions) menu in the top right.
    - Select **Install from VSIX...**.
    - Select the generated `tabric-0.0.1.vsix` file.

## Verification Checklist

Before considering the setup successful, verify the following:
- [ ] `npm run check-types` passes without errors.
- [ ] `npm test` passes all unit tests.
- [ ] `npm run test:integration` passes (uses mocked adapters).
- [ ] `npm run package:vsix` produces a valid `.vsix` file.
- [ ] `Tabric: Initialize Memory` command correctly creates the `.memory/` structure.
- [ ] Inline completions appear as grey text when typing in supported files.

**Approved by:** [User Name/Date]
