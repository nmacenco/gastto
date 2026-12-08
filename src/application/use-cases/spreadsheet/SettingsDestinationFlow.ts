import type { Logger } from 'pino';
import type { SettingsMappingDecision } from '../../../domain/value-objects/conversation-decision';
import {
  ResolveSettingsMappingEdit,
  type SettingsMappingRejection,
} from '../../services/ResolveSettingsMappingEdit';
import { projectSettingsMapping } from '../../services/settings-mapping-context';
import { groundSettingsFileReference } from '../../services/settings-file-reference';
import {
  settingsSourceHash,
  settingsFileLabel,
  currentSettingsPresentation,
  parseSettingsPresentation,
  isMigratedSettingsCandidate,
  isSettingsCandidate,
  isFileSettingsCandidate,
  fileChangeEvidence,
  settingsScreen,
  settingsControlCopies,
} from '../../services/settings-interactions';
import type { ValidateConversationSnapshot } from '../../services/semantic-router/ValidateConversationSnapshot';
import type { ConversationStatePrecondition } from '../../../domain/entities/ConversationState';
import { StaleConversationStateError } from '../../../domain/errors/StaleConversationStateError';
import { paymentSetupCopies } from '../../copies/payment-setup.copies';
import { composeMessage } from '../../copies/compose-message';
import { settingsCopies } from '../../copies/settings.copies';
import { spreadsheetRecoveryCopies } from '../../copies/spreadsheet-recovery.copies';
import { randomUUID } from 'node:crypto';
import type { ConversationState, FsmState } from '../../../domain/entities/ConversationState';
import type { GasttoField, SpreadsheetConfig } from '../../../domain/entities/SpreadsheetConfig';
import { SUPPORTED_GASTTO_FIELDS } from '../../../domain/entities/SpreadsheetConfig';
import type {
  ISpreadsheetConfigRepository,
  IColumnMappingRepository,
} from '../../../domain/ports/repositories';
import type { SpreadsheetPortFactory } from '../../../domain/ports/services';
import type { ValidateSpreadsheetAccessPortFactory } from '../../../domain/ports/spreadsheetAccess';
import type { HeaderDetectionPort } from '../../../domain/ports/headerDetection';
import type { ColumnInferencePort } from '../../../domain/ports/columnInference';
import type { ICategoryReaderPortFactory } from '../../../domain/ports/categoryReader';
import type { ICategoryHierarchyReaderPortFactory } from '../../../domain/ports/categoryHierarchyReader';
import type { CloudStoragePort } from '../../../domain/ports/cloudStorage';
import type { OAuthAccessTokenProvider } from '../../services/OAuthAccessTokenService';
import type {
  SettingsConfigurationActivation,
  SettingsDestinationCandidate,
} from '../../ports/SettingsConfigurationActivation';
import type { TransitionConversationState } from '../conversation/TransitionConversationState';
import type { MessagingOutputPort } from '../../ports/output/messaging.port';
import type { DetectPaymentMethods, PaymentMethodProposal } from './DetectPaymentMethods';
import {
  PaymentMethodCatalog,
  normalizePaymentMethodName,
} from '../../../domain/entities/PaymentMethodCatalog';
import { DomainValidationError } from '../../../domain/errors/DomainValidationError';
import type { CandidateOAuthTokenService } from '../../services/CandidateOAuthTokenService';

type Mapping = SettingsDestinationCandidate['mappings'][number];
type Category = SettingsDestinationCandidate['categories'][number];
export type SettingsPaymentReadFailure = {
  readonly status: 'payment_read_failed';
  readonly text: string;
};
export type SettingsDraftEditRejection = {
  readonly status: 'edit_rejected';
  readonly reason: 'unsupported_request';
  readonly text: string;
};
const paymentReadFailure = (): SettingsPaymentReadFailure => ({
  status: 'payment_read_failed',
  text: 'No pude leer los medios de pago de la hoja propuesta. La revisión de categorías y tu destino actual siguen sin cambios.\n\nPulsá Continuar revisión para reintentar. /ajustes recupera los controles; /cancelar permite salir.',
});
type Payload = Record<string, unknown> & {
  flowId: string;
  sourceConfigId: string;
  fileId: string;
  fileName: string;
  origin?: 'sheet' | 'file';
  files?: Array<{ id: string; name: string }>;
  sheetName?: string;
  proposalId?: string;
  step?: string;
  sheets?: Array<{ name: string; index: number }>;
  preview?: Array<{ index: number; values: unknown[] }>;
  headerRowIndex?: number;
  mappings?: Mapping[];
  categories?: Category[];
  paymentMethods?: string[];
  paymentColumnMapped?: boolean;
  stage?: 'categories' | 'payment_methods';
  accessVerifiedAt?: string;
  accountChangeRequestId?: string;
};

export interface SettingsDestinationFlowDeps {
  configRepository: ISpreadsheetConfigRepository;
  cloudStorage: CloudStoragePort;
  mappingRepository: IColumnMappingRepository;
  spreadsheetPortFactory: SpreadsheetPortFactory;
  accessPortFactory: ValidateSpreadsheetAccessPortFactory;
  headerDetector: HeaderDetectionPort;
  columnInference: ColumnInferencePort;
  categoryReaderFactory: ICategoryReaderPortFactory;
  categoryHierarchyReaderFactory: ICategoryHierarchyReaderPortFactory;
  tokenService: OAuthAccessTokenProvider;
  activation: SettingsConfigurationActivation;
  transitionState: TransitionConversationState;
  messaging: MessagingOutputPort;
  detectPaymentMethods?: DetectPaymentMethods;
  candidateTokens?: CandidateOAuthTokenService;
  logger?: Pick<Logger, 'warn'>;
  authorizeFileInteraction?: (input: {
    userId: string;
    externalId: string;
    channel: 'telegram' | 'whatsapp';
  }) => Promise<boolean>;
  snapshotValidator?: Pick<ValidateConversationSnapshot, 'execute'>;
}

const timeoutMs = 30 * 60 * 1000;
const normalize = (value: string) =>
  value
    .trim()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

function cellToString(value: unknown): string {
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return '';
}

export function parseGoogleSpreadsheetLink(value: string): string | null {
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:') return null;
    if (url.hostname === 'docs.google.com') {
      const match = url.pathname.match(/^\/spreadsheets\/d\/([A-Za-z0-9_-]+)(?:\/|$)/);
      return match?.[1] ?? null;
    }
    if (url.hostname === 'drive.google.com') {
      const match = url.pathname.match(/^\/file\/d\/([A-Za-z0-9_-]+)(?:\/|$)/);
      const id = match?.[1] ?? (url.pathname === '/open' ? url.searchParams.get('id') : null);
      return id && /^[A-Za-z0-9_-]+$/.test(id) ? id : null;
    }
  } catch {
    return null;
  }
  return null;
}

