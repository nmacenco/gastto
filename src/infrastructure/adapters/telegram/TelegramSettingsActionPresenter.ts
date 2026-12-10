// LAYER: Infrastructure
import type { SettingsActionPresenter } from '../../../application/ports/output/settings-action.presenter';
import type { InlineKeyboardOutputPort } from '../../../application/ports/output/inline-keyboard.port';

export class TelegramSettingsActionPresenter implements SettingsActionPresenter {
  constructor(private readonly output: InlineKeyboardOutputPort) {}
  present(input: Parameters<SettingsActionPresenter['present']>[0]) {
    return this.output.sendMessageWithInlineKeyboard(input.externalId, input.text, input.buttons);
  }
}
