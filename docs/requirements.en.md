# Tabric Requirements Analysis (V1)

## Background and Problem
Developers often face latency or privacy concerns when using cloud-based AI completion tools. Additionally, completion quality can be inconsistent or inaccurate depending on the context. Existing solutions can be overly complex or lack a lightweight, deterministic way to provide project-specific knowledge. `tabric` aims to solve this by providing a fast, predictable, and privacy-conscious VS Code extension focused purely on Tab-driven inline autocomplete with internal quality tracking.
## Target Users
Developers who require:
- Low-latency inline code completions.
- Choice between local (Ollama) and cloud (OpenAI-compatible) providers.
- A predictable way to inject project-specific knowledge (Tab-memory).
- A minimal, non-intrusive AI assistant experience.

## V1 User Story
As a developer, I want to see grey-text inline completions as I type. When a suggestion is useful, I can press `Tab` to accept it. I want to be able to explicitly initialize and update a project "memory" to improve the relevance of these suggestions without complex background indexing.

## Goals (In-Scope)
- **Fast Inline Autocomplete**: Provide grey-text suggestions in the editor.
- **Provider Support**: Support one local provider (`Ollama`) and one cloud provider (`OpenAI-compatible`).
- **Tab-Memory**: Implement an explicit-command-driven system (`init-memory`, `update-memory`) that is Tab-specific and lightweight.
- **Deterministic Context**: Use a bounded prefix/suffix context for completion requests.
- **Bilingual Documentation**: All requirements, design, and setup docs are provided in English and Chinese.
- **Internal Quality Tracking**: Track Tab acceptance rates in the background to help evaluate the accuracy and usefulness of completions (non-user-facing in V1).
## Non-Goals (Out-of-Scope V1 Exclusions)
The following features are explicitly **excluded** from V1:
- Next-edit or multi-step editing.
- Chat panels or webviews.
- Agentic loops or autonomous background tasks.
- Jump or import suggestions.
- Semantic retrieval, embeddings, or vector databases.
- Automated background memory learning.

## Provider Requirements
- **Local Default**: `Ollama`.
- **Cloud Default**: `OpenAI-compatible` HTTP provider.
- **Contract**: Both providers must adhere to a single, shared completion contract.

## Memory Requirements
- **Boundary**: Memory must be Tab-specific and locally stored.
- **Mechanism**: Triggered only by explicit commands: `tabric.initMemory` and `tabric.updateMemory`.
- **Runtime**: Lightweight rule-matching at request time; no heavy background processes.

## Success Criteria
- Extension successfully provides inline completions from both local and cloud providers.
- Memory commands produce deterministic artifacts that influence completions.
- Extension host remains performant with zero interference in unsupported editor states.
- All verification tests (unit and integration) pass.
- Tab acceptance-rate statistics are tracked in the background to evaluate completion usefulness.
## Review Gate
> **User Review Required**: This requirements document must be reviewed and approved by the user before proceeding to Task 2 (Design).

**Approved by:** [User Name/Date]
