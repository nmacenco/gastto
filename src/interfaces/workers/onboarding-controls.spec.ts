import { describe, expect, it, vi } from 'vitest';
import type { ConversationState } from '../../domain/entities/ConversationState';
import type { ProcessMessageJobData } from '../../application/ports/ProcessMessageJob';
import { onboardingCopies } from '../../application/copies/onboarding.copies';
import {
  ONBOARDING_PRESENTATION_KEY,
  onboardingBindingHash,
} from '../../application/services/onboarding-presentation';
import type { MessageWorkerDeps } from './message.worker';
import { handleOnboardingCallback, routeOnboardingState } from './onboarding-controls';

const reference = 'abcdefghijklmnopqrstuv';
const files = [
  { id: 'f1', name: 'Gastos', mimeType: 'sheet', modifiedAt: '2026-12-01T10:00:00.000Z' },
  { id: 'f2', name: 'Viajes', mimeType: 'sheet', modifiedAt: '2026-12-01T10:00:00.000Z' },
];

function presentedState(
  currentState: ConversationState['currentState'],
  subject: Record<string, unknown>,
  screen: string,
  actions: string[],
  options: { position: number; label: string }[] = [],
): ConversationState {
  return {
    userId: 'user-1',
    revision: '5',
    currentState,
    statePayload: {
      ...subject,
      [ONBOARDING_PRESENTATION_KEY]: {
        version: 1,
        reference,
        screen,
        bindingHash: onboardingBindingHash(subject),
        options,
        actions,
        presentedAt: '2026-12-12T09:00:00.000Z',
        expiresAt: '2099-12-12T09:00:00.000Z',
      },
    },
    enteredAt: new Date('2026-12-12T09:00:00Z'),
    expiresAt: null,
    updatedAt: new Date('2026-12-12T09:00:00Z'),
  };
}

const fileState = () =>
  presentedState(
    'ONBOARDING_FILE',
    { provider: 'google', fileList: files },
    'file',
    ['o', 'n', 'x'],
    [
      { position: 1, label: 'Gastos' },
      { position: 2, label: 'Viajes' },
    ],
  );

function job(onboarding: string, receivedAt = '2026-12-12T09:01:00.000Z'): ProcessMessageJobData {
  return {
    userId: 'user-1',
    externalId: 'chat-1',
    channel: 'telegram',
    rawMessage: '',
    externalMessageId: 'cb-1',
    receivedAt,
    callbackData: { onboarding },
  } as unknown as ProcessMessageJobData;
}

function deps() {
  const selectDisplayedFile = vi.fn().mockResolvedValue({ nextState: 'ONBOARDING_SHEET' });
  const requestSearch = vi.fn().mockResolvedValue({ nextState: 'ONBOARDING_FILE' });
  const selectDisplayedSheet = vi
    .fn()
    .mockResolvedValue({ nextState: 'ONBOARDING_VALIDATING_ACCESS' });
  const requestIdk = vi.fn().mockResolvedValue({ nextState: 'ONBOARDING_SHEET' });
  const initiate = vi.fn().mockResolvedValue(undefined);
  const cancel = vi.fn().mockResolvedValue(undefined);
  const transitionExecute = vi.fn().mockResolvedValue({ status: 'updated' });
  const opts = {
    transitionState: {
      precondition: (state: ConversationState, expiry = 'any') => ({
        revision: state.revision,
        currentState: state.currentState,
        expiry,
      }),
      execute: transitionExecute,
    },
    handleSpreadsheetFileSelection: { selectDisplayedFile, requestSearch },
    handleSheetSelection: { selectDisplayedSheet, requestIdk },
    initiateCloudConnection: { execute: initiate },
    cancelConversationFlow: { execute: cancel },
  } as unknown as MessageWorkerDeps;
  const messaging = { sendMessage: vi.fn().mockResolvedValue({ status: 'success' }) };
  const steps = { handleMapping: vi.fn(), enterCategories: vi.fn() };
  return {
    opts,
    transitionExecute,
    messaging,
    steps,
    selectDisplayedFile,
    requestSearch,
    selectDisplayedSheet,
    requestIdk,
    initiate,
    cancel,
  };
}

