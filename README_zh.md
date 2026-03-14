# Tabric

Tabric 是一款性能优先的 VS Code 插件，提供内联 Tab 补全功能。它利用本地或云端 LLM 提供商提供快速、灰色的文本建议，并辅以确定性的项目本地内存层。

## 功能

- **内联自动补全**：在您输入时提供快速、非侵入性的建议。
- **多种提供商选择**：支持本地（兼容 Ollama）和云端（兼容 OpenAI）提供商。
- **确定性内存 (Memory)**：通过项目特定的规则来引导补全，避免了向量数据库的开销。
- **混合模式**：自动从本地切换到云端提供商。

## 插件设置

Tabric 提供以下设置：

- `tabric.providerMode`：在 `local`, `cloud`, 和 `hybrid` 之间切换（默认：`local`）。
- `tabric.localEndpoint`：本地提供商的 HTTP 端点（默认：`http://localhost:11434`）。
- `tabric.cloudEndpoint`：云端提供商的 HTTP 端点。
- `tabric.localModel`：本地提供商的模型标识符（默认：`qwen2.5-coder:7b`）。
- `tabric.cloudModel`：云端提供商的模型标识符（默认：`code-model`）。

## 命令

- `Tabric: Initialize Memory`：初始化本地内存。
- `Tabric: Update Memory`：更新本地内存。
- `Tabric: Use Local Provider`：使用本地提供商。
- `Tabric: Use Cloud Provider`：使用云端提供商。
- `Tabric: Show Debug Info`：显示调试信息。

## 使用方法

1. **配置提供商**：在 VS Code 设置中设置您首选的提供商和端点。
2. **初始化内存**：从命令面板运行 `Tabric: Initialize Memory` 以设置项目规则。
3. **享受自动补全**：在您输入时，Tabric 将提供补全建议。按 `Tab` 键接受建议。
