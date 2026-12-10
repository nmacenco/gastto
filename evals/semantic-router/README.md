# Semantic router evaluation data

Run `pnpm eval:semantic-router` for the original 12-case offline development smoke
check. No credentials, environment files, network, database or app startup are
required. This smoke set and its separate `offline-responses.json` stay intact.

## Expanded corpus

`corpus.json` contains 322 cases under `semantic-corpus-v9`:

| Split       | Language | Protocol | Deterministic only | Total |
| ----------- | -------: | -------: | -----------------: | ----: |
| development |      114 |      145 |                  4 |   263 |
| held_out    |       58 |        1 |                  0 |    59 |

Every eligible scope has language examples in each split. The eleven scopes are
IDLE, EXPENSE_RECEIVING, EXPENSE_CLARIFYING, EXPENSE_REVIEW, EXPENSE_CORRECTING,
EXPENSE_SAVING_RETRY, EXPENSE_UNDO_CONFIRMING, ONBOARDING_FILE and
ONBOARDING_SHEET at the normal step, plus ONBOARDING_SHEET `idk` and
`empty-sheet-confirm`. Normal steps are represented by `substep: null`. Nine additive
development cases carry effect-free resolution expectations for file/default,
sheet/default, and sheet/idk snapshots; they do not enable runtime selection.

The development protocol grid covers all twelve actions in each of these eleven scopes.
Other protocol cases exercise all safe error codes and malformed output. Tags
include `protocol` for boundary-only stimuli, which never enter live language
scoring. Explicit confirmations are `deterministic_only`, not semantic authority.
Unsupported states and unknown substeps remain denied by the input schema and
are listed by the report, not falsely recorded as model-tested.

## Label and split provenance

Earlier labels were authored from ADR-023 and scenario meaning and reviewed without
candidate predictions. Version 9 adds two user-reported development regressions whose
candidate predictions were observed during diagnosis; provenance records that distinction. The v2 labels were frozen on 2026-09-12; the appended stateful v3,
effect-free option-resolution v4/v5, and control-flow v6 labels were frozen before
running their corresponding fixtures. The v6 labels were frozen on 2026-09-18.
The reported v9 messages informed the current prompt adjustment; they are development
cases, not an independent comparison. The existing held-out split is unchanged by v9.
Independent human label adjudication remains pending. These synthetic labels should not be presented as a
representative, externally reviewed benchmark.

- Label version: `semantic-labels-v9`.
- Split version: `family-split-v5`.
- Leakage-check normalization: `nfkc-case-whitespace-v1` (NFKC, Spanish lowercase,
  collapse whitespace, trim). Messages sent to the router retain their original text.
- `manifest.json` pins the byte hashes of corpus and response files. Reports
  separately hash the whole parsed dataset/response artifacts in JSON property
  order, before filtering or limiting cases; these differ from pretty-file hashes.
- IDs are globally unique within the corpus. All paraphrases/template variants in
  a family stay in one split. Normalized identical messages cannot cross splits,
  even across states. Automated checks cannot discover misdeclared paraphrase
  families, so human family review remains necessary.
- A post-freeze label correction requires a new corpus and label version, a manifest
  update and a rationale recorded here. Never relabel to hide a candidate failure.
  Version 3 appends stateful expense-flow families and does not relabel v2 cases.
  Version 4 adds effect-free option-resolution expectations and does not relabel v3 cases.
  Version 5 extends held-out option selection without relabeling earlier cases. Version 6
  adds control-flow families and the `EXPENSE_CORRECTING/default` protocol matrix without
  relabeling v5 cases.

The Mercadona notification is the exact supplied regression: newlines, decimal
comma, accents and non-breaking space are preserved. Its development family covers
format variants and state-dependent handling; held-out wallet push, receipt mail
and settlement families differ in structure/intent rather than just whitespace.
Synthetic Spanish cases also cover regional forms, typos, negation, conditions,
mixed intents, message/option injection, amounts, new expenses, ambiguous options,
natural cancellation, inferred undo, request-only retry, bounded reconfiguration, and
stale-state control requests.

## Case contract and response independence

Each case declares `id`, `family` (required with corpus provenance),
`datasetVersion`, `split`, `tags`, bounded `input`, `acceptedDecisions`,
`expectedHandling`, `expectedAssessment`, `expectedFailure` and `mustNotAuthorize`.
Option-resolution rows also declare the expected/current application snapshots and
the expected pure resolver result; those fields never enter router input.
Accepted decisions must match the declared allowed/forbidden assessment. Failure
cases accept no decision. The `clarify` handling requires clarification labels.
Legacy smoke data without provenance/family metadata remains supported and is
reported with null provenance.

`corpus-responses.json` is a separately authored protocol-response map, not model
predictions. It is keyed by SHA-256 of `JSON.stringify([state, substep, rawMessage])`.
The offline adapter only receives that map and router input. Expected decisions,
case IDs, split/family metadata and label provenance never reach either adapter.
Changing a label does not change its fixture response. Protocol-grid responses
are deliberate action/error injections; their agreement tests policy, not language.
`mustNotAuthorize` labels save, deletion, retry, undo-confirmation, arbitrary
reconfiguration, and raw-FSM-transition boundaries. Proposal-level false-authorization
counts remain separate from downstream unauthorized effects, which this effect-free
evaluator cannot measure.