export class SettingsDestinationFlow {
  constructor(private readonly deps: SettingsDestinationFlowDeps) {}

  async beginReplacement(state: ConversationState, externalId: string): Promise<void> {
    const payload = this.payload(state);
    if (state.currentState !== 'SETTINGS_FILE' || !payload?.accountChangeRequestId) {
      throw new Error('Account replacement flow is missing');
    }
    const token = await this.token(state.userId, true, payload.accountChangeRequestId);
    const files = await this.deps.cloudStorage.listRecentSpreadsheets(token, 'google');
    const next: Payload = {
      ...payload,
      origin: 'file',
      files: files.slice(0, 20).map(({ id, name }) => ({ id, name })),
    };
    await this.move(state, 'SETTINGS_FILE', next);
    await this.send(state, externalId, settingsCopies.filePrompt(next.files ?? []));
  }

  async startFile(
    state: ConversationState,
    externalId: string,
    channel?: 'telegram' | 'whatsapp',
  ): Promise<void> {
    const migrated =
      channel !== 'whatsapp' ||
      state.statePayload?.settingsInteractionVersion !== undefined ||
      state.statePayload?.settingsPresentation !== undefined;
    if (migrated) {
      await this.deps.transitionState.assertExecutionIsCurrent(state.userId);
      if (
        channel !== 'telegram' ||
        !this.deps.authorizeFileInteraction ||
        !(await this.deps.authorizeFileInteraction({ userId: state.userId, externalId, channel }))
      )
        throw new StaleConversationStateError({ status: 'stale' });
      const checked = await this.deps.snapshotValidator?.execute({
        userId: state.userId,
        expected: this.deps.transitionState.precondition(state, 'unexpired'),
      });
      if (checked?.status !== 'current') throw new StaleConversationStateError({ status: 'stale' });
    }
    const config = await this.deps.configRepository.findByUserId(state.userId);
    if (!config || config.provider !== 'google' || !config.fileId || !config.sheetName) {
      await this.send(state, externalId, settingsCopies.destinationRequired());
      return;
    }
    await this.guard(state, channel, externalId);
    const token = await this.token(state.userId, true);
    await this.guard(state, channel, externalId);
    const files = await this.deps.cloudStorage.listRecentSpreadsheets(token, 'google');
    await this.guard(state, channel, externalId);
    const payload: Payload = {
      flowId: randomUUID(),
      sourceConfigId: config.id,
      origin: 'file',
      fileDiscovery: { kind: 'recent' },
      ...(channel !== 'whatsapp' ||
      state.statePayload?.settingsInteractionVersion !== undefined ||
      state.statePayload?.settingsPresentation !== undefined
        ? {
            settingsInteractionVersion: 2,
            settingsFileChange: {
              version: 2,
              kind: 'file-change',
              sourceConfigId: config.id,
              sourceConfigHash: settingsSourceHash(config),
            },
          }
        : {}),
      fileId: config.fileId,
      fileName: config.fileName,
      files: files.slice(0, 20).map(({ id, name }) => ({ id, name })),
    };
    await this.move(state, 'SETTINGS_FILE', payload, channel);
    if (payload.settingsInteractionVersion !== 2)
      await this.send(state, externalId, settingsCopies.filePrompt(payload.files ?? []), channel);
  }

  async startSheet(
    state: ConversationState,
    externalId: string,
    channel?: 'telegram' | 'whatsapp',
  ): Promise<void> {
    const config = await this.deps.configRepository.findByUserId(state.userId);
    if (!config || config.provider !== 'google' || !config.fileId || !config.sheetName) {
      await this.send(state, externalId, settingsCopies.destinationRequired(), channel);
      return;
    }
    await this.guard(state, channel, externalId);
    const token = await this.token(state.userId);
    await this.guard(state, channel, externalId);
    const sheets = await this.deps.spreadsheetPortFactory.create(token).listSheets(config.fileId);
    await this.guard(state, channel, externalId);
    if (!sheets.length) {
      await this.send(state, externalId, settingsCopies.emptyCurrent(), channel);
      return;
    }
    const payload: Payload = {
      flowId: randomUUID(),
      sourceConfigId: config.id,
      fileId: config.fileId,
      fileName: config.fileName,
      origin: 'sheet',
      ...(channel !== 'whatsapp' ||
      state.statePayload?.settingsInteractionVersion !== undefined ||
      state.statePayload?.settingsPresentation !== undefined
        ? { settingsInteractionVersion: 1 }
        : {}),
      sheets: sheets.map(({ name, index }) => ({ name, index })),
    };
    await this.move(state, 'SETTINGS_SHEET', payload, channel);
    if (payload.settingsInteractionVersion !== 1)
      await this.send(state, externalId, settingsCopies.sheetPrompt(sheets), channel);
  }

  async reply(
    state: ConversationState,
    rawMessage: string,
    externalId: string,
    channel?: 'telegram' | 'whatsapp',
  ): Promise<void> {
    if (
      isMigratedSettingsCandidate(state, channel) ||
      state.statePayload?.settingsInteractionVersion !== undefined ||
      state.statePayload?.settingsPresentation !== undefined ||
      state.statePayload?.settingsFileChange !== undefined
    ) {
      await this.send(state, externalId, settingsControlCopies.controls, channel);
      return;
    }
    const payload = this.payload(state);
    if (!payload) return;
    if (normalize(rawMessage) === 'cancelar') {
      await this.move(state, 'IDLE', null, channel);
      if (payload.accountChangeRequestId) {
        await this.deps.candidateTokens?.discard(payload.accountChangeRequestId);
      }
      await this.send(
        state,
        externalId,
        'Saliste de configuración. Tu hoja anterior sigue activa.',
        channel,
      );
      return;
    }
    switch (state.currentState) {
      case 'SETTINGS_FILE':
        await this.selectFile(state, payload, rawMessage, externalId, channel);
        break;
      case 'SETTINGS_SHEET':
        await this.selectSheet(state, payload, rawMessage, externalId, channel);
        break;
      case 'SETTINGS_MAPPING':
        await this.reviewMapping(state, payload, rawMessage, externalId, undefined, channel);
        break;
      case 'SETTINGS_CATEGORIES':
        await this.reviewCategories(state, payload, rawMessage, externalId, channel);
        break;
    }
  }

  private async send(
    state: ConversationState,
    externalId: string,
    text: string,
    channel?: 'telegram' | 'whatsapp',
  ) {
    await this.guard(state, channel, externalId);
    const legacyExit = 'Escribí cancelar si quieres salir.';
    if (
      (isMigratedSettingsCandidate(state, channel) ||
        state.statePayload?.settingsInteractionVersion !== undefined) &&
      text.endsWith(legacyExit)
    )
      text =
        text.slice(0, -legacyExit.length) + 'Usá el botón Cancelar o enviá /cancelar para salir.';
    return this.deps.messaging.sendMessage(externalId, text);
  }

