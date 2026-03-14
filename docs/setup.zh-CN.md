# Tabric 安装与验证指南

> **关键检查点**：在完成本地开发验证之前，此安装指南必须经过用户评审并批准。

## 前置条件

- **VS Code**：版本 1.108.0 或更高。
- **Node.js**：版本 22.x 或更高。
- **Ollama**：运行本地提供者时需要（运行测试不需要）。

## 本地开发设置

1.  **克隆仓库**：
    ```bash
    git clone <repository-url>
    cd tabric
    ```

2.  **安装依赖**：
    ```bash
    npm install
    ```

3.  **编译扩展**：
    ```bash
    npm run compile
    ```

4.  **在调试模式下运行扩展**：
    - 在 VS Code 中打开项目。
    - 按 `F5` 打开一个新的 [扩展开发宿主] 窗口。

## 提供者配置 (Provider Configuration)

Tabric 支持三种提供者模式：`local` (本地)、`cloud` (云端) 和 `hybrid` (混合)。在 VS Code 设置 (`settings.json`) 中进行配置：

```json
{
  "tabric.providerMode": "local",
  "tabric.localEndpoint": "http://localhost:11434",
  "tabric.localModel": "qwen2.5-coder:7b",
  "tabric.cloudEndpoint": "https://api.example.com/v1",
  "tabric.cloudModel": "code-model"
}
```

- **本地提供者 (Local Provider)**：兼容 Ollama。
- **云端提供者 (Cloud Provider)**：兼容 OpenAI 风格的 API。
- **混合模式 (Hybrid)**：优先尝试本地补全，如果结果为空或失败则回退到云端。

## 记忆管理 (Memory Management)

Tabric 使用基于项目本地规则的确定性记忆层。

- **初始化记忆 (Initialize Memory)**：
  运行命令 `Tabric: Initialize Memory` (`tabric.initMemory`) 以创建 `.memory/` 目录和初始规则模板。
- **更新记忆 (Update Memory)**：
  在修改记忆规则后，运行命令 `Tabric: Update Memory` (`tabric.updateMemory`) 以刷新解析器。

## 测试

- **单元测试**：
  ```bash
  npm test
  ```
- **集成测试**：
  ```bash
  npm run test:integration
  ```
- **类型检查**：
  ```bash
  npm run check-types
  ```

## 打包与本地安装

将扩展打包为 `.vsix` 文件以进行本地安装：

1.  **打包扩展**：
    ```bash
    npm run package:vsix
    ```
    这将生成一个名为 `tabric-0.0.1.vsix` 的文件。

2.  **本地安装**：
    - 打开 VS Code。
    - 进入扩展视图 (`Ctrl+Shift+X`)。
    - 点击右上角的 `...` (更多操作) 菜单。
    - 选择 **Install from VSIX... (从 VSIX 安装...)**。
    - 选择生成的 `tabric-0.0.1.vsix` 文件。

## 验证清单

在认为设置成功之前，请验证以下内容：
- [ ] `npm run check-types` 无错误通过。
- [ ] `npm test` 通过所有单元测试。
- [ ] `npm run test:integration` 通过（使用 Mock 适配器）。
- [ ] `npm run package:vsix` 产出一个有效的 `.vsix` 文件。
- [ ] `Tabric: Initialize Memory` 命令正确创建 `.memory/` 结构。
- [ ] 在支持的文件中输入时，内联补全以灰色文字显示。

**审批人：** [用户姓名/日期]