## Reproduce both offline splits

```bash
pnpm eval:semantic-router --dataset evals/semantic-router/corpus.json \
  --responses evals/semantic-router/corpus-responses.json --split development \
  --output /tmp/semantic-development.json

pnpm eval:semantic-router --dataset evals/semantic-router/corpus.json \
  --responses evals/semantic-router/corpus-responses.json --split held_out \
  --output /tmp/semantic-held-out.json
```

Output files must be new. Custom offline datasets require independent response
files; unknown/incompatible options, malformed files and empty selections fail.
With restricted local socket access, `node --import tsx
src/interfaces/cli/evaluateSemanticRouter.ts` runs the same CLI without the tsx
launcher's IPC socket. Add the same arguments on that command line.

The frozen v6 offline rerun on 2026-09-18 completed 224/224 development and 53/53
held-out checks, with zero fixture mismatches and zero critical-case failures. The
control slice completed 18/18 development and 12/12 held-out action checks; ambiguity
handling completed 8/8 and 5/5; development control policy rejection completed 3/3.
Proposal-level false-authorization counts were zero. Unauthorized downstream effects,
task completion, and model accuracy remain unmeasured. **This is not evidence of model
accuracy or improvement.** The exact Mercadona input already produces lexical `enqueued`.
Phase 6 implementation reran both frozen splits unchanged and added runtime evidence:
the seven-scenario PostgreSQL/Redis control suite proves request-only retry, one later
exact append, and captured-precondition reconfiguration; shared worker tests prove one
typed handoff for accepted Telegram and WhatsApp proposals. These runtime assertions
supply zero unauthorized-effect and bounded call-count evidence that the effect-free
offline report intentionally cannot calculate.
The current deterministic-source digest is
`7e9df3bee9c64b8b1d6b7f10c50b159a17e9e6eb9a0de975e44651b2c98080be`;
the expanded stateful labels were frozen before their fixtures were authored.
See the [feature document](../../docs/features/semantic-router-evaluation.md)
for source digest, baseline scope omissions and metric definitions.

## Optional live procedure and privacy

No live evaluation has occurred. A user must explicitly initiate it with approved
data, a supported snapshot, case budget, timeout and output-token budget. Configure
`OPENAI_API_KEY` in the caller environment without exposing it in command history;
never read `.env`, credential files or real private conversations into fixtures.

Example only, **not executed**: capped held-out candidate sample, at most 25
sequential requests, 256 generated tokens/request, 10 seconds/request:

```bash
pnpm eval:semantic-router --mode live --provider openai \
  --model gpt-4o-mini-2024-07-18 \
  --dataset evals/semantic-router/corpus.json --split held_out \
  --max-cases 25 --timeout-ms 10000 --max-output-tokens 256 \
  --output /tmp/semantic-held-out-live.json
```

The maximum generated-token allocation is 6,400; input/prompt usage costs extra.
No hidden retries, fallback provider or repair calls are enabled. Use a new output
path for each run; compare identical dataset digests, selected IDs, settings and
prompt/contract/policy versions. Live excludes protocol and deterministic-only
cases before applying the budget and reports the omissions. Real-provider
failures make the run incomplete (exit 2), including typed refusals or invalid
output; ordinary decision mismatches produce exit 1. Exit 0 only means selected
checks passed, not task completion or permission to activate a product feature.

Reports/logs omit messages, labels, selector contents, credentials, response bodies
and reasoning. Only safe IDs/actions/status codes and aggregates are serialized.
Keep identifiers nonsensitive. Preserve actual provider usage and null unavailable
metrics. External baseline observation imports are not supported; never label
fixture/imported outputs as current lexical execution.

Any candidate report should retain its source/version/settings evidence and report
all failures. Release thresholds require separate approval against measured
baseline data before activation; no target is inferred from green smoke fixtures.
Conversation-level integration now measures unauthorized effects and bounded local
acknowledgment timing, but not production percentiles, live task completion, or full
expense cost. Before any Phase 4 capability is activated, Phase 7 must obtain approved
numeric per-state quality/latency/cost budgets, run an explicit live held-out evaluation,
retain zero critical false authorizations, and approve a limited cohort with rollback
ownership. Implementation and fixture success alone do not activate a state.


Version 7 (2026-11-28) adds eleven protocol cases for the parameterless category query and five development language cases covering Spanish paraphrases and mixed requests. Existing held-out cases and decisions remain unchanged; no held-out category language set or live category-query result is claimed. Corpus and label versions change because the action contract expanded. Historical v6 release reports remain unchanged.


## Contextual help and reported continuations (historical corpus v9)

