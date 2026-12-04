// LAYER: Application. Read-only catalog lookup; all identifiers come from authenticated state.
import type { IUserCategoryRepository } from '../../../domain/ports/repositories';
import type { UserCategory } from '../../../domain/entities/SpreadsheetConfig';
import {
  CurrentDataQueryContext,
  type CurrentDataQueryDeps,
  type CurrentDataQueryInput,
  type CurrentDataQueryFailure,
} from '../../services/current-data-query';

export type ExpenseCategoriesResult =
  | { readonly code: 'available'; readonly labels: readonly string[] }
  | { readonly code: 'empty' }
  | CurrentDataQueryFailure;

export class ListExpenseCategories {
  constructor(
    private readonly deps: CurrentDataQueryDeps & {
      readonly categories: Pick<IUserCategoryRepository, 'findActiveBySpreadsheetId'>;
    },
  ) {}

  async execute(input: CurrentDataQueryInput): Promise<ExpenseCategoriesResult> {
    try {
      const context = new CurrentDataQueryContext(this.deps);
      const loaded = await context.load(input);
      if (loaded.code !== 'current') return loaded;
      const configId = loaded.config.id;
      const active = (rows: UserCategory[]) =>
        rows.filter((c) => c.isActive && c.spreadsheetId === configId);
      const fingerprint = (rows: UserCategory[]) =>
        JSON.stringify(
          rows
            .map((c) => [c.id, c.spreadsheetId, c.rawValue, c.normalizedValue])
            .sort((a, b) => String(a[0]).localeCompare(String(b[0]))),
        );
      const categories = active(await this.deps.categories.findActiveBySpreadsheetId(configId));
      const baseline = fingerprint(categories);
      // Defend the output boundary even when a repository returns an unexpected row.
      const labels = categories.map((c) => c.rawValue);
      if (labels.some((label) => typeof label !== 'string' || !label.trim()))
        return { code: 'unavailable' };
      const current = active(await this.deps.categories.findActiveBySpreadsheetId(configId));
      if (fingerprint(current) !== baseline || !(await context.validate(input, loaded.fingerprint)))
        return { code: 'stale_context' };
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
