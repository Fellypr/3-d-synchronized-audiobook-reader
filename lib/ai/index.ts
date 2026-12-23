export {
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
  buildExplainSelectionPrompt,
  buildReaderTutorPrompt,
  type ExplainSelectionPromptInput,
  type ExplainSelectionPromptOutput,
  type ReaderTutorPromptInput,
} from './prompts'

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
