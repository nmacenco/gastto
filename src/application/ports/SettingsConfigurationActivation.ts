import type {
  ConversationState,
  ConversationStatePrecondition,
} from '../../domain/entities/ConversationState';
import type { GasttoField, SpreadsheetProvider } from '../../domain/entities/SpreadsheetConfig';

export interface SettingsDestinationCandidate {
  flowId: string;
  proposalId: string;
  sourceConfigId: string;
  provider: SpreadsheetProvider;
  fileId: string;
  fileName: string;
  sheetName: string;
  headerRowIndex: number;
  accessVerifiedAt: Date;
  mappings: Array<{ field: GasttoField; columnIndex: number; columnHeader: string }>;
  categories: Array<{ name: string; subcategories: string[] }>;
  paymentMethods: string[];
  accountChangeRequestId?: string;
}

export interface SettingsConfigurationActivation {
  execute(input: {
    userId: string;
    expected: ConversationStatePrecondition;
    candidate: SettingsDestinationCandidate;
    /** Validated transport context, never a model proposal or candidate field. */
    channel?: 'telegram' | 'whatsapp';
    authorization?: {
      readonly reference: string;
      readonly receivedAt: string;
      readonly sourceMessageId: string;
    };
  }): Promise<
    { status: 'activated'; configurationId: string; state: ConversationState } | { status: 'stale' }
  >;
}