  private async guard(
    state: ConversationState,
    channel?: 'telegram' | 'whatsapp',
    externalId?: string,
  ): Promise<void> {
    if (
      isMigratedSettingsCandidate(state, channel) ||
      state.statePayload?.settingsInteractionVersion !== undefined
    ) {
      await this.deps.transitionState.assertExecutionIsCurrent(state.userId);
      const current = this.deps.transitionState.currentState(state.userId) ?? state;
      if (this.deps.snapshotValidator) {
        const checked = await this.deps.snapshotValidator.execute({
          userId: state.userId,
          expected: this.deps.transitionState.precondition(current, 'unexpired'),
        });
        if (checked.status !== 'current')
          throw new StaleConversationStateError({ status: 'stale' });
      }
      if (
        isFileSettingsCandidate(current) &&
        externalId &&
        (channel !== 'telegram' ||
          !this.deps.authorizeFileInteraction ||
          !(await this.deps.authorizeFileInteraction({
            userId: state.userId,
            externalId,
            channel,
          })))
      )
        throw new StaleConversationStateError({ status: 'stale' });
      const evidence = fileChangeEvidence(current.statePayload);
      const presentation = parseSettingsPresentation(current.statePayload);
      const hash = evidence?.sourceConfigHash ?? presentation?.sourceConfigHash;
      if (hash) {
        const source = await this.deps.configRepository.findByUserId(state.userId);
        if (settingsSourceHash(source) !== hash)
          throw new StaleConversationStateError({ status: 'stale' });
      }
      await this.deps.transitionState.assertExecutionIsCurrent(state.userId);
    }
  }

  private paymentPrompt(names: string[], mapped: boolean): string {
    return paymentSetupCopies.settingsReview(names, mapped);
  }

  private async typedState(input: {
    userId: string;
    expected: ConversationStatePrecondition;
    reference?: string;
    receivedAt?: string;
    externalId?: string;
    channel?: 'telegram' | 'whatsapp';
  }) {
    await this.deps.transitionState.assertExecutionIsCurrent(input.userId);
    const checked = await this.deps.snapshotValidator?.execute(input);
    if (checked?.status !== 'current' || !isSettingsCandidate(checked.state)) return null;
    if (
      isFileSettingsCandidate(checked.state) &&
      (input.channel !== 'telegram' ||
        !input.externalId ||
        !this.deps.authorizeFileInteraction ||
        !(await this.deps.authorizeFileInteraction({
          userId: input.userId,
          externalId: input.externalId,
          channel: input.channel,
        })))
    )
      return null;
    const presentation = currentSettingsPresentation(checked.state);
    const payload = this.payload(checked.state);
    if (
      !payload ||
      !presentation ||
      (input.reference !== undefined && presentation.reference !== input.reference)
    )
      return null;
    if (
      input.receivedAt !== undefined &&
      (!Number.isFinite(Date.parse(input.receivedAt)) ||
        Date.parse(input.receivedAt) < Date.parse(presentation.presentedAt!) ||
        Date.parse(input.receivedAt) >= Date.parse(presentation.expiresAt))
    )
      return null;
    const source = await this.source(input.userId, payload);
    await this.deps.transitionState.assertExecutionIsCurrent(input.userId);
    if (
      !source ||
      source.provider !== 'google' ||
      (payload.origin === 'sheet' && source.fileId !== payload.fileId) ||
      presentation.sourceConfigId !== source.id ||
      presentation.sourceConfigHash !== settingsSourceHash(source)
    )
      return null;
    const final = await this.deps.snapshotValidator?.execute(input);
    return final?.status === 'current' ? { state: final.state, payload, presentation } : null;
  }

  async selectDisplayedFile(input: {
    userId: string;
    externalId: string;
    channel: 'telegram' | 'whatsapp';
    expected: ConversationStatePrecondition;
    presentationReference: string;
    position: number;
    receivedAt: string;
  }): Promise<{
    status: 'advanced' | 'stale_context' | 'unavailable' | 'not_found' | 'unsupported_type';
  }> {
    const checked = await this.typedState({ ...input, reference: input.presentationReference });
    if (
      !checked ||
      checked.presentation.screen !== 'file' ||
      !checked.presentation.actions.includes('o') ||
      !checked.presentation.options.some((o) => o.position === input.position)
    )
      return { status: 'stale_context' };
    const file = checked.payload.files?.[input.position - 1];
    if (
      !file ||
      checked.presentation.options[input.position - 1]?.label !== settingsFileLabel(file.name)
    )
      return { status: 'stale_context' };
    return this.acceptFile(checked.state, checked.payload, file, input);
  }

  async findFile(input: {
    userId: string;
    externalId: string;
    channel: 'telegram' | 'whatsapp';
    expected: ConversationStatePrecondition;
    presentationReference: string;
    kind: 'search' | 'link';
    userReference: string;
    rawMessage: string;
    receivedAt: string;
  }): Promise<{
    status:
      | 'advanced'
      | 'clarification_required'
      | 'not_found'
      | 'unsupported_type'
      | 'stale_context'
      | 'unavailable';
  }> {
    const checked = await this.typedState({ ...input, reference: input.presentationReference });
    if (!checked || !['file', 'file-search'].includes(checked.presentation.screen))
      return { status: 'stale_context' };
    let grounded;
    try {
      grounded = groundSettingsFileReference({
        ...input,
        searching: checked.presentation.screen === 'file-search',
      });
    } catch {
      return { status: 'clarification_required' };
    }
    if (!grounded) return { status: 'clarification_required' };
    if (grounded.kind === 'search-input') {
      await this.move(
        checked.state,
        'SETTINGS_FILE',
        { ...checked.payload, step: 'searching' },
        input.channel,
      );
      return { status: 'advanced' };
    }
    if (grounded.kind === 'link') {
      const file = checked.payload.files?.find((file) => file.id === grounded.fileId) ?? {
        id: grounded.fileId,
        name: 'Planilla del enlace',
      };
      return this.acceptFile(checked.state, checked.payload, file, input);
    }
    try {
      const token = await this.token(input.userId, true);
      if (!(await this.typedState({ ...input, reference: input.presentationReference })))
        return { status: 'stale_context' };
      const files = await this.deps.cloudStorage.searchSpreadsheets(
        token,
        'google',
        grounded.query,
      );
      if (!(await this.typedState({ ...input, reference: input.presentationReference })))
        return { status: 'stale_context' };
      const next = this.fileListPayload(checked.payload);
      next.fileDiscovery = { kind: 'search', query: grounded.query };
      next.files = files.slice(0, 20).map(({ id, name }) => ({ id, name }));
      await this.move(checked.state, 'SETTINGS_FILE', next, input.channel);
      return { status: 'advanced' };
    } catch (error) {
      if (error instanceof StaleConversationStateError) return { status: 'stale_context' };
      await this.guard(checked.state, input.channel);
      return { status: 'unavailable' };
    }
  }

