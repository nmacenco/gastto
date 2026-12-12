// LAYER: Application. Shared delivery step for persisted, bound action controls.
// Callers persist the unpresented binding first and mark it only after `delivered`.
import type { InlineKeyboardButton } from '../ports/output/inline-keyboard.port';
import type { ActionControlsPresenter } from '../ports/output/settings-action.presenter';

export type BoundControlsDelivery = 'delivered' | 'failed';

/**
 * Sends each text in order; only the last one carries the buttons. Execution
 * ownership is rechecked around every send, so a lost lease throws instead of
 * continuing. Any throw or non-success result from the presenter is `failed`.
 */
export async function deliverBoundControls(input: {
  readonly presenter: ActionControlsPresenter;
  readonly assertCurrent: () => Promise<void>;
  readonly externalId: string;
  readonly texts: readonly string[];
  readonly buttons: InlineKeyboardButton[][];
}): Promise<BoundControlsDelivery> {
  for (const [index, text] of input.texts.entries()) {
    await input.assertCurrent();
    let delivery;
    try {
      delivery = await input.presenter.present({
        externalId: input.externalId,
        text,
        buttons: index === input.texts.length - 1 ? input.buttons : [],
      });
    } catch {
      return 'failed';
    }
    await input.assertCurrent();
    if (delivery.status !== 'success') return 'failed';
  }
  return 'delivered';
}
