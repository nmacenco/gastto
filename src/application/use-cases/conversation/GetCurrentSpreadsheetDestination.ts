import type { SpreadsheetProvider } from '../../../domain/entities/SpreadsheetConfig';
import {
  CurrentDataQueryContext,
  type CurrentDataQueryDeps,
  type CurrentDataQueryInput,
  type CurrentDataQueryFailure,
} from '../../services/current-data-query';

export type CurrentDestinationResult =
  | {
      readonly code: 'available';
      readonly provider: SpreadsheetProvider;
      readonly fileName: string;
      readonly sheetName: string;
    }
  | CurrentDataQueryFailure;

/** Reads stored configuration only; does not verify provider access or read credentials. */
export class GetCurrentSpreadsheetDestination {
  constructor(private readonly deps: CurrentDataQueryDeps) {}

  async execute(input: CurrentDataQueryInput): Promise<CurrentDestinationResult> {
    try {
      const context = new CurrentDataQueryContext(this.deps);
      const loaded = await context.load(input);
      if (loaded.code !== 'current') return loaded;
      const { provider, fileName, sheetName } = loaded.config;
      if (!(await context.validate(input, loaded.fingerprint))) return { code: 'stale_context' };
      return { code: 'available', provider, fileName, sheetName };
    } catch {
      this.deps.logger.error({
        msg: 'Configured destination lookup failed',
        endpoint: 'GetCurrentSpreadsheetDestination.execute',
        code: 'CURRENT_DESTINATION_UNAVAILABLE',
        userId: input.userId,
      });
      return { code: 'unavailable' };
    }
  }
}