describe('handleOnboardingCallback', () => {
  it('selects the tapped file through the existing displayed-file entry point', async () => {
    const d = deps();
    const state = fileState();

    await handleOnboardingCallback(
      job(`ob1:o:${reference}:2`),
      state,
      d.opts,
      d.messaging,
      d.steps,
    );

    expect(d.selectDisplayedFile).toHaveBeenCalledOnce();
    expect(d.selectDisplayedFile).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'user-1',
        position: 2,
        statePayload: state.statePayload,
        expected: { revision: '5', currentState: 'ONBOARDING_FILE', expiry: 'any' },
      }),
    );
    expect(d.messaging.sendMessage).not.toHaveBeenCalled();
  });

  it('opens name search from the file list', async () => {
    const d = deps();
    await handleOnboardingCallback(
      job(`ob1:n:${reference}`),
      fileState(),
      d.opts,
      d.messaging,
      d.steps,
    );
    expect(d.requestSearch).toHaveBeenCalledOnce();
    expect(d.selectDisplayedFile).not.toHaveBeenCalled();
  });

  it('selects a sheet or asks for help choosing one', async () => {
    const subject = {
      selectedFileId: 'f1',
      selectedFileName: 'Gastos',
      provider: 'google',
      sheetList: [
        { name: 'Enero', index: 0 },
        { name: 'Febrero', index: 1 },
      ],
    };
    const state = presentedState(
      'ONBOARDING_SHEET',
      subject,
      'sheet',
      ['o', 'n', 'x'],
      [
        { position: 1, label: 'Enero' },
        { position: 2, label: 'Febrero' },
      ],
    );
    const d = deps();

    await handleOnboardingCallback(
      job(`ob1:o:${reference}:1`),
      state,
      d.opts,
      d.messaging,
      d.steps,
    );
    await handleOnboardingCallback(job(`ob1:n:${reference}`), state, d.opts, d.messaging, d.steps);

    expect(d.selectDisplayedSheet).toHaveBeenCalledWith(expect.objectContaining({ position: 1 }));
    expect(d.requestIdk).toHaveBeenCalledOnce();
  });

  it('chooses the provider through the existing typed parser', async () => {
    const state = presentedState(
      'ONBOARDING_START',
      { promptShown: true },
      'provider',
      ['o', 'x'],
      [
        { position: 1, label: 'Google Drive' },
        { position: 2, label: 'OneDrive' },
      ],
    );
    const d = deps();

    await handleOnboardingCallback(
      job(`ob1:o:${reference}:1`),
      state,
      d.opts,
      d.messaging,
      d.steps,
    );

    expect(d.initiate).toHaveBeenCalledWith(expect.objectContaining({ rawMessage: '1' }));
  });

  it('cancels the onboarding flow from any screen', async () => {
    const d = deps();
    await handleOnboardingCallback(
      job(`ob1:x:${reference}`),
      fileState(),
      d.opts,
      d.messaging,
      d.steps,
    );
    expect(d.cancel).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 'user-1', source: 'text' }),
    );
  });

  it.each([
    ['an old reference', `ob1:o:zzzzzzzzzzzzzzzzzzzzzz:1`, fileState()],
    ['an option that was not shown', `ob1:o:${reference}:3`, fileState()],
    ['a verb that was not offered', `ob1:c:${reference}`, fileState()],
    ['malformed data', 'ob1:nope', fileState()],
    [
      'a list that changed after delivery',
      `ob1:o:${reference}:1`,
      { ...fileState(), statePayload: { ...fileState().statePayload, fileList: [files[0]] } },
    ],
    [
      'a state that already advanced',
      `ob1:o:${reference}:1`,
      { ...fileState(), currentState: 'ONBOARDING_SHEET' },
    ],
    ['no conversation state', `ob1:o:${reference}:1`, null],
  ] as const)('answers %s with the stale copy and no effect', async (_name, data, state) => {
    const d = deps();

    await handleOnboardingCallback(job(data), state, d.opts, d.messaging, d.steps);

    expect(d.messaging.sendMessage).toHaveBeenCalledWith(
      'chat-1',
      onboardingCopies.controlsStale(),
    );
    expect(d.selectDisplayedFile).not.toHaveBeenCalled();
    expect(d.requestSearch).not.toHaveBeenCalled();
    expect(d.cancel).not.toHaveBeenCalled();
    expect(d.transitionExecute).not.toHaveBeenCalled();
  });

  it('rejects a tap received after the presentation expired', async () => {
    const d = deps();
    await handleOnboardingCallback(
      job(`ob1:o:${reference}:1`, '2100-01-01T00:00:00.000Z'),
      fileState(),
      d.opts,
      d.messaging,
      d.steps,
    );
    expect(d.selectDisplayedFile).not.toHaveBeenCalled();
    expect(d.messaging.sendMessage).toHaveBeenCalledWith(
      'chat-1',
      onboardingCopies.controlsStale(),
    );
  });
});

