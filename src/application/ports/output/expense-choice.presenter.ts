import type { SendResult } from './messaging.port';

export interface ExpenseChoicePresenter {
  present(input: {
    readonly externalId: string;
    readonly text: string;
    readonly buttons: readonly (readonly {
      readonly label: string;
      readonly reference: string;
    }[])[];
  }): Promise<SendResult>;
}
