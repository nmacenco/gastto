import { describe, expect, it, vi } from 'vitest';
import { deliverBoundControls } from './bound-controls-delivery';

const buttons = [[{ text: 'A', callbackData: 'a' }]];

describe('deliverBoundControls', () => {
  it('attaches the buttons only to the last text and rechecks ownership around each send', async () => {
    const present = vi.fn().mockResolvedValue({ status: 'success' });
    const assertCurrent = vi.fn().mockResolvedValue(undefined);

    await expect(
      deliverBoundControls({
        presenter: { present },
        assertCurrent,
        externalId: 'chat',
        texts: ['one', 'two'],
        buttons,
      }),
    ).resolves.toBe('delivered');

    expect(present).toHaveBeenNthCalledWith(1, { externalId: 'chat', text: 'one', buttons: [] });
    expect(present).toHaveBeenNthCalledWith(2, { externalId: 'chat', text: 'two', buttons });
    expect(assertCurrent).toHaveBeenCalledTimes(4);
  });

  it.each([
    ['a non-success result', vi.fn().mockResolvedValue({ status: 'failure', errorCode: 'X' })],
    ['a thrown send', vi.fn().mockRejectedValue(new Error('network'))],
  ])('reports failed for %s and stops sending', async (_name, present) => {
    await expect(
      deliverBoundControls({
        presenter: { present },
        assertCurrent: vi.fn().mockResolvedValue(undefined),
        externalId: 'chat',
        texts: ['one', 'two'],
        buttons,
      }),
    ).resolves.toBe('failed');
    expect(present).toHaveBeenCalledOnce();
  });

  it('propagates a lost execution lease instead of sending', async () => {
    const present = vi.fn();
    await expect(
      deliverBoundControls({
        presenter: { present },
        assertCurrent: vi.fn().mockRejectedValue(new Error('stale')),
        externalId: 'chat',
        texts: ['one'],
        buttons,
      }),
    ).rejects.toThrow('stale');
    expect(present).not.toHaveBeenCalled();
  });
});
