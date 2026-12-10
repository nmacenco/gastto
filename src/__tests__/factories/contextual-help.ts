import type { ConversationState } from '../../domain/entities/ConversationState';
import type { SpreadsheetConfig } from '../../domain/entities/SpreadsheetConfig';

export function buildHelpConversation(review = false): ConversationState {
  return {
    userId: 'help-user',
    revision: '7',
    currentState: review ? 'EXPENSE_REVIEW' : 'IDLE',
    enteredAt: new Date(),
    updatedAt: new Date(),
    expiresAt: review ? new Date(Date.now() + 600_000) : null,
    statePayload: review
      ? {
          extracted: {
            monto: 20,
            moneda: 'EUR',
            categoriaRaw: null,
            subcategoriaRaw: null,
            fechaRaw: null,
            medioPago: null,
            confianzaCategoria: 'nula',
            confianzaSubcategoria: 'nula',
          },
          rawMessage: 'café 20 euros',
          resolvedDate: '2026-11-29',
          resolvedCategory: null,
          resolvedCategoryId: null,
          categoryStatus: 'none',
          reviewBinding: {
            operationId: 'abcdefghijklmnopqrstuv',
            revision: 1,
            presentedAt: new Date(Date.now() - 1000).toISOString(),
          },
        }
      : null,
  };
}

export function buildHelpConfig(): SpreadsheetConfig {
  return {
    id: 'help-config',
    userId: 'help-user',
    provider: 'google',
    fileId: 'file-1',
    fileName: 'Gastos',
    sheetName: 'Noviembre',
    isActive: true,
    headerRowIndex: 0,
    accessVerifiedAt: new Date(),
    categoriesConfirmedAt: new Date(),
    createdAt: new Date(),
    updatedAt: new Date(),
  };
}
