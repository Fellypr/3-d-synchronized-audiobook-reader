export {
  AI_EXPLAIN_LIMITS,
  AI_QUIZ_LIMITS,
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
  buildStudyQuizPrompt,
  type ExplainMode,
  type ExplainSelectionPromptInput,
  type ExplainSelectionPromptOutput,
  type ReaderTutorPromptInput,
  type StudyQuizPromptInput,
  type StudyQuizPromptOutput,
} from './prompts'

export {
  buildQuizCacheKey,
  getQuizCache,
  setQuizCache,
  clearQuizCache,
  type StudyQuizData,
  type StudyQuizQuestion,
  type QuizCacheKeyInput,
} from './quiz-cache'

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
