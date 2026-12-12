# Bind Onboarding Controls to the Delivered Prompt

**Date**: 2026-12-12
**Status**: Accepted
**Deciders**: Product owner (approved the contextual onboarding controls plan on 2026-12-12, chose to keep typed replies and requested full execution)

## Context

Telegram onboarding showed every choice as numbered text: provider, file, sheet, column mapping, categories and payment methods. Settings, expense review, undo and retry already use inline buttons bound to the exact delivered state ([settings entry](./2026-12-06-bind-contextual-settings-entry-and-sheet-consent.md), [undo and retry](./2026-12-08-bind-undo-and-retry-controls.md)). The [settings ADR](./2026-12-06-bind-contextual-settings-entry-and-sheet-consent.md) excluded onboarding explicitly. The [contextual conversation master plan](../../ai/plans/2026_11_28-contextual_conversation_master/2026_11_28-contextual_conversation_master-plan.md) prefers button-only consent.

## Considered Options

1. **Button-only onboarding on Telegram.** Typed numbers and `sí` become guidance.
   - Pros: one consent path, consistent with undo and retry.
   - Cons: breaks every in-flight onboarding and the written habits of existing testers. Recovery depends on button delivery.
2. **Bound buttons in addition to the typed path.**
   - Pros: no regression for typed replies, WhatsApp is unchanged, and a failed keyboard still leaves the prompt usable.
   - Cons: two input paths per screen. The typed path keeps its current validation instead of gaining button-level binding.
3. **Unbound buttons that send the typed text.**
   - Pros: least code.
   - Cons: old buttons would act on new lists, the same class of defect the settings and review ADRs removed.

## Decision

We chose **option 2**.

- Telegram onboarding prompts carry inline buttons. The binding is stored in `statePayload.onboardingPresentation` with these fields:
  - version, reference
  - screen: `provider`, `file`, `sheet`, `mapping`, `categories` or `payment`
  - a SHA-256 binding hash of the payload
  - the shown options and allowed actions
  - `presentedAt`
  - a 24-hour `expiresAt`
- The binding hash excludes the presentation itself and the category proposal's `categoryPresentation` delivery evidence.
- Callback data is `ob1:<verb>:<reference22>[:<position>]`. It carries no IDs, names or state.
  - Verbs: `o` option, `n` search/"No sé", `c` confirm, `l` list columns, `s` other sheet, `x` cancel.
- A tap is valid only when all of the following hold:
  - the reference is the current delivered one;
  - the screen still matches the state;
  - the payload hash is unchanged;
  - the receipt time is within `presentedAt <= receivedAt < expiresAt`;
  - the verb and option were offered.
  
  Any other tap gets `onboardingCopies.controlsStale()` and changes nothing.
- A valid tap only selects an existing use-case entry point:
  - `InitiateCloudConnection`
  - `selectDisplayedFile`, `requestSearch`
  - `selectDisplayedSheet`, `requestIdk`
  - `ConfirmColumnMapping`, `CorrectColumnMapping.listColumns`, "other sheet"
  - `ConfirmCategories.execute`, which is both the first consent and the exactly-once payment commit
  - `CancelConversationFlow`
  
  Those use cases keep their own validation. Taps make no semantic-router call.
- Delivery order: persist the binding with `presentedAt: null`, send the keyboard, and only after success mark it presented.
  - If the keyboard fails, the plain prompt is sent and the binding stays unusable.
  - Category evidence (`categoryPresentation`) is recorded only if the text reached the user.
- Every re-proposal or correction strips or replaces the binding, so older buttons go stale.
- Typed replies stay valid on Telegram (owner decision, 2026-12-12). This is a documented exception to the master plan's button-only direction for onboarding. WhatsApp receives the same text without buttons.

## Rationale

- Option 2 reuses the settings delivery loop (`deliverBoundControls`) and presenter port without weakening the typed path that production users rely on.
- The binding prevents old taps from applying to changed lists, proposals or reviews (STATE-01, AUTH-01).
- Delegating to existing entry points keeps a single implementation of each effect (MAINT-01).

## Consequences

### Positive

+ Telegram onboarding can be completed by tapping.
+ Old, repeated or expired taps are harmless.
+ A tap works with the LLM down.

### Negative

- Two input paths per onboarding screen.
- Possible duplicate prompt.
  - When does it happen: Telegram delivers the keyboard but the send is reported as failed (for example, a timeout after delivery).
  - What the user sees: the plain-text fallback repeats the prompt, so it appears twice.
  - Why it is safe: the first message's binding is never marked as presented, so its buttons answer as stale. Typed replies work on either copy.
  - Why we accept it: sending twice is preferred over risking an onboarding with no visible prompt.
  - Precedent: the settings controls flow behaves the same way.
- Rollback: an older image rejects `ob1` callbacks as invalid. Its strict file and sheet payload schemas also reject a stored `onboardingPresentation`, so a user in the middle of a file or sheet list sees the invalid-selection prompt until the list is re-sent or the flow is cancelled. There is no migration.

### Deferred

- An OAuth URL button.
- Buttons for the `no-header` row choice and `empty-sheet-confirm`.
- WhatsApp interactive messages.
- The unused `step === 'resume'` mapping branch.

## References

- Plan: [contextual onboarding controls](../../ai/plans/2026_12_12-contextual_onboarding_controls/2026_12_12-contextual_onboarding_controls-plan.md)
- Code:
  - `src/domain/value-objects/onboarding-callback.ts`
  - `src/application/services/onboarding-presentation.ts`
  - `src/application/use-cases/spreadsheet/PresentOnboardingControls.ts`
  - `src/interfaces/workers/onboarding-controls.ts`
