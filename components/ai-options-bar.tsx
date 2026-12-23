'use client'

import { cn } from '@/lib/utils'

export type AiOptionAction = 'highlight' | 'explain' | 'translate' | 'questions'

export interface AiOptionsBarProps {
  onHighlight?: () => void
  onExplain?: () => void
  onTranslate?: () => void
  onCreateQuestions?: () => void
  onSelectAction?: (action: AiOptionAction) => void
  activeAction?: AiOptionAction | null
  isExplaining?: boolean
  disabled?: boolean
  className?: string
}

const ICON_BASE_PATH = '/icons/ai-options-bar'

function HighlightIcon() {
  return (
    <span className="relative shrink-0 size-[17px]" aria-hidden="true">
      <span className="absolute left-0 top-0 overflow-clip size-[17px]">
        <span className="absolute inset-[11.88%_11.67%_11.67%_11.87%]">
          <span className="absolute inset-[-4.9%_-4.91%_-4.9%_-4.9%]">
            <img
              alt=""
              className="block max-w-none size-full"
              src={`${ICON_BASE_PATH}/pencil.svg`}
            />
          </span>
        </span>
        <span className="absolute inset-[11.88%_11.67%_11.25%_11.25%]">
          <span className="absolute inset-[-4.88%_-4.86%]">
            <img
              alt=""
              className="block max-w-none size-full"
              src={`${ICON_BASE_PATH}/ballpoint.svg`}
            />
          </span>
        </span>
      </span>
    </span>
  )
}

function ExplainIcon({ isExplaining = false }: { isExplaining?: boolean }) {
  return (
    <span className="relative shrink-0 size-[17px]" aria-hidden="true">
      <span className="absolute left-0 top-0 overflow-clip size-[17px]">
        <span className="absolute inset-[12.5%_12.5%_10.42%_12.5%]">
          <span className="absolute inset-[-4.86%_-5%]">
            <img
              alt=""
              className="block max-w-none size-full"
              src={`${ICON_BASE_PATH}/message-bubble.svg`}
            />
          </span>
        </span>
        <span
          className={cn(
            'absolute inset-[27.08%_32.29%_37.5%_32.29%]',
            isExplaining && 'animate-pulse'
          )}
        >
          <span className="absolute inset-[-10.59%_-10.58%_-10.59%_-10.6%]">
            <img
              alt=""
              className="block max-w-none size-full"
              src={
                isExplaining
                  ? `${ICON_BASE_PATH}/explanation-star-loading.svg`
                  : `${ICON_BASE_PATH}/explanation-star.svg`
              }
            />
          </span>
        </span>
      </span>
    </span>
  )
}

function TranslateIcon() {
  return (
    <span className="relative shrink-0 size-[17px]" aria-hidden="true">
      <span className="absolute left-0 top-0 overflow-clip size-[17px]">
        <span className="absolute inset-[10.42%_35.42%_30%_10.42%]">
          <span className="absolute inset-[-6.29%_-6.92%_-6.3%_-6.93%]">
            <img
              alt=""
              className="block max-w-none size-full"
              src={`${ICON_BASE_PATH}/wen.svg`}
            />
          </span>
        </span>
        <span className="absolute inset-[44.58%_8.75%_10.42%_54.58%]">
          <span className="absolute inset-[-8.33%_-10.22%_-8.34%_-10.24%]">
            <img
              alt=""
              className="block max-w-none size-full"
              src={`${ICON_BASE_PATH}/latin-a.svg`}
            />
          </span>
        </span>
      </span>
    </span>
  )
}

function CreateQuestionsIcon() {
  return (
    <span className="relative shrink-0 size-[17px]" aria-hidden="true">
      <span className="absolute left-0 top-0 overflow-clip size-[17px]">
        <span className="absolute inset-[17.5%_41.66%_10.63%_15.84%]">
          <span className="absolute inset-[-5.22%_-8.83%_0_-8.81%]">
            <img
              alt=""
              className="block max-w-none size-full"
              src={`${ICON_BASE_PATH}/question-mark.svg`}
            />
          </span>
        </span>
        <span className="absolute inset-[9.58%_8.75%_63.75%_67.08%]">
          <span className="absolute inset-[-14.06%_-15.51%_-14.06%_-15.53%]">
            <img
              alt=""
              className="block max-w-none size-full"
              src={`${ICON_BASE_PATH}/ai-sparkle.svg`}
            />
          </span>
        </span>
      </span>
    </span>
  )
}

