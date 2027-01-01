## ADDED Requirements

### Requirement: A thread stopped for its billing asks for no summary

A thread that is stopped for its billing SHALL request no activity summary until the user acts. Its model-free line SHALL stay.

#### Scenario: A thread stopped for its billing requests no summary

- **WHEN** a running thread with the model-free text "Ran pnpm test" is stopped for its billing and its run ends, and then the stop is cleared and a new run starts and ends
- **THEN** after the first run the summary stub was not called and the activity is "Ran pnpm test" with source "output"
- **AND** after the second run the summary stub was called once

## MODIFIED Requirements

### Requirement: The summarizer uses only the small fallback models

`summarizeThreadActivity` SHALL send one request with the thread's title and recent output to a small model: by the `thread-billing` requirement "Small requests use the credential of the billing pick", or, without a billing pick, to the first small fallback model that has a sign-in. It SHALL never choose the thread's own model. It SHALL return the model's text, or null when that model has no sign-in or the request fails.

#### Scenario: The summary goes to a fallback model with the recent output

- **WHEN** a local model server stands in for every provider, the thread's own provider "local-selected" and the fallback provider "openai" have sign-ins, and `summarizeThreadActivity` is called for a thread on "local-selected/local-model" with the title "Fix sidebar" and the excerpt "Tool: Ran pnpm test"; then it is called again with no provider signed in; then again with "openai" signed in and the server answering HTTP 500
- **THEN** the first call sends exactly one request, to model "gpt-5.4-mini", with no request to "local-model"; that request's user text contains "Fix sidebar" and "Tool: Ran pnpm test" and is at most 4500 characters long; the call returns the server's answer text; the second call sends no request and returns null; the third call returns null