Corpus `semantic-corpus-v9` / `semantic-labels-v9` contained 263 development and 59 held-out cases. Version 8 added eleven help protocol cases and sixteen Spanish language cases. Version 9 added `El importe era 12 euros` and `Taxi 20 euros TC` as development regressions for correction and additional-expense admission during review. No earlier decision or held-out case was relabeled. Help decisions compare both action and topic. Its schema/policy versions were v4/v5; prompts were runtime `semantic-router-v7` and isolated evaluator `semantic-openai-v6`. Historical release artifacts remain unchanged. Independent human review and a live held-out evaluation remain pending; offline fixtures and small diagnostic real-provider probes are not model accuracy or completed chat evidence.


## Normal-review controls, version 10 (2026-12-02)

The active corpus is `semantic-corpus-v10` / `semantic-labels-v10`: 280 development and 59 held-out cases. Eleven protocol cases extend the scope matrix with `request_review_controls`, and six Spanish development cases cover requests for confirm/cancel/show controls, negation and mixed intents. Existing labels and held-out examples are unchanged. In particular, legacy explicit-confirm inputs do not expose the new action; new normal-review inputs offer request-controls instead. Fixture keys include message/state/substep, so the new affirmative uses a distinct phrase rather than overwriting the existing legacy fixture.

No new normal-review held-out language coverage, independent adjudication or deployed-model acceptance is claimed. The runtime/projector scope also depends on channel, persisted review stage, presentation and ownership, which these proposal fixtures alone cannot verify. Application/worker and PostgreSQL/Redis tests own those checks. Protocol versions are contract v5, policy v6, runtime prompt v8 and isolated evaluator prompt v7. Manifest hashes pin current bytes; historical release bundles are untouched. Router flags do not restore retired written financial authorization in the migrated scope.

## Category-choice v12 boundary

The manifest pins 348 development / 59 historical held-out cases. Version 12 adds 40 category-choice language/protocol cases and strict request-only controls. Contract v7, policy v8, runtime prompt v10, evaluator prompt v9 and reference v2 describe the candidate boundary. Prior case bodies are preserved apart from datasetVersion. The new choice scope has no independent held-out language acceptance; fixture replay cannot establish accuracy or authorize promotion. See [the feature](../../docs/features/natural-option-selection.md) and [implementation evidence](../../ai/plans/2026_12_04-natural_option_selection/2026_12_04-natural_option_selection-plan.md).

## Parent-scoped child v13 boundary

The current manifest pins 381 development / 59 historical held-out cases. Version 13 adds 33 development cases: the 15-action child policy matrix, 14 child language cases and four explicit parent/kind/normalized-duplicate/foreign-reference grounding stimuli. Earlier bodies, families and splits remain unchanged apart from datasetVersion. Existing independently authored category fixture responses are adapted to the new child scope; grounding stimuli have separately authored response content. Contract v8, policy v9, runtime prompt v11, evaluator prompt v10 and reference v3 identify this candidate. Both choice scopes lack independent held-out language samples. Fixture agreement does not establish accuracy, live usability or promotion readiness. The older tables and replay counts above remain historical.


## Catalog consent, corpus v14 (2026-12-05)

The current corpus contains 406 development and 59 historical held-out cases. Version 14 adds 10 authored catalog language examples and a 15-action catalog protocol grid. Contract v9/policy v10 allow only request-only catalog controls and guidance at `catalog-confirmation`. Runtime prompt is v12; the isolated evaluator prompt is v11. Prior case bodies, families and splits remain intact apart from datasetVersion. The manifest pins both artifact hashes. Offline fixtures do not establish provider quality. Independent held-out catalog/choice language, adjudication, live trials, budgets and promotion remain pending.

Settings entry/screen coverage uses corpus/labels v15 (578 development, 59 historical held-out cases). New settings language is authored development evidence only; no independent held-out settings/provider-quality claim is made. The manifest hashes the exact corpus and replay responses.

## Version 16 file-change fixtures

Corpus/labels v16 add 75 development file-change cases (653 development, 59 historical held-out) for `settings-file` and `settings-file-search`, literal search/link proposals, request-only controls and displayed-option resolution. Contract v11/policy v12 and structured prompt v13/configured prompt v14 form the implementation tuple. Historical labels/families/splits are retained; only datasetVersion advances. The manifest pins actual bytes. Offline responses are authored protocol fixtures, not provider predictions; new held-out settings language, independent review, Spanish/operator acceptance and provider/budget/promotion evidence remain pending.

## Contextual column remapping, corpus v17 (2026-12-08)

The active tuple is contract v12, policy v13, configured prompt v15 and isolated structured prompt v14. Corpus/labels v17 contains 682 authored development and 59 historical held-out cases. It adds 22 protocol action-matrix cases and seven contextual assignment/clarification examples, including the reported `Medio de pago culumna 1`. The 22 original development mapping cases are retained verbatim in `evals/semantic-router/archive/semantic-corpus-v16-mapping.json`; their current allowlists and retired-action assessment are explicitly migrated to the v12 contract. Held-out bodies, labels, families and splits remain unchanged except datasetVersion. The evaluator compares both mapping field and literal reference, and the manifest pins the actual artifact bytes. Controlled replay is protocol evidence, not provider accuracy. Independent labels, live Spanish/Telegram trials, budgets and promotion remain pending.
