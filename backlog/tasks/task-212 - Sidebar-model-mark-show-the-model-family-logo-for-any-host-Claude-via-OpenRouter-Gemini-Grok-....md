---
id: TASK-212
title: >-
  Sidebar model mark: show the model family logo for any host (Claude via
  OpenRouter, Gemini, Grok, ...)
status: To Do
assignee: []
created_date: '2026-12-07T12:30:47Z'
labels:
  - desktop
  - sidebar
dependencies: []
priority: low
type: enhancement
ordinal: 220000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Child thread rows in the sidebar show a small model mark after the title (apps/desktop/src/features/threads/model-mark.ts, sidebar.tsx). It maps only four provider ids (anthropic, claude-bridge -> Claude; openai, openai-codex -> OpenAI). Any other host shows no mark, so Claude via OpenRouter, Bedrock, Vertex or GitHub Copilot, and models from other makers (Gemini, Grok, Mistral, DeepSeek, Qwen, ...), are unmarked.

Idea: pick the mark from the model family, derived from the model id, regardless of host. Needs matching rules for model ids and a vendored, colored logo per family. Deferred from the change that replaced the hand-drawn Claude/OpenAI glyphs with real logos and fixed their vertical alignment; the user chose to keep that change to Claude and OpenAI only.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A child thread running a Claude model through any host (anthropic, claude-bridge, openrouter, amazon-bedrock, google-vertex, github-copilot) shows the Claude logo
- [ ] #2 Child threads on Gemini, Grok, Mistral, DeepSeek and Qwen models show that family's logo
- [ ] #3 A model id that matches no family shows no mark
<!-- AC:END -->
