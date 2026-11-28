// LAYER: Application. Read-only catalog lookup; all identifiers come from authenticated state.
import type {
  IUserRepository,
  ISpreadsheetConfigRepository,
  IUserCategoryRepository,
} from '../../../domain/ports/repositories';

export type ExpenseCategoriesResult =
  | { readonly code: 'available'; readonly labels: readonly string[] }
  | { readonly code: 'empty' | 'missing_configuration' | 'unavailable' };

export class ListExpenseCategories {
  constructor(
    private readonly deps: {
      readonly users: Pick<IUserRepository, 'findByMessagingIdentity'>;
      readonly configs: Pick<ISpreadsheetConfigRepository, 'findByUserId'>;
      readonly categories: Pick<IUserCategoryRepository, 'findActiveBySpreadsheetId'>;
      readonly logger: { error(data: Record<string, unknown>): void };
    },
  ) {}

  async execute(input: {
    readonly userId: string;
    readonly externalId: string;
    readonly channel: 'telegram' | 'whatsapp';
  }): Promise<ExpenseCategoriesResult> {
    try {
      const user = await this.deps.users.findByMessagingIdentity(input.channel, input.externalId);
      if (user?.userId !== input.userId) return { code: 'unavailable' };
      const config = await this.deps.configs.findByUserId(input.userId);
      if (!config || config.userId !== input.userId || !config.isActive)
        return { code: 'missing_configuration' };
      const categories = await this.deps.categories.findActiveBySpreadsheetId(config.id);
      // Defend the output boundary even when a repository returns an unexpected row.
      const labels = categories
        .filter((c) => c.isActive && c.spreadsheetId === config.id)
        .map((c) => c.rawValue);
      const current = await this.deps.configs.findByUserId(input.userId);
      if (
        !current ||
        current.id !== config.id ||
        current.userId !== input.userId ||
        !current.isActive
      )
        return { code: 'unavailable' };
      return labels.length ? { code: 'available', labels } : { code: 'empty' };
    } catch {
      this.deps.logger.error({
        msg: 'Category catalog lookup failed',
        endpoint: 'ListExpenseCategories.execute',
        code: 'CATEGORY_CATALOG_UNAVAILABLE',
        userId: input.userId,
      });
      return { code: 'unavailable' };
    }
  }
}
