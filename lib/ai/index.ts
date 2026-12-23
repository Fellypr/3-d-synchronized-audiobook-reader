export {
  AI_EXPLAIN_LIMITS,
  getAiConfig,
  getSafeAiConfigSummary,
  resetAiConfigCache,
  type AiConfig,
  type AiModelTier,
  type SafeAiConfigSummary,
} from './config'

export {
  getAiProvider,
  getAiModelId,
  getAiModel,
  resetAiProviderCache,
  checkAiGatewayHealth,
  type AiGatewayHealthResult,
} from './provider'

export {
  AI_PROMPTS_VERSION,
  classifyExplainMode,
  buildExplainSelectionPrompt,
  buildReaderTutorPrompt,
  type ExplainMode,
  type ExplainSelectionPromptInput,
  type ExplainSelectionPromptOutput,
  type ReaderTutorPromptInput,
} from './prompts'

export {
  normalizeExplainKeyPart,
  buildExplainCacheKey,
  getExplainCache,
  setExplainCache,
  clearExplainCache,
  getExplainCacheSize,
  type ExplainCacheKeyInput,
  type ExplainCacheEntry,
} from './explain-cache'

export {
  AiError,
  requireAiUser,
  checkAiRateLimit,
  truncateText,
  mapAiError,
  type AiAuthenticatedUser,
  type AiErrorCode,
  type AiRateLimitResult,
  type MappedAiError,
} from './guardrails'
