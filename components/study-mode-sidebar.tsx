'use client'

import { useEffect } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { X } from 'lucide-react'

export interface StudyModeSidebarProps {
  open: boolean
  onClose: () => void
  onGenerateQuestions?: () => void
  isGenerating?: boolean
}

const ASSET_BASE = '/icons/study-mode'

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
                <p className="w-full break-words font-label text-[13px] font-medium leading-[20px]">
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

            {/* Boas-vindas à verificação */}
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
                <p className="w-full break-words font-label text-[14px] font-normal leading-[22px] not-italic">
                  Responda a 3 perguntas sobre o que você acabou de ler.
                </p>
              </div>

              <button
                type="button"
                disabled={isGenerating}
                onClick={onGenerateQuestions}
                className="flex min-h-[52px] w-full shrink-0 items-center justify-center rounded-[10px] border border-solid border-black bg-[#e09f4c] px-4 transition-opacity hover:opacity-95 active:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e09f4c]/60 disabled:opacity-60"
              >
                <span className="font-label text-[16px] font-semibold leading-[24px] not-italic text-[#121a23] whitespace-nowrap">
                  {isGenerating ? 'Gerando Perguntas…' : 'Gerar as Perguntas'}
                </span>
              </button>
            </div>

            {/* Rodapé da tela inicial */}
            <div className="flex w-full shrink-0 flex-col items-start bg-[#10171f]">
              <div aria-hidden="true" className="h-px w-full bg-[#252d35]" />
            </div>
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  )
}

export default StudyModeSidebar
