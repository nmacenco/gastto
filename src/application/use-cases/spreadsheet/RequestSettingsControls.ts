import type { SpreadsheetConfig } from '../../../domain/entities/SpreadsheetConfig';
// LAYER: Application. Presentation is persisted before send and never executes an action.
import { randomBytes } from 'node:crypto';
import type {
  ConversationState,
  ConversationStatePrecondition,
} from '../../../domain/entities/ConversationState';
import { getFinancialExecutionClaim } from '../../../domain/entities/ConversationState';
import type {
  ISpreadsheetConfigRepository,
  IUserRepository,
} from '../../../domain/ports/repositories';
import type { AccessRequestRepository } from '../../../domain/ports/AccessRequestRepository';
import type { SettingsActionPresenter } from '../../ports/output/settings-action.presenter';
import type { TransitionConversationState } from '../conversation/TransitionConversationState';
import type { ValidateConversationSnapshot } from '../../services/semantic-router/ValidateConversationSnapshot';
import {
  settingsSourceHash,
  currentSettingsPresentation,
  parseSettingsPresentation,
  settingsScreen,
  settingsTargetHash,
  type SettingsPresentation,
} from '../../services/settings-interactions';

export interface SettingsMenuOption {
  readonly position: number;
  readonly label: string;
}
export interface SettingsScreenDescription {
  readonly text: string;
  readonly options: SettingsMenuOption[];
  readonly actions: SettingsPresentation['actions'];
}
export interface SettingsControlsInput {
  readonly userId: string;
  readonly externalId: string;
  readonly channel: 'telegram' | 'whatsapp';
  readonly expected: ConversationStatePrecondition;
}
export type SettingsControlsOutcome = {
  readonly status:
    | 'presented'
    | 'current_controls'
    | 'blocked_active_flow'
    | 'setup_required'
    | 'stale_context'
    | 'unavailable'
    | 'delivery_failed';
};

export class RequestSettingsControls {
  constructor(
    private readonly deps: {
      readonly users: Pick<IUserRepository, 'findByMessagingIdentity'>;
      readonly configurations: Pick<ISpreadsheetConfigRepository, 'findByUserId'>;
      readonly validator: Pick<ValidateConversationSnapshot, 'execute'>;
      readonly transition: TransitionConversationState;
      readonly presenter: SettingsActionPresenter;
      readonly menuOptions: (config: SpreadsheetConfig | null) => SettingsMenuOption[];
      readonly describeCandidate?: (state: ConversationState) => SettingsScreenDescription | null;
      readonly accessRequests?: Pick<AccessRequestRepository, 'findApproved'>;
      readonly deletionGate?: { isDeleting(userId: string): Promise<boolean> };
    },
  ) {}

  async current(input: SettingsControlsInput) {
    if (input.channel !== 'telegram') return null;
    await this.deps.transition.assertExecutionIsCurrent(input.userId);
    if (await this.deps.deletionGate?.isDeleting(input.userId)) return null;
    const user = await this.deps.users.findByMessagingIdentity(input.channel, input.externalId);
    if (user?.userId !== input.userId || user.status === 'suspended') return null;
    if (this.deps.accessRequests && !(await this.deps.accessRequests.findApproved(input.userId)))
      return null;
    const before = await this.deps.validator.execute(input);
    if (before.status !== 'current') return null;
    const config = await this.deps.configurations.findByUserId(input.userId);
    const finalConfig = await this.deps.configurations.findByUserId(input.userId);
    if (settingsSourceHash(config) !== settingsSourceHash(finalConfig)) return null;
    const after = await this.deps.validator.execute(input);
    if (after.status !== 'current') return null;
    await this.deps.transition.assertExecutionIsCurrent(input.userId);
    if (getFinancialExecutionClaim(after.state.statePayload)) return null;
    return { state: after.state, config };
  }