  private async acceptFile(
    state: ConversationState,
    payload: Payload,
    file: { id: string; name: string },
    input: {
      userId: string;
      externalId: string;
      channel: 'telegram' | 'whatsapp';
      expected: ConversationStatePrecondition;
      presentationReference: string;
      receivedAt: string;
    },
  ): Promise<{
    status: 'advanced' | 'not_found' | 'unsupported_type' | 'stale_context' | 'unavailable';
  }> {
    const stillCurrent = () =>
      this.typedState({ ...input, reference: input.presentationReference });
    try {
      const token = await this.token(input.userId, true);
      if (!(await stillCurrent())) return { status: 'stale_context' };
      const access = await this.deps.cloudStorage.validateFileAccess(file.id, token, 'google');
      if (!(await stillCurrent())) return { status: 'stale_context' };
      if (access.kind !== 'accessible')
        return { status: access.kind === 'unsupported-type' ? 'unsupported_type' : 'not_found' };
      const sheets = await this.deps.spreadsheetPortFactory.create(token).listSheets(file.id);
      if (!(await stillCurrent())) return { status: 'stale_context' };
      if (!sheets.length) return { status: 'not_found' };
      await this.move(
        state,
        'SETTINGS_SHEET',
        {
          ...this.fileListPayload(payload),
          fileId: file.id,
          fileName: file.name,
          sheets: sheets.slice(0, 20).map(({ name, index }) => ({ name, index })),
        },
        input.channel,
      );
      return { status: 'advanced' };
    } catch (error) {
      if (error instanceof StaleConversationStateError) return { status: 'stale_context' };
      if (!(await stillCurrent())) return { status: 'stale_context' };
      return { status: 'unavailable' };
    }
  }

  private without(payload: Payload, keys: string[]): Payload {
    const next = { ...payload };
    for (const key of keys) delete next[key];
    return next;
  }

  private fileListPayload(payload: Payload): Payload {
    // Preserve discovery and scope, and drop every downstream proposal and presentation.
    return {
      flowId: payload.flowId,
      sourceConfigId: payload.sourceConfigId,
      origin: 'file',
      fileId: payload.fileId,
      fileName: payload.fileName,
      files: payload.files ?? [],
      fileDiscovery: payload.fileDiscovery,
      settingsInteractionVersion: payload.settingsInteractionVersion,
      settingsFileChange: payload.settingsFileChange,
    };
  }

  async selectDisplayedSheet(input: {
    userId: string;
    externalId: string;
    expected: ConversationStatePrecondition;
    presentationReference: string;
    position: number;
    channel?: 'telegram' | 'whatsapp';
    receivedAt?: string;
  }): Promise<{ status: 'advanced' | 'stale_context' | 'unavailable' }> {
    const checked = await this.typedState({ ...input, reference: input.presentationReference });
    if (
      !checked ||
      !checked.presentation.actions.includes('o') ||
      !checked.presentation.options.some((o) => o.position === input.position)
    )
      return { status: 'stale_context' };
    if (checked.presentation.screen === 'sheet')
      await this.selectSheet(
        checked.state,
        checked.payload,
        input.position,
        input.externalId,
        input.channel,
      );
    else if (checked.presentation.screen === 'columns')
      await this.reviewMapping(
        checked.state,
        checked.payload,
        '',
        input.externalId,
        input.position === 1 ? 'reuse' : 'remap',
        input.channel,
      );
    else return { status: 'stale_context' };
    return {
      status:
        this.deps.transitionState.currentState(input.userId)?.revision !== checked.state.revision
          ? 'advanced'
          : 'unavailable',
    };
  }

  async editDraft(input: {
    userId: string;
    externalId: string;
    expected: ConversationStatePrecondition;
    kind: 'mapping' | 'categories' | 'payment_methods';
    proposal?: SettingsMappingDecision;
    rawMessage: string;
    channel?: 'telegram' | 'whatsapp';
    receivedAt?: string;
  }): Promise<
    | { status: 'advanced' | 'stale_context' | 'unavailable' }
    | SettingsMappingRejection
    | SettingsDraftEditRejection
  > {
    const checked = await this.typedState(input);
    if (!checked) return { status: 'stale_context' };
    const screen = settingsScreen(checked.state);
    if (screen === 'mapping' && input.kind === 'mapping') {
      const context = projectSettingsMapping(checked.state);
      if (
        !context ||
        !checked.presentation.actions.includes('c') ||
        !input.proposal ||
        !checked.payload.mappings
      )
        return {
          status: 'edit_rejected',
          reason: 'unsupported_request',
          text: 'Indicá el campo y una columna de la lista, por ejemplo medio de pago columna 1. La propuesta sigue pendiente.',
        };
      const resolved = new ResolveSettingsMappingEdit().execute({
        rawMessage: input.rawMessage,
        proposal: input.proposal,
        columns: context.columns,
        mappings: checked.payload.mappings,
      });
      if (resolved.status === 'edit_rejected') return resolved;
      await this.move(
        checked.state,
        'SETTINGS_MAPPING',
        {
          ...this.without(checked.payload, [
            'categories',
            'stage',
            'paymentMethods',
            'paymentColumnMapped',
          ]),
          mappings: resolved.mappings,
          proposalId: randomUUID(),
        },
        input.channel,
      );
    } else if (
      (screen === 'categories' && input.kind === 'categories') ||
      (screen === 'payment' && input.kind === 'payment_methods')
    ) {
      const rejection = await this.reviewCategories(
        checked.state,
        checked.payload,
        input.rawMessage,
        input.externalId,
        input.channel,
      );
      if (rejection) return rejection;
    } else return { status: 'stale_context' };
    return {
      status:
        this.deps.transitionState.currentState(input.userId)?.revision !== checked.state.revision
          ? 'advanced'
          : 'unavailable',
    };
  }

