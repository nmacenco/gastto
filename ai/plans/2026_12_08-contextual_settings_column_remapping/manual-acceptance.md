# Manual acceptance: contextual destination column remapping

Status: pending. Automated fixtures and disposable PostgreSQL/Redis workflows do not establish live Telegram delivery or provider interpretation quality. Both implementation phases are available for this review; no local-stack rebuild/recreation was performed by the agent.

## File and sheet changes

Run the following separately for `3. Cambiar planilla` and `4. Cambiar hoja` after opening settings with `Quiero cambiar de archivo` or `Quiero cambiar de hoja`.

1. Note the currently active file and sheet. Choose a test destination with a payment header in column 1 and a proposed mapping that omits `medio_pago`. For a sheet change, choose `Volver a mapear` when offered.
2. Verify column review lists available column positions and the missing payment field. Send the original reported wording `Medio de pago culumna 1`. Expect the proposed `medio_pago: 1` association, preserved unrelated mappings and no activation. If the real model clarifies or rejects it, record the exact input/reply separately from application validation.
3. Try an occupied column, such as `medio_pago=2` when column 2 belongs to another field. Expect one explanation and unchanged proposal/current controls. Try `fecha en "Pago"`: only the requested date field may move if the target is free; an incorrect payment-field proposal must not apply.
4. Press the current `Continuar revisión` button to review categories and again to review payments. A mapped populated column identifies its number/header and lists its values. There should be one full payment review per advancement, in addition to any ingress acknowledgment.
5. Send `agregar Efectivo`, `renombrar Efectivo a Contado`, and `quitar Contado`, one at a time. Expect one updated review for each accepted edit, unchanged column associations and an unchanged active destination. A nonexistent removal should produce one explanation and preserve valid controls.
6. Try an old continuation/activation button. Expect no state change or activation. Send `sí` and `confirmar`: neither activates the candidate. `/ajustes` recovers the current controls; it does not replay an edit.
7. Press the current `Activar esta planilla` or `Activar esta hoja` button. Verify the proposed destination, mapping and catalog are active for the next expense. Confirm an existing historical expense retains its original file/sheet. Repeat the old activation button and check that another configuration is not created.
8. In a separate attempt, use `/cancelar` and verify the candidate is discarded and the previous destination remains active.

## Empty and deliberately unmapped columns

- Mapped-empty: select a payment column containing only its header. Review must identify the column, explain that no methods were found and allow `agregar Efectivo`. Final activation persists both the column association and the catalog.
- Intentionally unmapped: leave `medio_pago` absent. Review must explain that methods remain local to Gastto. Add `Efectivo`; the column mapping must remain absent. Activation is allowed through the final current button with this explicitly reviewed local catalog.
- Return to mapping: from the unmapped payment review, press `Volver` to categories and `Volver` again to columns. Associate the payment column and verify categories and payments must be reviewed again before activation. Previous final controls must remain ineffective.

## Recovery evidence

For a destination with a large catalog (for example 29 long category names), expect one complete payment review across multiple messages, each within the transport limit. All category/subcategory and payment names must remain visible. Editing/activation instructions and activation/back/cancel buttons appear in the final message. `/ajustes` must recover this same review without blocking on message length or changing the catalog/deadline.

Controlled automated cases cover provider read failure, lost source/lease ownership, failed presentation/marking and recovery without repeated reads/edits or renewed expiry. If a live read fails, expect one explanation directing you to the current `Continuar revisión` button, `/ajustes` or `/cancelar`; category review and the old active destination must remain intact. Record actual behavior without forcing faults in the user's data or infrastructure.

For every unexpected result, record the exact message/button, bot reply, expected result, flow origin, reviewed stage and whether the active destination changed. Independent labels, live-provider accuracy, cost/latency budgets and release/promotion remain separate pending evidence.

| Manual scenario | File change | Sheet change |
| --- | --- | --- |
| Contextual missing-column assignment and populated review | Pending | Pending |
| Mapped-empty column and manual catalog addition | Pending | Pending |
| Deliberately unmapped local catalog | Pending | Pending |
| Back/remap and renewed downstream reviews | Pending | Pending |
| Old controls, text confirmation and cancellation | Pending | Pending |
| Explicit activation and historical destination preservation | Pending | Pending |
