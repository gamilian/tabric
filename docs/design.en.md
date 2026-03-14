# Tabric Architecture Design (V1)

## V1 Decision Snapshot

The V1 architecture for `tabric` follows a narrow, performance-first approach to inline autocomplete. It prioritizes local-first execution, deterministic memory, and a clean separation between the editor and AI providers.

*   **Product Form**: VS Code Extension (TypeScript).
*   **Core Feature**: Fast, grey-text inline Tab autocomplete.
*   **Providers**: Exactly one local provider (Ollama) and one cloud provider (OpenAI-compatible).
*   **Memory**: Project-local, Tab-specific, deterministic rules only.
*   **Quality**: Internal background acceptance tracking (no user UI).
*   **Reference**: Continue is used as a conceptual architecture reference only. No code is copied.

## Architecture Overview

### VS Code Extension

The extension layer handles the lifecycle of the `tabric` plugin within VS Code. It is responsible for registering the `InlineCompletionItemProvider`, managing settings, and exposing the command palette for memory management.

*   **Responsibilities**:
    *   Initialize the extension host and register commands.
    *   Manage the `InlineCompletionItemProvider` lifecycle.
    *   Connect the VS Code editor state to the Prediction Core.
    *   Capture background acceptance events for quality tracking.
*   **Boundaries**:
    *   Does not handle raw LLM requests.
    *   Does not perform file indexing or complex AST analysis.
    *   Inputs: Editor position, document context, user configuration.
    *   Outputs: Inline completion suggestions (ghost text).

### Prediction Core

The Prediction Core is the central orchestration layer. It manages the request pipeline, including debouncing, request cancellation, context assembly, and provider selection.

*   **Responsibilities**:
    *   Assemble the FIM (Fill-In-the-Middle) prompt using current file context and memory hits.
    *   Coordinate between local and cloud providers based on the configured mode.
    *   Implement a trivial hybrid fallback (Local -> Cloud) if the local provider fails or returns empty.
    *   Cache recent completions to avoid redundant network calls.
*   **Boundaries**:
    *   Does not store persistent memory data.
    *   Does not contain provider-specific network logic.
    *   Inputs: Raw editor context, memory rule hits.
    *   Outputs: Normalized completion strings for the extension layer.

### Provider Adapters

This layer provides a unified interface for different LLM backends. Both Ollama and OpenAI-compatible providers are abstracted behind a single completion contract.

*   **Responsibilities**:
    *   Map the internal completion request to the provider's specific HTTP schema.
    *   Normalize provider responses into a standard "insert" format.
    *   Handle provider-specific errors and timeouts.
    *   Manage request cancellation signals.
*   **Boundaries**:
    *   No knowledge of VS Code APIs or editor state.
    *   No knowledge of the memory system.
    *   Inputs: Standard completion contract.
    *   Outputs: Normalized completion response or error.

### Tab Memory Resolver

The Memory Resolver handles project-specific knowledge. It uses deterministic files created by the user to supplement the autocomplete context.

*   **Responsibilities**:
    *   Read project-local `.memory/` artifacts.
    *   Match current file context against memory rules (e.g., project patterns, naming conventions).
    *   Provide supplemental text snippets to the Prediction Core.
*   **Boundaries**:
    *   Does not use embeddings, vector search, or semantic retrieval.
    *   Does not perform background learning or auto-indexing.
    *   Inputs: Document metadata (filename, language).
    *   Outputs: Relevant text snippets for prompt augmentation.

## V1 Boundaries / Non-Goals

To maintain a fast and stable V1, the following are explicitly out of scope:

*   **No Next-Edit**: Design supports future expansion but excludes implementation of multi-step editing.
*   **No Assistant UI**: No chat panels, sidebars, or webviews.
*   **No Semantic Search**: Memory is rule-based and deterministic, not vector-based.
*   **No Auto-Learning**: Memory is updated only through explicit user commands.
*   **No Agent Loops**: Requests are atomic and one-shot.
*   **No Global Memory**: Knowledge is project-local and Tab-specific.

## User Review Required Before Implementation

> **CRITICAL CHECKPOINT**: Implementation of the `tabric` scaffold and core logic must not proceed until the user has reviewed and approved this design document.

**Approved by:** [User Name/Date]