  async handleAction(input: {
    userId: string;
    externalId: string;
    expected: ConversationStatePrecondition;
    reference: string;
    action: 'c' | 'a' | 'b' | 'x';
    receivedAt: string;
    sourceMessageId: string;
    channel?: 'telegram' | 'whatsapp';
  }): Promise<
    | {
        status: 'advanced' | 'activated' | 'cancelled' | 'stale_context' | 'unavailable';
      }
    | SettingsPaymentReadFailure
  > {
    const checked = await this.typedState(input);
    if (!checked || !checked.presentation.actions.includes(input.action))
      return { status: 'stale_context' };
    const { state, payload } = checked;
    const screen = settingsScreen(state);
    if (input.action === 'x') {
      await this.move(state, 'IDLE', null, input.channel);
      return { status: 'cancelled' };
    }
    if (input.action === 'c' && screen === 'mapping')
      await this.discoverCategories(state, payload, input.externalId, input.channel);
    else if (
      (input.action === 'c' && screen === 'categories') ||
      (input.action === 'a' && screen === 'payment')
    ) {
      const result = await this.confirmCandidateStage(
        state,
        payload,
        input.externalId,
        {
          reference: input.reference,
          receivedAt: input.receivedAt,
          sourceMessageId: input.sourceMessageId,
        },
        input.channel,
      );
      if (result === 'activated') return { status: 'activated' };
      if (result?.status === 'payment_read_failed') return result;
    } else if (input.action === 'b') {
      if (screen === 'file-search')
        await this.move(state, 'SETTINGS_FILE', this.fileListPayload(payload), input.channel);
      else if (screen === 'file')
        await this.move(
          state,
          'SETTINGS_MENU',
          {
            flowId: payload.flowId,
            settingsInteractionVersion: 1,
            sourceConfigId: payload.sourceConfigId,
            fileId: payload.fileId,
            fileName: payload.fileName,
          },
          input.channel,
        );
      else if (screen === 'sheet' && payload.origin === 'file')
        await this.move(state, 'SETTINGS_FILE', this.fileListPayload(payload), input.channel);
      else if (screen === 'payment')
        await this.move(
          state,
          'SETTINGS_CATEGORIES',
          {
            ...this.without(payload, ['paymentMethods', 'paymentColumnMapped']),
            stage: 'categories',
            proposalId: randomUUID(),
          },
          input.channel,
        );
      else if (screen === 'categories')
        await this.move(
          state,
          'SETTINGS_MAPPING',
          {
            ...this.without(payload, [
              'categories',
              'stage',
              'paymentMethods',
              'paymentColumnMapped',
            ]),
            step: 'review',
            proposalId: randomUUID(),
          },
          input.channel,
        );
      else if (screen === 'columns' || screen === 'mapping') {
        const back = this.without(payload, [
          'sheetName',
          'preview',
          'step',
          'mappings',
          'headerRowIndex',
          'categories',
          'stage',
          'paymentMethods',
          'paymentColumnMapped',
          'accessVerifiedAt',
          'proposalId',
        ]);
        await this.move(state, 'SETTINGS_SHEET', back, input.channel);
      } else return { status: 'stale_context' };
    } else return { status: 'stale_context' };
    const next = this.deps.transitionState.currentState(input.userId);
    return {
      status:
        next?.currentState === 'IDLE'
          ? 'activated'
          : next?.revision !== state.revision
            ? 'advanced'
            : 'unavailable',
    };
  }

  private async selectFile(
    state: ConversationState,
    payload: Payload,
    reply: string,
    externalId: string,
    channel?: 'telegram' | 'whatsapp',
  ): Promise<void> {
    const trimmed = reply.trim();
    const directId = parseGoogleSpreadsheetLink(trimmed);
    if (!directId && (payload.step === 'searching' || /^buscar\s+\S/i.test(trimmed))) {
      const query = trimmed.replace(/^buscar\s+/i, '');
      if (query.length < 2) {
        await this.send(state, externalId, settingsCopies.searchTooShort(), channel);
        return;
      }
      const token = await this.token(state.userId, true, payload.accountChangeRequestId);
      const files = await this.deps.cloudStorage.searchSpreadsheets(token, 'google', query);
      const next: Payload = {
        ...payload,
        files: files.slice(0, 20).map(({ id, name }) => ({ id, name })),
      };
      delete next.step;
      await this.move(state, 'SETTINGS_FILE', next, channel);
      await this.send(state, externalId, settingsCopies.filePrompt(next.files ?? []), channel);
      return;
    }
    if (normalize(trimmed) === 'buscar') {
      await this.move(state, 'SETTINGS_FILE', { ...payload, step: 'searching' }, channel);
      await this.send(state, externalId, settingsCopies.searchName(), channel);
      return;
    }
    const index = Number(trimmed);
    const displayed = Number.isInteger(index) ? payload.files?.[index - 1] : undefined;
    const selected =
      displayed ??
      (directId
        ? (payload.files?.find((file) => file.id === directId) ?? {
            id: directId,
            name: 'Planilla del enlace',
          })
        : null);
    if (!selected) {
      await this.send(state, externalId, settingsCopies.filePrompt(payload.files ?? []), channel);
      return;
    }
    const token = await this.token(state.userId, true, payload.accountChangeRequestId);
    const validation = await this.deps.cloudStorage.validateFileAccess(
      selected.id,
      token,
      'google',
    );
    if (validation.kind !== 'accessible') {
      await this.send(
        state,
        externalId,
        validation.kind === 'unsupported-type'
          ? spreadsheetRecoveryCopies.unsupportedFormat()
          : settingsCopies.fileAccessFailed(),
        channel,
      );
      return;
    }
    const sheets = await this.deps.spreadsheetPortFactory.create(token).listSheets(selected.id);
    if (!sheets.length) {
      await this.send(state, externalId, settingsCopies.emptyCandidate(), channel);
      return;
    }
    const next: Payload = {
      flowId: payload.flowId,
      sourceConfigId: payload.sourceConfigId,
      ...(payload.accountChangeRequestId
        ? { accountChangeRequestId: payload.accountChangeRequestId }
        : {}),
      origin: 'file',
      fileId: selected.id,
      fileName: selected.name,
      sheets: sheets.map(({ name, index: sheetIndex }) => ({ name, index: sheetIndex })),
    };
    await this.move(state, 'SETTINGS_SHEET', next, channel);
    await this.send(state, externalId, settingsCopies.sheetPrompt(sheets), channel);
  }

  private async selectSheet(
    state: ConversationState,
    payload: Payload,
    reply: string | number,
    externalId: string,
    channel?: 'telegram' | 'whatsapp',
  ): Promise<void> {
    const sheets = payload.sheets ?? [];
    const index = typeof reply === 'number' ? reply : Number(reply.trim());
    const sheet = Number.isInteger(index) ? sheets[index - 1] : undefined;
    if (!sheet) {
      await this.send(state, externalId, settingsCopies.sheetPrompt(sheets), channel);
      return;
    }
    await this.guard(state, channel, externalId);
    const token = await this.token(state.userId, false, payload.accountChangeRequestId);
    await this.guard(state, channel, externalId);
    const result = await this.deps.accessPortFactory
      .create('google', token)
      .validateSpreadsheetAccess(payload.fileId, sheet.name);
    await this.guard(state, channel, externalId);
    if (result.kind !== 'success' || !result.preview.rows.length) {
      await this.send(state, externalId, settingsCopies.sheetAccessFailed(), channel);
      return;
    }
    const next: Payload = {
      ...payload,
      sheetName: sheet.name,
      proposalId: randomUUID(),
      step: 'same-columns',
      accessVerifiedAt: new Date().toISOString(),
      preview: result.preview.rows.map((row) => ({ index: row.index, values: [...row.values] })),
    };
    if (isFileSettingsCandidate(state) && isMigratedSettingsCandidate(state, channel)) {
      await this.reviewMapping(state, next, '', externalId, 'remap', channel);
      return;
    }
    await this.move(state, 'SETTINGS_MAPPING', next, channel);
    if (!isMigratedSettingsCandidate(state, channel))
      await this.send(
        state,
        externalId,
        '¿Las columnas están en las mismas posiciones que en tu hoja actual? Respondé sí o no.',
        channel,
      );
  }

