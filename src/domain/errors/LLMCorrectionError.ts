export type LLMCorrectionErrorCode =
  | 'LLM_CORRECTION_EMPTY_RESPONSE'
  | 'LLM_CORRECTION_OUTPUT_TRUNCATED'
  | 'LLM_CORRECTION_INVALID_OUTPUT'
  | 'LLM_CORRECTION_INVALID_JSON'
  | 'LLM_CORRECTION_INVALID_SCHEMA'
  | 'LLM_CORRECTION_TIMEOUT'
  | 'LLM_CORRECTION_PROVIDER_ERROR';

/** Safe boundary failure without provider bodies, prompts or SDK causes. */
export class LLMCorrectionError extends Error {
  constructor(public readonly code: LLMCorrectionErrorCode) {
    super(code);
    this.name = 'LLMCorrectionError';
  }
}