export function AiOptionsBar({
  onHighlight,
  onExplain,
  onTranslate,
  onCreateQuestions,
  onSelectAction,
  activeAction = null,
  isExplaining = false,
  disabled = false,
  className,
}: AiOptionsBarProps) {
  const handleAction = (action: AiOptionAction, callback?: () => void) => {
    callback?.()
    onSelectAction?.(action)
  }

  const baseButtonClasses =
    'relative flex flex-col items-center justify-center gap-[4px] shrink-0 bg-[#121a23] h-[48px] w-full rounded-[8px] sm:bg-transparent sm:h-[44px] sm:rounded-[7px] sm:hover:bg-[#121a23] transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#e09f4c] disabled:opacity-50 disabled:pointer-events-none'

  const labelClasses =
    'font-label font-medium text-[13px] leading-[20px] tracking-normal text-[#f4f1eb] not-italic whitespace-nowrap'

  return (
    <div
      role="toolbar"
      aria-label="Barra de opções de IA"
      className={cn(
        'bg-[#10171f] border border-solid border-[#252d35] rounded-[12px]',
        'grid grid-cols-2 gap-[8px] p-[8px] w-[304px] max-w-full',
        'sm:flex sm:flex-row sm:items-center sm:gap-0 sm:p-[5px] sm:w-fit sm:max-w-none sm:drop-shadow-[0px_4px_6px_#0b101538]',
        className
      )}
    >
      <button
        type="button"
        disabled={disabled}
        aria-pressed={activeAction === 'highlight'}
        onClick={() => handleAction('highlight', onHighlight)}
        className={cn(
          baseButtonClasses,
          'sm:w-[78px]',
          activeAction === 'highlight' && 'sm:bg-[#121a23] ring-1 ring-[#252d35]'
        )}
      >
        <HighlightIcon />
        <span className={labelClasses}>Marcação</span>
        <span
          aria-hidden="true"
          className="pointer-events-none hidden sm:block absolute bg-[#252d35] h-[22px] left-[77px] top-[11px] w-px"
        />
      </button>

      <button
        type="button"
        disabled={disabled || isExplaining}
        aria-pressed={activeAction === 'explain' || isExplaining}
        aria-busy={isExplaining}
        onClick={() => handleAction('explain', onExplain)}
        className={cn(
          baseButtonClasses,
          'sm:w-[116px]',
          isExplaining && 'bg-[#121a23] sm:bg-[#121a23] disabled:opacity-100',
          activeAction === 'explain' && !isExplaining && 'sm:bg-[#121a23] ring-1 ring-[#252d35]'
        )}
      >
        <ExplainIcon isExplaining={isExplaining} />
        <span className={labelClasses}>{isExplaining ? 'Explicando…' : 'Explicar com IA'}</span>
      </button>

      <button
        type="button"
        disabled={disabled}
        aria-pressed={activeAction === 'translate'}
        onClick={() => handleAction('translate', onTranslate)}
        className={cn(
          baseButtonClasses,
          'sm:w-[72px]',
          activeAction === 'translate' && 'sm:bg-[#121a23] ring-1 ring-[#252d35]'
        )}
      >
        <TranslateIcon />
        <span className={labelClasses}>Traduzir</span>
      </button>

      <button
        type="button"
        disabled={disabled}
        aria-pressed={activeAction === 'questions'}
        onClick={() => handleAction('questions', onCreateQuestions)}
        className={cn(
          baseButtonClasses,
          'sm:w-[118px]',
          activeAction === 'questions' && 'sm:bg-[#121a23] ring-1 ring-[#252d35]'
        )}
      >
        <CreateQuestionsIcon />
        <span className={labelClasses}>Criar perguntas</span>
      </button>
    </div>
  )
}

export default AiOptionsBar