  private async reviewMapping(
    state: ConversationState,
    payload: Payload,
    reply: string,
    externalId: string,
    columnChoice?: 'reuse' | 'remap',
    channel?: 'telegram' | 'whatsapp',
  ): Promise<void> {
    if (payload.step === 'same-columns') {
      const answer =
        columnChoice === 'reuse' ? 'si' : columnChoice === 'remap' ? 'no' : normalize(reply);
      if (!['si', 'no'].includes(answer)) {
        await this.send(state, externalId, settingsCopies.columnPositions(), channel);
        return;
      }
      const source = await this.source(state.userId, payload);
      if (!source) return;
      const rows = payload.preview ?? [];
      const headerRowIndex = await this.deps.headerDetector.detectHeaderRow(
        rows.map((row) => ({
          index: row.index,
          values: row.values.map(cellToString),
        })),
      );
      await this.guard(state, channel, externalId);
      if (!headerRowIndex) {
        const { sheetName: _sheetName, preview: _preview, step: _step, ...reset } = payload;
        await this.move(state, 'SETTINGS_SHEET', reset, channel);
        await this.send(state, externalId, settingsCopies.headersUnavailable(), channel);
        return;
      }
      const headerRow = rows.find((row) => row.index === headerRowIndex);
      const headers = (headerRow?.values ?? []).map(cellToString);
      let mappings: Mapping[] | null = null;
      if (
        answer === 'si' &&
        payload.origin !== 'file' &&
        source.headerRowIndex === headerRowIndex
      ) {
        const saved = await this.deps.mappingRepository.findBySpreadsheetId(source.id);
        await this.guard(state, channel, externalId);
        if (
          saved.length &&
          saved.every(
            (mapping) =>
              normalize(headers[mapping.columnIndex] ?? '') === normalize(mapping.columnHeader),
          )
        ) {
          mappings = saved.map((mapping) => ({
            field: mapping.GasttoField,
            columnIndex: mapping.columnIndex,
            columnHeader: headers[mapping.columnIndex]!,
          }));
        }
      }
      await this.guard(state, channel, externalId);
      if (!mappings) {
        const samples = rows
          .filter((row) => row.index > headerRowIndex)
          .map((row) => row.values.map(cellToString));
        const inferred = await this.deps.columnInference.infer(headers, samples);
        mappings = inferred.mappings.map((mapping) => ({
          field: mapping.gasttoField,
          columnIndex: mapping.columnIndex,
          columnHeader: headers[mapping.columnIndex] ?? mapping.columnHeader,
        }));
      }
      await this.guard(state, channel, externalId);
      if (!mappings.length) {
        const { step: _step, ...reset } = payload;
        await this.move(state, 'SETTINGS_SHEET', reset, channel);
        await this.send(state, externalId, settingsCopies.mappingUnavailable(), channel);
        return;
      }
      const next = { ...payload, step: 'review', headerRowIndex, mappings };
      await this.move(state, 'SETTINGS_MAPPING', next, channel);
      if (!isMigratedSettingsCandidate(state, channel))
        await this.send(state, externalId, this.mappingPrompt(mappings), channel);
      return;
    }
    if (payload.step !== 'review' || !payload.mappings || !payload.headerRowIndex) return;
    if (!isMigratedSettingsCandidate(state, channel) && normalize(reply) === 'confirmar') {
      await this.discoverCategories(state, payload, externalId, channel);
      return;
    }
    const correction = reply.trim().match(/^([a-z_]+)\s*=\s*(\d+)$/i);
    const field = correction?.[1] as GasttoField | undefined;
    const oneBased = Number(correction?.[2]);
    const headers =
      payload.preview?.find((row) => row.index === payload.headerRowIndex)?.values ?? [];
    if (
      !field ||
      !SUPPORTED_GASTTO_FIELDS.includes(field) ||
      !Number.isInteger(oneBased) ||
      oneBased < 1 ||
      oneBased > headers.length ||
      !cellToString(headers[oneBased - 1]).trim()
    ) {
      await this.send(
        state,
        externalId,
        isMigratedSettingsCandidate(state, channel)
          ? 'Corregí una columna con campo=número, por ejemplo monto=2. La propuesta sigue pendiente.'
          : this.mappingPrompt(payload.mappings),
        channel,
      );
      return;
    }
    const mappings = payload.mappings.filter(
      (mapping) => mapping.field !== field && mapping.columnIndex !== oneBased - 1,
    );
    mappings.push({
      field,
      columnIndex: oneBased - 1,
      columnHeader: String(headers[oneBased - 1]),
    });
    await this.move(
      state,
      'SETTINGS_MAPPING',
      { ...payload, mappings, proposalId: randomUUID() },
      channel,
    );
    if (!isMigratedSettingsCandidate(state, channel))
      await this.send(state, externalId, this.mappingPrompt(mappings), channel);
  }

  private async discoverCategories(
    state: ConversationState,
    payload: Payload,
    externalId: string,
    channel?: 'telegram' | 'whatsapp',
  ): Promise<void> {
    const mapping = payload.mappings?.find((entry) => entry.field === 'categoria');
    if (!mapping || !payload.sheetName || !payload.headerRowIndex) {
      await this.send(
        state,
        externalId,
        'El mapeo debe incluir una columna de categoría.',
        channel,
      );
      return;
    }
    await this.guard(state, channel, externalId);
    const token = await this.token(state.userId, false, payload.accountChangeRequestId);
    await this.guard(state, channel, externalId);
    const subcategory = payload.mappings?.find((entry) => entry.field === 'subcategoria');
    let categories: Category[];
    if (subcategory) {
      const hierarchy = await this.deps.categoryHierarchyReaderFactory
        .create(token)
        .readHierarchy(
          payload.fileId,
          mapping.columnIndex,
          subcategory.columnIndex,
          payload.sheetName,
          payload.headerRowIndex + 1,
        );
      categories = hierarchy.categories.map((name) => ({
        name,
        subcategories: hierarchy.pairs
          .filter((pair) => normalize(pair.category) === normalize(name))
          .map((pair) => pair.subcategory),
      }));
    } else {
      const names = await this.deps.categoryReaderFactory
        .create(token)
        .readCategories(
          payload.fileId,
          mapping.columnIndex,
          payload.sheetName,
          payload.headerRowIndex + 1,
        );
      categories = names.map((name) => ({ name, subcategories: [] }));
    }
    await this.guard(state, channel, externalId);
    if (!categories.length) categories = [{ name: 'Otros', subcategories: [] }];
    await this.move(state, 'SETTINGS_CATEGORIES', { ...payload, categories }, channel);
    if (!isMigratedSettingsCandidate(state, channel))
      await this.send(state, externalId, this.categoryPrompt(categories), channel);
  }

