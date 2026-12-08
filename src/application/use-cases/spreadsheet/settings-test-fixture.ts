import type { SettingsActionPresenter } from '../../ports/output/settings-action.presenter';
import { vi } from 'vitest';
import type { ConversationState } from '../../../domain/entities/ConversationState';
import type { SpreadsheetConfig } from '../../../domain/entities/SpreadsheetConfig';
import type { IConversationStateRepository } from '../../../domain/ports/repositories';
import { TransitionConversationState } from '../conversation/TransitionConversationState';
import { ValidateConversationSnapshot } from '../../services/semantic-router/ValidateConversationSnapshot';
import { RequestSettingsControls } from './RequestSettingsControls';
import { EnterSpreadsheetSettings } from './EnterSpreadsheetSettings';

import { describeSettingsCandidate } from '../../services/settings-screen';
export function settingsFixture(initial: Partial<ConversationState> = {}) {
  let state: ConversationState = {
    userId: 'user',
    currentState: 'IDLE',
    revision: '1',
    statePayload: null,
    enteredAt: new Date(),
    updatedAt: new Date(),
    expiresAt: null,
    ...initial,
  };
  let owned = true;
  let failMark = false;
  const config: SpreadsheetConfig = {
    id: 'config',
    userId: 'user',
    provider: 'google',
    fileId: 'file',
    fileName: 'Gastos',
    sheetName: 'Actual',
    headerRowIndex: 1,
    accessVerifiedAt: new Date(),
    categoriesConfirmedAt: new Date(),
    isActive: true,
    createdAt: new Date(),
    updatedAt: new Date(),
  };
  const findConfig = vi.fn(() => Promise.resolve(config));
  const writeState = vi.fn<IConversationStateRepository['transition']>((input) => {
    if (
      failMark &&
      input.payload?.settingsPresentation &&
      typeof input.payload.settingsPresentation === 'object' &&
      'presentedAt' in input.payload.settingsPresentation &&
      input.payload.settingsPresentation.presentedAt
    )
      return Promise.resolve({ status: 'stale' });
    if (
      input.expected.revision !== state.revision ||
      input.expected.currentState !== state.currentState
    )
      return Promise.resolve({ status: 'stale' });
    state = {
      ...state,
      revision: String(Number(state.revision) + 1),
      currentState: input.nextState,
      statePayload: structuredClone(input.payload),
      expiresAt: input.expiresAt,
    };
    return Promise.resolve({ status: 'updated', state });
  });
  const repo: IConversationStateRepository = {
    findByUserId: () => Promise.resolve(state),
    create: () => Promise.resolve(state),
    findExpired: () => Promise.resolve([]),
    transition: writeState,
  };
  const transition = new TransitionConversationState(repo);
  const presenter = {
    present: vi.fn((_input: Parameters<SettingsActionPresenter['present']>[0]) =>
      Promise.resolve({ status: 'success' as const }),
    ),
  };
  const users = { findByMessagingIdentity: vi.fn(() => Promise.resolve({ userId: 'user' })) };
  // Only the identity property is consumed; a repository boundary supplies its actual domain entity.
  const controls = new RequestSettingsControls({
    users: {
      findByMessagingIdentity: async () => {
        const identity = await users.findByMessagingIdentity();
        return identity
          ? {
              ...identity,
              status: 'active',
              defaultCurrency: null,
              createdAt: new Date(),
              updatedAt: new Date(),
            }
          : null;
      },
    },
    configurations: { findByUserId: findConfig },
    validator: new ValidateConversationSnapshot(repo, (id) => transition.isExecutionCurrent(id)),
    transition,
    presenter,
    describeCandidate: describeSettingsCandidate,
    menuOptions: () => [
      { position: 1, label: 'Estado de conexión' },
      { position: 4, label: 'Cambiar hoja' },
    ],
  });
  const entry = new EnterSpreadsheetSettings(controls, transition);
  const input = () => ({
    userId: 'user',
    externalId: 'chat',
    channel: 'telegram' as const,
    expected: transition.precondition(state, 'unexpired'),
  });
  return {
    controls,
    entry,
    transition,
    repo,
    writeState,
    presenter,
    findConfig,
    config,
    users,
    input,
    state: () => state,
    setState: (next: ConversationState) => {
      state = next;
    },
    loseLease: () => {
      owned = false;
    },
    failMark: () => {
      failMark = true;
    },
    run: <T>(fn: () => Promise<T>) =>
      transition.runWithState(state, fn, () => Promise.resolve(owned)),
  };
}
