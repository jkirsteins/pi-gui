## MODIFIED Requirements

### Requirement: Every provider response is classified for limits

The SDK driver SHALL report each classified response of a thread as a `providerLimit` event with the provider, model id, state and, for a refusal, the known reset time. A response is `refused` on HTTP 429, or on a `rejected` unified status while overage is not allowed. Else it is `extraUsage` by the usage-warning rules, `plan` with other unified headers, `served` below status 400, and gives no event otherwise. A reply that stops a run for a billing mismatch SHALL give no event.

#### Scenario: Responses are classified

- **WHEN** the classifier gets, one at a time: a 429 with unified reset R; a 429 with only `retry-after: 120`; a 200 with status `rejected`, claim `five_hour`, reset R and overage `rejected` (what pi-claude-bridge sends); a 200 with status `rejected` and overage `allowed`; a 200 with claim `overage`; a 200 with status `allowed` and claim `seven_day`; a 200 without unified headers; and a 500 without unified headers
- **THEN** the results are, in order: refused with reset R; refused with reset 120 seconds after the given time; refused with reset R; extra usage; extra usage; plan; served; and none