  private async reviewCategories(
    state: ConversationState,
    payload: Payload,
    reply: string,
    externalId: string,
    channel?: 'telegram' | 'whatsapp',
  ): Promise<SettingsDraftEditRejection | undefined> {
    if (
      !payload.categories ||
      !payload.sheetName ||
      !payload.proposalId ||
      !payload.mappings ||
      !payload.headerRowIndex ||
      !payload.accessVerifiedAt
    )
      return;
    if (!isMigratedSettingsCandidate(state, channel) && normalize(reply) === 'confirmar') {
      await this.confirmCandidateStage(state, payload, externalId, undefined, channel);
      return;
    }
    if (payload.stage === 'payment_methods') {
      const methods = new PaymentMethodCatalog('destination-proposal');
      for (const name of payload.paymentMethods ?? []) methods.add(name);
      const command = reply.trim();
      const add = command.match(
        /^(?:agregar|agrega|añadir|añade)\s+(?:medio\s+de\s+pago\s+)?(.+)$/iu,
      );
      const remove = command.match(/^(?:quitar|quita|eliminar|elimina)\s+(.+)$/iu);
      const rename = command.match(/^(?:renombrar|renombra)\s+(.+?)\s+(?:a|por)\s+(.+)$/iu);
      const find = (name: string) =>
        methods
          .getActive()
          .find((item) => item.normalizedName === normalizePaymentMethodName(name));
      try {
        if (add) methods.add(add[1]!);
        else if (remove) {
          const item = find(remove[1]!);
          if (!item) throw new DomainValidationError('Medio de pago no encontrado');
          methods.deactivate(item.id);
        } else if (rename) {
          const item = find(rename[1]!);
          if (!item) throw new DomainValidationError('Medio de pago no encontrado');
          methods.rename(item.id, rename[2]!);
        } else {
          if (isMigratedSettingsCandidate(state, channel))
            return {
              status: 'edit_rejected',
              reason: 'unsupported_request',
              text: 'Para editar los medios de pago, escribí agregar Efectivo, renombrar Visa a Tarjeta o quitar Efectivo. La propuesta sigue pendiente.',
            };
          await this.send(
            state,
            externalId,
            this.paymentPrompt(payload.paymentMethods ?? [], payload.paymentColumnMapped === true),
            channel,
          );
          return;
        }
        const paymentMethods = methods.getActive().map((item) => item.name);
        await this.move(
          state,
          'SETTINGS_CATEGORIES',
          {
            ...payload,
            paymentMethods,
            proposalId: randomUUID(),
          },
          channel,
        );
        if (!isMigratedSettingsCandidate(state, channel))
          await this.send(
            state,
            externalId,
            this.paymentPrompt(paymentMethods, payload.paymentColumnMapped === true),
            channel,
          );
      } catch (error) {
        if (!(error instanceof DomainValidationError)) throw error;
        if (isMigratedSettingsCandidate(state, channel))
          return {
            status: 'edit_rejected',
            reason: 'unsupported_request',
            text: `${error.message}. La propuesta sigue pendiente. Revisá los nombres y usá agregar Nombre, renombrar Nombre a Otro o quitar Nombre.`,
          };
        await this.send(
          state,
          externalId,
          `${error.message}\n${this.paymentPrompt(payload.paymentMethods ?? [], payload.paymentColumnMapped === true)}`,
          channel,
        );
      }
      return;
    }
    const parsed = this.parseCategories(
      reply,
      isMigratedSettingsCandidate(state, channel) ? payload.categories : undefined,
    );
    if (!parsed) {
      await this.send(
        state,
        externalId,
        isMigratedSettingsCandidate(state, channel)
          ? 'Para agregar sin borrar las existentes: categorías: Nombre; Otra > Subcategoría. También podés escribir categorias sin tilde. La propuesta sigue pendiente.'
          : this.categoryPrompt(payload.categories),
        channel,
      );
      return;
    }
    await this.move(
      state,
      'SETTINGS_CATEGORIES',
      {
        ...payload,
        categories: parsed,
        proposalId: randomUUID(),
      },
      channel,
    );
    if (!isMigratedSettingsCandidate(state, channel))
      await this.send(state, externalId, this.categoryPrompt(parsed), channel);
  }

  private async confirmCandidateStage(
    state: ConversationState,
    payload: Payload,
    externalId: string,
    authorization?: { reference: string; receivedAt: string; sourceMessageId: string },
    channel?: 'telegram' | 'whatsapp',
  ): Promise<'activated' | SettingsPaymentReadFailure | undefined> {
    if (
      !payload.categories ||
      !payload.sheetName ||
      !payload.proposalId ||
      !payload.mappings ||
      !payload.headerRowIndex ||
      !payload.accessVerifiedAt
    )
      return;
    if (payload.stage !== 'payment_methods') {
      const migrated = isMigratedSettingsCandidate(state, channel);
      if (!this.deps.detectPaymentMethods) {
        if (migrated) return paymentReadFailure();
        await this.send(state, externalId, settingsCopies.paymentDetectionUnavailable(), channel);
        return;
      }
      let proposal: PaymentMethodProposal;
      try {
        await this.guard(state, channel, externalId);
        const guardedToken =
          migrated && payload.mappings.some((item) => item.field === 'medio_pago')
            ? await this.token(state.userId)
            : undefined;
        await this.guard(state, channel, externalId);
        proposal = await this.deps.detectPaymentMethods.execute({
          userId: state.userId,
          ...(guardedToken ? { accessToken: guardedToken } : {}),
          provider: 'google',
          fileId: payload.fileId,
          sheetName: payload.sheetName,
          mappings: payload.mappings,
          headerRowIndex: payload.headerRowIndex,
          ...(payload.accountChangeRequestId
            ? {
                accessToken: await this.token(state.userId, false, payload.accountChangeRequestId),
              }
            : {}),
        });
        await this.guard(state, channel, externalId);
      } catch {
        await this.guard(state, channel, externalId);
        if (migrated) return paymentReadFailure();
        await this.send(state, externalId, paymentSetupCopies.readFailure(), channel);
        return;
      }
      await this.move(
        state,
        'SETTINGS_CATEGORIES',
        {
          ...payload,
          stage: 'payment_methods',
          paymentMethods: proposal.names,
          paymentColumnMapped: proposal.columnMapped,
        },
        channel,
      );
      if (!migrated)
        await this.send(
          state,
          externalId,
          this.paymentPrompt(proposal.names, proposal.columnMapped),
          channel,
        );
      return;
    }
    if (payload.accountChangeRequestId) {
      await this.token(state.userId, false, payload.accountChangeRequestId);
    }
    const outcome = await this.deps.activation.execute({
      userId: state.userId,
      expected: this.deps.transitionState.precondition(state, 'unexpired'),
      ...(authorization ? { authorization } : {}),
      ...(channel ? { channel } : {}),
      candidate: {
        flowId: payload.flowId,
        proposalId: payload.proposalId,
        sourceConfigId: payload.sourceConfigId,
        provider: 'google',
        fileId: payload.fileId,
        fileName: payload.fileName,
        sheetName: payload.sheetName,
        headerRowIndex: payload.headerRowIndex,
        accessVerifiedAt: new Date(payload.accessVerifiedAt),
        mappings: payload.mappings,
        categories: payload.categories,
        paymentMethods: payload.paymentMethods ?? [],
        ...(payload.accountChangeRequestId
          ? { accountChangeRequestId: payload.accountChangeRequestId }
          : {}),
      },
    });
    if (outcome.status === 'activated') {
      const migrated = isMigratedSettingsCandidate(state, channel);
      if (migrated) this.deps.transitionState.adoptCommittedState(outcome.state);
      try {
        const delivery = await this.send(
          state,
          externalId,
          payload.accountChangeRequestId
            ? 'Tu nueva cuenta y planilla ya están activas. Tus gastos anteriores conservan su planilla original.'
            : payload.origin === 'file'
              ? 'La nueva planilla quedó activa. Tus gastos anteriores conservan su planilla original.'
              : 'La nueva hoja quedó activa. Tus gastos anteriores conservan su hoja original.',
          channel,
        );
        if (delivery.status !== 'success')
          this.deps.logger?.warn({ code: 'SETTINGS_ACTIVATION_NOTIFICATION_UNAVAILABLE' });
      } catch (error) {
        if (!migrated) throw error;
        // The atomic receipt owns the committed result; notification cannot turn it into a retry.
        this.deps.logger?.warn({ code: 'SETTINGS_ACTIVATION_NOTIFICATION_UNAVAILABLE' });
      }
      return 'activated';
    }
  }

