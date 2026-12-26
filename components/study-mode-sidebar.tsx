'use client'

import { useEffect } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { CheckCircle2, ChevronDown, RotateCw, X, XCircle } from 'lucide-react'
import type {
  StudyQuestionCount,
  StudyQuizData,
  StudyQuizStatus,
} from '@/hooks/use-study-quiz'

export interface StudyModeSidebarProps {
  open: boolean
  onClose: () => void
  onGenerateQuestions?: (skipCache?: boolean) => void
  isGenerating?: boolean
  status?: StudyQuizStatus
  questionCount?: StudyQuestionCount
  onSelectQuestionCount?: (count: StudyQuestionCount) => void
  quiz?: StudyQuizData | null
  currentIndex?: number
  answers?: Record<number, number>
  score?: number
  error?: string | null
  onSelectAnswer?: (optionIndex: number) => void
  onNextQuestion?: () => void
  availableChapters?: Array<{ id: string; title: string }>
  selectedChapterId?: string | null
  onSelectChapter?: (chapterId: string | null) => void
}

const ASSET_BASE = '/icons/study-mode'
const OPTION_LETTERS = ['A', 'B', 'C', 'D'] as const
const QUESTION_COUNTS: StudyQuestionCount[] = [3, 4, 5]

function TutorQuestionsIcon() {
  return (
    <span
      className="bg-[#0b1015] border border-[#252d35] border-solid flex items-center justify-center overflow-clip relative rounded-[10px] shrink-0 size-[46px]"
      aria-hidden="true"
    >
      <span className="relative shrink-0 size-[17px]">
        <span className="absolute left-0 top-0 overflow-clip size-[17px]">
          <span className="absolute inset-[17.5%_41.66%_10.62%_15.84%]">
            <span className="absolute inset-[-5.22%_-8.82%_0_-8.82%]">
              <img
                alt=""
                className="block max-w-none size-full"
                src={`${ASSET_BASE}/question-mark.svg`}
              />
            </span>
          </span>
          <span className="absolute inset-[9.58%_8.75%_63.75%_67.08%]">
            <span className="absolute inset-[-14.06%_-15.52%]">
              <img
                alt=""
                className="block max-w-none size-full"
                src={`${ASSET_BASE}/ai-sparkle.svg`}
              />
            </span>
          </span>
        </span>
      </span>
    </span>
  )
}