describe('handleOnboardingCallback on the mapping proposal', () => {
  const subject = {
    selectedFileId: 'file-1',
    selectedFileName: 'Gastos',
    provider: 'google',
    proposalId: 'proposal-1',
    mappings: [{ gasttoField: 'amount', columnIndex: 2, columnHeader: 'Monto' }],
  };
  const mappingState = () =>
    presentedState('ONBOARDING_MAPPING', subject, 'mapping', ['c', 'l', 's', 'x']);

  function mappingDeps() {
    const d = deps();
    const confirm = vi.fn().mockResolvedValue({
      nextState: 'ONBOARDING_CATEGORIES',
      payload: { categories: [] },
    });
    const listColumns = vi.fn().mockResolvedValue({ kind: 'rejected' });
    const sheetExecute = vi.fn().mockResolvedValue({ nextState: 'ONBOARDING_SHEET' });
    const opts = {
      ...d.opts,
      confirmColumnMapping: { execute: confirm },
      correctColumnMapping: { listColumns },
      handleSheetSelection: { execute: sheetExecute },
    } as unknown as MessageWorkerDeps;
    return { ...d, opts, confirm, listColumns, sheetExecute };
  }

  it('confirms the presented proposal once and enters categories', async () => {
    const d = mappingDeps();
    const state = mappingState();

    await handleOnboardingCallback(job(`ob1:c:${reference}`), state, d.opts, d.messaging, d.steps);

    expect(d.confirm).toHaveBeenCalledOnce();
    expect(d.confirm).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 'user-1', statePayload: state.statePayload }),
    );
    expect(d.steps.enterCategories).toHaveBeenCalledWith({ categories: [] });
  });

  it('lists the columns without changing the proposal', async () => {
    const d = mappingDeps();
    await handleOnboardingCallback(
      job(`ob1:l:${reference}`),
      mappingState(),
      d.opts,
      d.messaging,
      d.steps,
    );
    expect(d.listColumns).toHaveBeenCalledOnce();
    expect(d.confirm).not.toHaveBeenCalled();
  });

  it('goes back to choose another sheet of the same file', async () => {
    const d = mappingDeps();
    await handleOnboardingCallback(
      job(`ob1:s:${reference}`),
      mappingState(),
      d.opts,
      d.messaging,
      d.steps,
    );
    expect(d.transitionExecute).toHaveBeenCalledWith(
      expect.objectContaining({
        targetState: 'ONBOARDING_SHEET',
        payload: expect.objectContaining({
          selectedFileId: 'file-1',
          step: 'choose-another-sheet',
        }) as Record<string, unknown>,
      }),
    );
    expect(d.sheetExecute).toHaveBeenCalledOnce();
  });

  it('treats the old Confirmar as stale after a correction changed the mappings', async () => {
    const d = mappingDeps();
    const state = mappingState();
    const corrected: ConversationState = {
      ...state,
      statePayload: {
        ...state.statePayload,
        mappings: [{ gasttoField: 'amount', columnIndex: 3, columnHeader: 'Importe' }],
      },
    };

    await handleOnboardingCallback(
      job(`ob1:c:${reference}`),
      corrected,
      d.opts,
      d.messaging,
      d.steps,
    );

    expect(d.confirm).not.toHaveBeenCalled();
    expect(d.messaging.sendMessage).toHaveBeenCalledWith(
      'chat-1',
      onboardingCopies.controlsStale(),
    );
  });
});