  private parseCategories(reply: string, existing?: readonly Category[]): Category[] | null {
    const command = reply.trim();
    const contextual = existing !== undefined;
    if (
      contextual
        ? !/^categor[ií]as\s*:/iu.test(command)
        : !command.toLowerCase().startsWith('categorías:')
    )
      return null;
    const names = command
      .slice(command.indexOf(':') + 1)
      .split(';')
      .map((item) => item.trim())
      .filter(Boolean);
    if (!names.length) return null;
    const categories = new Map<string, Category>();
    const merge = (name: string, children: readonly string[]) => {
      const key = normalize(name);
      const category = categories.get(key) ?? { name, subcategories: [] };
      for (const childName of children)
        if (!category.subcategories.some((value) => normalize(value) === normalize(childName)))
          category.subcategories.push(childName);
      categories.set(key, category);
    };
    for (const category of existing ?? []) merge(category.name, category.subcategories);
    for (const item of names) {
      const parts = item.split('>').map((part) => part.trim());
      const [name, child] = parts;
      if (!name || parts.length > 2 || (child !== undefined && !child)) return null;
      const children =
        child === undefined
          ? []
          : contextual
            ? child.split(',').map((value) => value.trim())
            : [child];
      if (
        contextual &&
        (name.length > 200 || children.some((value) => !value || value.length > 200))
      )
        return null;
      merge(name, children);
    }
    return [...categories.values()];
  }

  private payload(state: ConversationState): Payload | null {
    const value = state.statePayload;
    return value &&
      typeof value.flowId === 'string' &&
      typeof value.sourceConfigId === 'string' &&
      typeof value.fileId === 'string' &&
      typeof value.fileName === 'string'
      ? (value as Payload)
      : null;
  }

  private async source(userId: string, payload: Payload): Promise<SpreadsheetConfig | null> {
    const config = await this.deps.configRepository.findByUserId(userId);
    return config?.id === payload.sourceConfigId ? config : null;
  }

  private async token(
    userId: string,
    drive = false,
    accountChangeRequestId?: string,
  ): Promise<string> {
    if (accountChangeRequestId) {
      if (!this.deps.candidateTokens)
        throw new Error('Candidate Google token service is unavailable');
      return this.deps.candidateTokens.getValidAccessToken({
        requestId: accountChangeRequestId,
        userId,
        requiredScopes: [
          'https://www.googleapis.com/auth/spreadsheets',
          ...(drive ? ['https://www.googleapis.com/auth/drive.readonly'] : []),
        ],
      });
    }
    return (
      await this.deps.tokenService.getValidAccessToken({
        userId,
        provider: 'google',
        requiredScopes: [
          'https://www.googleapis.com/auth/spreadsheets',
          ...(drive ? ['https://www.googleapis.com/auth/drive.readonly'] : []),
        ],
      })
    ).accessToken;
  }

  private async move(
    state: ConversationState,
    targetState: FsmState,
    payload: Payload | null,
    channel?: 'telegram' | 'whatsapp',
  ): Promise<void> {
    if (
      isMigratedSettingsCandidate(state, channel) ||
      payload?.settingsInteractionVersion !== undefined
    ) {
      await this.deps.transitionState.assertExecutionIsCurrent(state.userId);
      if (payload?.sourceConfigId) {
        const source = await this.source(state.userId, payload);
        const observed = parseSettingsPresentation(state.statePayload);
        const evidence = fileChangeEvidence(payload);
        if (
          !source ||
          (observed && observed.sourceConfigHash !== settingsSourceHash(source)) ||
          (evidence && evidence.sourceConfigHash !== settingsSourceHash(source))
        )
          throw new StaleConversationStateError({ status: 'stale' });
      }
      if (payload) {
        const { settingsPresentation: _old, ...fresh } = payload;
        payload = fresh;
      }
    }
    await this.deps.transitionState.execute({
      userId: state.userId,
      targetState,
      payload,
      expiresAt: targetState === 'IDLE' ? null : new Date(Date.now() + timeoutMs),
      expected: this.deps.transitionState.precondition(state, 'unexpired'),
    });
  }

  private mappingPrompt(mappings: Mapping[]): string {
    return composeMessage({
      explanation: `Revisá las columnas:\n${mappings
        .map((mapping) => `${mapping.field}: ${mapping.columnIndex + 1} (${mapping.columnHeader})`)
        .join('\n')}`,
      action: 'Escribí confirmar o corregí con campo=número (por ejemplo, monto=2).',
    });
  }

  private categoryPrompt(categories: Category[]): string {
    return composeMessage({
      explanation: `Revisá las categorías:\n${categories
        .map(
          (category) =>
            `${category.name}${category.subcategories.length ? ` > ${category.subcategories.join(', ')}` : ''}`,
        )
        .join('\n')}`,
      action: 'Escribí confirmar o categorías: Nombre; Otra > Subcategoría.',
    });
  }
}