export function StudyModeSidebar({
  open,
  onClose,
  onGenerateQuestions,
  isGenerating = false,
  status = 'idle',
  questionCount = 3,
  onSelectQuestionCount,
  quiz = null,
  currentIndex = 0,
  answers = {},
  score = 0,
  error = null,
  onSelectAnswer,
  onNextQuestion,
  availableChapters,
  selectedChapterId = null,
  onSelectChapter,
}: StudyModeSidebarProps) {
  useEffect(() => {
    if (!open) return
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [open, onClose])

  const effectiveStatus: StudyQuizStatus = isGenerating ? 'loading' : status
  const currentQuestion = quiz?.questions[currentIndex] ?? null
  const selectedOption = answers[currentIndex]
  const isAnswered = selectedOption !== undefined
  const totalQuestions = quiz?.questions.length ?? questionCount
  const isLastQuestion = currentIndex + 1 >= totalQuestions

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-[100] flex justify-end"
          role="dialog"
          aria-modal="true"
          aria-label="Tutor IA · Modo Estudo"
        >
          {/* Backdrop */}
          <motion.div
            key="study-mode-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
            onClick={onClose}
            className="fixed inset-0 bg-[#0b1015]/65 backdrop-blur-[2px]"
          />

          {/* Sidebar fixa ocupando 100vh sobrepondo tudo */}
          <motion.aside
            key="study-mode-panel"
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
            className="relative z-[101] flex h-screen h-dvh w-full max-w-[454px] flex-col items-start overflow-hidden border-l border-[#252d35] border-solid bg-[#0b1015] shadow-[-16px_0_48px_rgba(0,0,0,0.65)] sm:rounded-l-[16px]"
          >
            {/* Cabeçalho do Tutor IA */}
            <div className="relative flex w-full shrink-0 items-center gap-[14px] bg-[#10171f] px-[20px] py-[20px] sm:px-[32px] sm:py-[24px]">
              <TutorQuestionsIcon />

              <div className="flex min-w-0 flex-1 flex-col gap-px not-italic text-[#f4f1eb]">
                <p className="w-full break-words font-label text-[16px] font-semibold leading-[24px]">
                  Tutor IA
                </p>
                <p className="w-full break-words font-label text-[13px] font-medium leading-[20px] text-[#9fa7b5]">
                  Verificação de aprendizado
                </p>
              </div>

              <button
                type="button"
                onClick={onClose}
                aria-label="Fechar Modo Estudo"
                title="Fechar"
                className="flex size-9 shrink-0 items-center justify-center rounded-[9px] border border-[#252d35] bg-[#0b1015] text-[#f4f1eb] transition-colors hover:bg-[#121a23] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#e09f4c]"
              >
                <X className="size-4" />
              </button>

              <div
                aria-hidden="true"
                className="absolute bottom-0 left-0 right-0 h-px bg-[#252d35]"
              />
            </div>

            {/* Corpo da Sidebar */}
            {effectiveStatus === 'quiz' && currentQuestion ? (
              <>
                <div className="flex min-h-0 w-full flex-1 flex-col gap-5 overflow-y-auto px-[20px] py-[24px] sm:px-[32px]">
                  {/* Barra de progresso e tópico */}
                  <div className="flex flex-col gap-2">
                    <div className="flex items-center justify-between text-xs font-medium">
                      <span className="text-[#e09f4c]">
                        Pergunta {currentIndex + 1} de {totalQuestions}
                      </span>
                      {quiz?.topic && (
                        <span className="max-w-[60%] truncate text-[#9fa7b5]" title={quiz.topic}>
                          {quiz.topic}
                        </span>
                      )}
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#161f29]">
                      <div
                        className="h-full rounded-full bg-[#e09f4c] transition-all duration-300"
                        style={{ width: `${((currentIndex + 1) / totalQuestions) * 100}%` }}
                      />
                    </div>
                  </div>

                  {/* Enunciado */}
                  <h2 className="font-section text-[18px] font-semibold leading-[26px] text-[#f4f1eb]">
                    {currentQuestion.question}
                  </h2>

                  {/* Alternativas A-D */}
                  <div className="flex flex-col gap-2.5">
                    {currentQuestion.options.map((optionText, optIdx) => {
                      const isThisSelected = selectedOption === optIdx
                      const isThisCorrect = currentQuestion.correctIndex === optIdx

                      let optionStyle =
                        'border-[#252d35] bg-[#10171f] text-[#f4f1eb] hover:border-[#e09f4c]/50 hover:bg-[#141d27]'
                      if (isAnswered) {
                        if (isThisCorrect) {
                          optionStyle =
                            'border-emerald-500/60 bg-emerald-500/12 text-[#f4f1eb]'
                        } else if (isThisSelected) {
                          optionStyle =
                            'border-rose-500/60 bg-rose-500/12 text-[#f4f1eb]'
                        } else {
                          optionStyle =
                            'border-[#252d35]/60 bg-[#0e141b] text-[#8e9aa9] opacity-70'
                        }
                      }

                      return (
                        <button
                          key={optIdx}
                          type="button"
                          disabled={isAnswered}
                          onClick={() => onSelectAnswer?.(optIdx)}
                          className={`flex w-full items-start gap-3 rounded-[12px] border px-3.5 py-3 text-left transition-all focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#e09f4c] disabled:cursor-default ${optionStyle}`}
                        >
                          <span
                            className={`mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-[7px] border text-xs font-semibold ${
                              isAnswered && isThisCorrect
                                ? 'border-emerald-400/50 bg-emerald-500/20 text-emerald-300'
                                : isAnswered && isThisSelected
                                  ? 'border-rose-400/50 bg-rose-500/20 text-rose-300'
                                  : 'border-[#252d35] bg-[#0b1015] text-[#e09f4c]'
                            }`}
                          >
                            {OPTION_LETTERS[optIdx]}
                          </span>
                          <span className="min-w-0 flex-1 font-label text-[14px] leading-[21px]">
                            {optionText}
                          </span>
                          {isAnswered && isThisCorrect && (
                            <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-400" />
                          )}
                          {isAnswered && isThisSelected && !isThisCorrect && (
                            <XCircle className="mt-0.5 size-4 shrink-0 text-rose-400" />
                          )}
                        </button>
                      )
                    })}
                  </div>

                  {/* Explicação instantânea do Tutor (0 tokens extras) */}
                  {isAnswered && (
                    <motion.div
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.2 }}
                      className="rounded-[12px] border border-[#252d35] bg-[#121a23] p-4"
                    >
                      <p className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-[#e09f4c]">
                        {selectedOption === currentQuestion.correctIndex
                          ? 'Correto!'
                          : 'Explicação do Tutor'}
                      </p>
                      <p className="font-label text-[13px] leading-[20px] text-[#e5e1d8]">
                        {currentQuestion.explanation}
                      </p>
                    </motion.div>
                  )}
                </div>

                {/* Rodapé com botão Próxima / Ver Resultado */}
                <div className="flex w-full shrink-0 flex-col bg-[#10171f]">
                  <div aria-hidden="true" className="h-px w-full bg-[#252d35]" />
                  <div className="px-[20px] py-[16px] sm:px-[32px]">
                    <button
                      type="button"
                      disabled={!isAnswered}
                      onClick={onNextQuestion}
                      className="flex min-h-[48px] w-full items-center justify-center rounded-[10px] border border-black bg-[#e09f4c] px-4 font-label text-[15px] font-semibold text-[#121a23] transition-opacity hover:opacity-95 disabled:opacity-40"
                    >
                      {isLastQuestion ? 'Ver Resultado' : 'Próxima Pergunta'}
                    </button>
                  </div>
                </div>
              </>
            ) : effectiveStatus === 'summary' && quiz ? (
              <>
                <div className="flex min-h-0 w-full flex-1 flex-col gap-5 overflow-y-auto px-[20px] py-[24px] sm:px-[32px]">
                  {/* Placar */}
                  <div className="flex flex-col items-center gap-2 rounded-[14px] border border-[#252d35] bg-[#10171f] px-5 py-6 text-center">
                    <span className="text-xs font-semibold uppercase tracking-[0.16em] text-[#e09f4c]">
                      Revisão concluída
                    </span>
                    <p className="font-section text-[34px] font-bold leading-none text-[#f4f1eb]">
                      {score} / {quiz.questions.length}
                    </p>
                    <p className="font-label text-[13px] text-[#9fa7b5]">
                      {score === quiz.questions.length
                        ? 'Excelente retenção do trecho lido!'
                        : score >= Math.ceil(quiz.questions.length / 2)
                          ? 'Bom progresso! Vale revisar os detalhes abaixo.'
                          : 'Boa prática! Reveja os pontos principais abaixo.'}
                    </p>
                  </div>

                  {/* Lista resumida das questões */}
                  <div className="flex flex-col gap-2.5">
                    {quiz.questions.map((q, idx) => {
                      const userChoice = answers[idx]
                      const isRight = userChoice === q.correctIndex
                      return (
                        <div
                          key={q.id}
                          className="rounded-[12px] border border-[#252d35] bg-[#10171f] p-3.5"
                        >
                          <div className="flex items-start gap-2.5">
                            {isRight ? (
                              <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-400" />
                            ) : (
                              <XCircle className="mt-0.5 size-4 shrink-0 text-rose-400" />
                            )}
                            <div className="min-w-0 flex-1 space-y-1">
                              <p className="font-label text-[13px] font-medium leading-[19px] text-[#f4f1eb]">
                                {idx + 1}. {q.question}
                              </p>
                              {!isRight && (
                                <p className="font-label text-[12px] text-emerald-300/90">
                                  Resposta correta: {q.options[q.correctIndex]}
                                </p>
                              )}
                              <p className="font-label text-[12px] leading-[18px] text-[#9fa7b5]">
                                {q.explanation}
                              </p>
                            </div>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                </div>

                {/* Rodapé do resultado */}
                <div className="flex w-full shrink-0 flex-col bg-[#10171f]">
                  <div aria-hidden="true" className="h-px w-full bg-[#252d35]" />
                  <div className="flex flex-col gap-2.5 px-[20px] py-[16px] sm:px-[32px]">
                    <button
                      type="button"
                      onClick={() => onGenerateQuestions?.(true)}
                      className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-[10px] border border-black bg-[#e09f4c] px-4 font-label text-[15px] font-semibold text-[#121a23] transition-opacity hover:opacity-95"
                    >
                      <RotateCw className="size-4" />
                      <span>Gerar Novas Perguntas</span>
                    </button>
                    <button
                      type="button"
                      onClick={onClose}
                      className="flex min-h-[42px] w-full items-center justify-center rounded-[10px] border border-[#252d35] bg-[#0b1015] px-4 font-label text-[14px] font-medium text-[#f4f1eb] transition-colors hover:bg-[#121a23]"
                    >
                      Voltar à Leitura
                    </button>
                  </div>
                </div>
              </>
            ) : (
              <>
                {/* Boas-vindas / Carregando / Erro */}
                <div className="flex min-h-0 w-full flex-1 flex-col items-center justify-center gap-[24px] overflow-y-auto px-[24px] py-[24px] sm:px-[32px]">
                  <div className="relative size-[136px] shrink-0">
                    <img
                      alt="Ilustração da Auditeca"
                      src={`${ASSET_BASE}/auditeca-illustration.png`}
                      className="pointer-events-none size-full object-contain"
                    />
                  </div>

                  <div className="flex w-full max-w-[390px] flex-col items-center gap-[10px] text-center text-[#f4f1eb]">
                    <h2 className="w-full break-words font-section text-[24px] font-semibold leading-[32px] sm:text-[28px] sm:leading-[36px]">
                      Vamos revisar o capítulo?
                    </h2>
                    <p className="w-full break-words font-label text-[14px] font-normal leading-[22px] not-italic text-[#cfd6e2]">
                      Responda a {questionCount} perguntas sobre o que você acabou de ler.
                    </p>
                  </div>

                  {/* Seletor de capítulo já lido (anti-spoiler) */}
                  {availableChapters && availableChapters.length > 0 && onSelectChapter && (
                    <div className="flex w-full max-w-[390px] flex-col gap-1.5 text-left">
                      <label
                        htmlFor="study-chapter-select"
                        className="font-label text-[11px] font-semibold uppercase tracking-[0.14em] text-[#9fa7b5]"
                      >
                        Foco da revisão
                      </label>
                      <div className="relative">
                        <select
                          id="study-chapter-select"
                          disabled={effectiveStatus === 'loading'}
                          value={selectedChapterId ?? ''}
                          onChange={(e) => onSelectChapter(e.target.value ? e.target.value : null)}
                          className="w-full appearance-none rounded-[10px] border border-[#252d35] bg-[#10171f] py-2.5 pl-3.5 pr-9 font-label text-[13px] font-medium text-[#f4f1eb] outline-none transition-colors hover:border-[#e09f4c]/50 focus:border-[#e09f4c] focus:ring-1 focus:ring-[#e09f4c] disabled:opacity-60"
                        >
                          <option value="" className="bg-[#10171f] text-[#f4f1eb]">
                            Trecho atual
                          </option>
                          {availableChapters.map((ch) => (
                            <option
                              key={ch.id}
                              value={ch.id}
                              className="bg-[#10171f] text-[#f4f1eb]"
                            >
                              {ch.title}
                            </option>
                          ))}
                        </select>
                        <ChevronDown
                          aria-hidden="true"
                          className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-[#e09f4c]"
                        />
                      </div>
                    </div>
                  )}

                  {/* Seletor discreto de 3 a 5 perguntas */}
                  {onSelectQuestionCount && (
                    <div
                      className="flex items-center gap-1.5 rounded-[10px] border border-[#252d35] bg-[#10171f] p-1"
                      role="group"
                      aria-label="Quantidade de perguntas"
                    >
                      {QUESTION_COUNTS.map((count) => {
                        const selected = questionCount === count
                        return (
                          <button
                            key={count}
                            type="button"
                            disabled={effectiveStatus === 'loading'}
                            onClick={() => onSelectQuestionCount(count)}
                            aria-pressed={selected}
                            className={`rounded-[7px] px-3 py-1.5 font-label text-xs font-semibold transition-colors ${
                              selected
                                ? 'bg-[#e09f4c] text-[#121a23]'
                                : 'text-[#9fa7b5] hover:text-[#f4f1eb]'
                            }`}
                          >
                            {count} perguntas
                          </button>
                        )
                      })}
                    </div>
                  )}

                  {effectiveStatus === 'error' && error && (
                    <div className="w-full rounded-[10px] border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-center">
                      <p className="font-label text-[13px] leading-[20px] text-rose-200">
                        {error}
                      </p>
                    </div>
                  )}

                  <button
                    type="button"
                    disabled={effectiveStatus === 'loading'}
                    onClick={() => onGenerateQuestions?.(false)}
                    className="flex min-h-[52px] w-full shrink-0 items-center justify-center rounded-[10px] border border-solid border-black bg-[#e09f4c] px-4 transition-opacity hover:opacity-95 active:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e09f4c]/60 disabled:opacity-60"
                  >
                    <span className="font-label text-[16px] font-semibold leading-[24px] not-italic text-[#121a23] whitespace-nowrap">
                      {effectiveStatus === 'loading'
                        ? 'Gerando Perguntas…'
                        : effectiveStatus === 'error'
                          ? 'Tentar Novamente'
                          : 'Gerar as Perguntas'}
                    </span>
                  </button>
                </div>

                {/* Rodapé da tela inicial */}
                <div className="flex w-full shrink-0 flex-col items-start bg-[#10171f]">
                  <div aria-hidden="true" className="h-px w-full bg-[#252d35]" />
                </div>
              </>
            )}
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  )
}

export default StudyModeSidebar