describe('handleOnboardingCallback on category and payment reviews', () => {
  const categorySubject = {
    categories: [{ name: 'Comida', subcategories: [] }],
    orphanSubcategories: [],
    subcategoryColumnMapped: false,
    categoryProposalId: 'category-proposal-1',
  };

  function categoryDeps() {
    const d = deps();
    const confirm = vi.fn().mockResolvedValue({ nextState: 'ONBOARDING_CATEGORIES' });
    const opts = {
      ...d.opts,
      confirmCategories: { execute: confirm },
    } as unknown as MessageWorkerDeps;
    return { ...d, opts, confirm };
  }

  it.each([
    ['categories', categorySubject],
    ['payment', { ...categorySubject, paymentReview: true, paymentMethods: ['Visa'] }],
  ] as const)('sends a %s confirmation through ConfirmCategories once', async (screen, subject) => {
    const d = categoryDeps();
    const state = presentedState('ONBOARDING_CATEGORIES', subject, screen, ['c', 'x']);

    await handleOnboardingCallback(job(`ob1:c:${reference}`), state, d.opts, d.messaging, d.steps);

    expect(d.confirm).toHaveBeenCalledOnce();
    expect(d.confirm).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 'user-1', statePayload: state.statePayload }),
    );
  });

  it('ignores the category delivery evidence when checking the binding', async () => {
    const d = categoryDeps();
    const state = presentedState('ONBOARDING_CATEGORIES', categorySubject, 'categories', [
      'c',
      'x',
    ]);
    const marked: ConversationState = {
      ...state,
      statePayload: {
        ...state.statePayload,
        categoryPresentation: {
          proposalId: 'category-proposal-1',
          fingerprint: 'f',
          presentedAt: 'x',
        },
      },
    };

    await handleOnboardingCallback(job(`ob1:c:${reference}`), marked, d.opts, d.messaging, d.steps);

    expect(d.confirm).toHaveBeenCalledOnce();
  });

  it.each([
    [
      'a category list changed after delivery',
      (state: ConversationState): ConversationState => ({
        ...state,
        statePayload: {
          ...state.statePayload,
          categories: [{ name: 'Regalos', subcategories: [] }],
        },
      }),
    ],
    [
      'an onboarding that already finished',
      (state: ConversationState): ConversationState => ({
        ...state,
        currentState: 'IDLE',
        statePayload: null,
      }),
    ],
  ])('treats a confirm after %s as stale and never commits', async (_name, change) => {
    const d = categoryDeps();
    const state = change(
      presentedState(
        'ONBOARDING_CATEGORIES',
        { ...categorySubject, paymentReview: true, paymentMethods: ['Visa'] },
        'payment',
        ['c', 'x'],
      ),
    );

    await handleOnboardingCallback(job(`ob1:c:${reference}`), state, d.opts, d.messaging, d.steps);

    expect(d.confirm).not.toHaveBeenCalled();
    expect(d.messaging.sendMessage).toHaveBeenCalledWith(
      'chat-1',
      onboardingCopies.controlsStale(),
    );
  });
});

describe('routeOnboardingState', () => {
  it('persists the welcome state before presenting the provider buttons', async () => {
    const d = deps();
    const order: string[] = [];
    d.transitionExecute.mockImplementation(() => {
      order.push('persist');
      return Promise.resolve({ status: 'updated' });
    });
    const present = vi.fn(() => {
      order.push('present');
      return Promise.resolve('presented' as const);
    });
    const opts = { ...d.opts, presentOnboardingControls: { present } } as MessageWorkerDeps;

    await routeOnboardingState(
      'ONBOARDING_START',
      { ...job('unused'), rawMessage: '/start' },
      { ...fileState(), currentState: 'ONBOARDING_START', statePayload: null },
      opts,
      d.messaging,
      d.steps,
    );

    expect(order).toEqual(['persist', 'present']);
    expect(present).toHaveBeenCalledWith(
      expect.objectContaining({ screen: 'provider', text: onboardingCopies.welcomePrompt() }),
    );
  });
});