  async execute(input: SettingsControlsInput): Promise<SettingsControlsOutcome> {
    const checked = await this.current(input);
    if (!checked) return { status: 'stale_context' };
    const { state, config } = checked;
    const screen = settingsScreen(state);
    if (!screen) return { status: 'blocked_active_flow' };
    if (
      screen === 'root' &&
      (typeof state.statePayload?.flowId !== 'string' || !state.statePayload.flowId)
    )
      return { status: 'stale_context' };
    if (
      screen === 'entry' &&
      (!config?.fileId || !config.sheetName || !config.categoriesConfirmedAt)
    )
      return { status: 'setup_required' };
    if (state.currentState !== 'IDLE' && !state.expiresAt) return { status: 'stale_context' };
    if (
      state.statePayload?.sourceConfigId !== undefined &&
      state.statePayload.sourceConfigId !== config?.id
    )
      return { status: 'stale_context' };
    const description =
      screen === 'entry'
        ? {
            text: 'Podés abrir configuración sin modificar tu hoja actual.',
            options: [],
            actions: ['e'] as SettingsPresentation['actions'],
          }
        : screen === 'root'
          ? {
              text: `Configuración\n\n${this.deps
                .menuOptions(config)
                .map((o) => `${o.position}. ${o.label}`)
                .join(
                  '\n',
                )}\n\nElegí una opción o usá su botón. /ajustes recupera los controles; /cancelar permite salir.`,
              options: this.deps.menuOptions(config),
              actions: ['o', 'x'] as SettingsPresentation['actions'],
            }
          : this.deps.describeCandidate?.(state);
    if (!description || !description.actions.length) return { status: 'unavailable' };
    const previous = parseSettingsPresentation(state.statePayload);
    // Unknown/corrupt present metadata is not interpreted as an old unbound flow.
    if (state.statePayload?.settingsPresentation !== undefined && !previous)
      return { status: 'stale_context' };
    const payload = {
      ...state.statePayload,
      ...(screen === 'entry' ? {} : { settingsInteractionVersion: 1 }),
    };
    const presentation: SettingsPresentation = {
      version: 1,
      reference: randomBytes(16).toString('base64url'),
      revision: (previous?.revision ?? 0) + 1,
      screen,
      sourceConfigId: config?.id ?? null,
      sourceConfigHash: settingsSourceHash(config),
      targetHash: settingsTargetHash(payload),
      expiresAt: state.expiresAt?.toISOString() ?? new Date(Date.now() + 10 * 60_000).toISOString(),
      presentedAt: null,
      actions: description.actions,
      options: description.options,
    };
    const saved = await this.deps.transition.execute({
      userId: input.userId,
      targetState: state.currentState,
      expected: input.expected,
      payload: { ...payload, settingsPresentation: presentation },
      expiresAt: state.expiresAt,
    });
    if (saved.status !== 'updated') return { status: 'stale_context' };
    const labels = {
      e: 'Abrir configuración',
      c: 'Continuar revisión',
      a: 'Activar esta hoja',
      b: 'Volver',
      x: 'Cancelar',
    };
    const buttons = description.options.map((option) => [
      {
        text: `${option.position}. ${option.label}`,
        callbackData: `st1:o:${presentation.reference}:${option.position}`,
      },
    ]);
    for (const action of description.actions)
      if (action !== 'o')
        buttons.push([
          { text: labels[action], callbackData: `st1:${action}:${presentation.reference}` },
        ]);
    await this.deps.transition.assertExecutionIsCurrent(input.userId);
    let delivery;
    try {
      delivery = await this.deps.presenter.present({
        externalId: input.externalId,
        text: description.text,
        buttons,
      });
    } catch {
      return { status: 'delivery_failed' };
    }
    await this.deps.transition.assertExecutionIsCurrent(input.userId);
    if (delivery.status !== 'success') return { status: 'delivery_failed' };
    const latestConfig = await this.deps.configurations.findByUserId(input.userId);
    await this.deps.transition.assertExecutionIsCurrent(input.userId);
    if (settingsSourceHash(latestConfig) !== settingsSourceHash(config))
      return { status: 'stale_context' };
    const latest = await this.deps.validator.execute({
      ...input,
      expected: this.deps.transition.precondition(saved.state, 'unexpired'),
    });
    if (latest.status !== 'current') return { status: 'stale_context' };
    await this.deps.transition.execute({
      userId: input.userId,
      targetState: state.currentState,
      expected: this.deps.transition.precondition(saved.state, 'unexpired'),
      payload: {
        ...payload,
        settingsPresentation: { ...presentation, presentedAt: new Date().toISOString() },
      },
      expiresAt: state.expiresAt,
    });
    return { status: 'presented' };
  }

  async isCommittedActivation(
    input: SettingsControlsInput & { reference: string },
  ): Promise<boolean> {
    const checked = await this.current(input);
    if (!checked || checked.state.currentState !== 'IDLE') return false;
    const receipt = checked.state.statePayload?.settingsActivationReceipt;
    if (!receipt || typeof receipt !== 'object') return false;
    return (
      'reference' in receipt &&
      receipt.reference === input.reference &&
      'configurationId' in receipt &&
      receipt.configurationId === checked.config?.id &&
      'committedAt' in receipt &&
      typeof receipt.committedAt === 'string' &&
      Number.isFinite(Date.parse(receipt.committedAt)) &&
      Date.parse(receipt.committedAt) <= Date.now()
    );
  }

  async validAction(input: SettingsControlsInput & { reference: string; receivedAt: string }) {
    const checked = await this.current(input);
    if (!checked) return null;
    const presentation = currentSettingsPresentation(checked.state);
    const receipt = Date.parse(input.receivedAt);
    return presentation &&
      presentation.reference === input.reference &&
      presentation.sourceConfigId === (checked.config?.id ?? null) &&
      presentation.sourceConfigHash === settingsSourceHash(checked.config) &&
      Number.isFinite(receipt) &&
      receipt >= Date.parse(presentation.presentedAt!) &&
      receipt < Date.parse(presentation.expiresAt)
      ? { ...checked, presentation }
      : null;
  }
}
