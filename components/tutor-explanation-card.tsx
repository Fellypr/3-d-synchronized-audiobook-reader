'use client'

import { useMemo } from 'react'
import { cn } from '@/lib/utils'

export interface TutorBulletItem {
  label?: string
  text: string
}

export interface TutorExplanationData {
  headline?: string
  intro?: string
  bullets?: TutorBulletItem[]
  conclusion?: string
}

export interface TutorExplanationCardProps {
  title?: string
  data?: TutorExplanationData | null
  /** Fallback para texto simples/markdown retornado pela IA */
  rawText?: string | null
  error?: string | null
  onRetry?: () => void
  onClose?: () => void
  className?: string
}

const ICON_BASE_PATH = '/icons/ai-options-bar'

function TutorHeaderIcon() {
  return (
    <span
      className="bg-[#0b1015] flex items-center justify-center overflow-clip relative rounded-[8px] shrink-0 size-[30px]"
      aria-hidden="true"
    >
      <span className="relative shrink-0 size-[15px]">
        <span className="absolute left-0 top-0 overflow-clip size-[15px]">
          <span className="absolute inset-[12.5%_12.5%_10.42%_12.5%]">
            <span className="absolute inset-[-4.86%_-5%]">
              <img
                alt=""
                className="block max-w-none size-full"
                src={`${ICON_BASE_PATH}/message-bubble.svg`}
              />
            </span>
          </span>
          <span className="absolute inset-[27.08%_32.3%_37.5%_32.29%]">
            <span className="absolute inset-[-10.59%]">
              <img
                alt=""
                className="block max-w-none size-full"
                src={`${ICON_BASE_PATH}/tutor-explanation-star.svg`}
              />
            </span>
          </span>
        </span>
      </span>
    </span>
  )
}

function CloseCrossIcon() {
  return (
    <span className="relative block h-[12px] w-[11.4px]" aria-hidden="true">
      <span className="absolute flex h-[12px] w-[11.4px] items-center justify-center left-0 top-0">
        <span className="flex-none rotate-[43.15deg]">
          <span className="block bg-[#e30000] h-[14.2px] w-[2.1px]" />
        </span>
      </span>
      <span className="absolute flex h-[12px] w-[11.4px] items-center justify-center left-0 top-0">
        <span className="flex-none rotate-[-42.92deg]">
          <span className="block bg-[#e30000] h-[14.2px] w-[2.1px]" />
        </span>
      </span>
    </span>
  )
}

function stripMarkdownBold(value: string): string {
  return value.replace(/\*\*(.+?)\*\*/g, '$1').trim()
}

function parseBulletLine(line: string): TutorBulletItem {
  const cleaned = line.replace(/^[-•*]\s+/, '').trim()
  const boldPrefixMatch = cleaned.match(/^\*\*(.+?)\*\*:?\s*(.*)$/)
  if (boldPrefixMatch) {
    return {
      label: boldPrefixMatch[1].replace(/:$/, '').trim(),
      text: stripMarkdownBold(boldPrefixMatch[2]),
    }
  }
  const colonIdx = cleaned.indexOf(':')
  if (colonIdx > 0 && colonIdx <= 48) {
    return {
      label: stripMarkdownBold(cleaned.slice(0, colonIdx)),
      text: stripMarkdownBold(cleaned.slice(colonIdx + 1)),
    }
  }
  return { text: stripMarkdownBold(cleaned) }
}

function parseRawTextToTutorData(rawText: string): TutorExplanationData {
  const lines = rawText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)

  if (lines.length === 0) return {}

  const bullets: TutorBulletItem[] = []
  const paragraphsBeforeBullets: string[] = []
  const paragraphsAfterBullets: string[] = []

  for (const line of lines) {
    if (/^[-•*]\s+/.test(line)) {
      bullets.push(parseBulletLine(line))
    } else if (bullets.length === 0) {
      paragraphsBeforeBullets.push(stripMarkdownBold(line))
    } else {
      paragraphsAfterBullets.push(stripMarkdownBold(line))
    }
  }

  if (bullets.length > 0) {
    const [headline, ...restBefore] = paragraphsBeforeBullets
    return {
      headline,
      intro: restBefore.length > 0 ? restBefore.join(' ') : undefined,
      bullets,
      conclusion:
        paragraphsAfterBullets.length > 0 ? paragraphsAfterBullets.join(' ') : undefined,
    }
  }

  if (paragraphsBeforeBullets.length === 1) {
    return { intro: paragraphsBeforeBullets[0] }
  }

  if (paragraphsBeforeBullets.length === 2) {
    return {
      headline: paragraphsBeforeBullets[0],
      conclusion: paragraphsBeforeBullets[1],
    }
  }

  return {
    headline: paragraphsBeforeBullets[0],
    intro: paragraphsBeforeBullets.slice(1, -1).join(' '),
    conclusion: paragraphsBeforeBullets[paragraphsBeforeBullets.length - 1],
  }
}

export function TutorExplanationCard({
  title = 'Explicação do Tutor',
  data,
  rawText,
  error,
  onRetry,
  onClose,
  className,
}: TutorExplanationCardProps) {
  const resolved = useMemo<TutorExplanationData>(() => {
    if (data) return data
    if (rawText) return parseRawTextToTutorData(rawText)
    return {}
  }, [data, rawText])

  const hasMainBody = Boolean(
    resolved.headline || resolved.intro || (resolved.bullets && resolved.bullets.length > 0)
  )

  return (
    <section
      aria-label={title}
      className={cn(
        'relative flex w-full max-w-[340px] max-h-[min(68vh,400px)] flex-col items-start gap-[10px] sm:gap-[12px]',
        'overflow-y-auto rounded-[14px] border border-solid border-[#252d35] bg-[#10171f]',
        'p-[14px] sm:p-[16px] shadow-[0_12px_32px_rgba(11,16,21,0.55)]',
        className
      )}
    >
      {onClose && (
        <button
          type="button"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={onClose}
          aria-label="Fechar explicação do tutor"
          title="Fechar"
          className="absolute right-[10px] top-[10px] flex size-7 items-center justify-center rounded-[7px] transition-opacity hover:opacity-80 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#e09f4c]"
        >
          <CloseCrossIcon />
        </button>
      )}

      {/* Cabeçalho do tutor */}
      <div className="flex w-full shrink-0 items-center gap-[9px] pr-7">
        <TutorHeaderIcon />
        <h2 className="min-w-0 flex-1 break-words font-section font-semibold text-[17px] leading-[22px] sm:text-[19px] sm:leading-[24px] text-[#f4f1eb]">
          {title}
        </h2>
      </div>

      {error ? (
        <div className="flex w-full flex-col items-start gap-[10px] rounded-[9px] bg-[#121a23] px-[12px] py-[10px]">
          <p className="font-label text-[13px] font-normal leading-[19px] text-[#f4f1eb] break-words">
            {error}
          </p>
          {onRetry && (
            <button
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={onRetry}
              className="rounded-[7px] border border-[#252d35] bg-[#10171f] px-2.5 py-1 font-label text-[12px] font-medium leading-[18px] text-[#e09f4c] transition-colors hover:bg-[#0b1015] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#e09f4c]"
            >
              Tentar novamente
            </button>
          )}
        </div>
      ) : (
        <>
          {hasMainBody && (
            <div className="flex w-full shrink-0 flex-col items-start gap-[8px] break-words font-label not-italic">
              {resolved.headline && (
                <p className="w-full text-[14px] font-semibold leading-[20px] text-[#f4f1eb]">
                  {resolved.headline}
                </p>
              )}

              {resolved.intro && (
                <p className="w-full text-[13px] font-normal leading-[19px] text-[#f4f1eb]">
                  {resolved.intro}
                </p>
              )}

              {resolved.bullets && resolved.bullets.length > 0 && (
                <ul className="flex w-full flex-col items-start gap-[4px]">
                  {resolved.bullets.map((item, idx) => (
                    <li
                      key={`${item.label ?? 'item'}-${idx}`}
                      className="flex w-full items-start gap-[8px]"
                    >
                      <span
                        aria-hidden="true"
                        className="shrink-0 text-[13px] font-normal leading-[19px] text-[#e09f4c]"
                      >
                        •
                      </span>
                      <p className="min-w-0 flex-1 text-[13px] font-normal leading-[19px] text-[#f4f1eb]">
                        {item.label ? (
                          <>
                            <span className="font-semibold">{item.label}:</span>{' '}
                            <span>{item.text}</span>
                          </>
                        ) : (
                          item.text
                        )}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {resolved.conclusion && (
            <div className="flex w-full shrink-0 items-start rounded-[9px] bg-[#121a23] px-[12px] py-[9px]">
              <p className="min-w-0 flex-1 break-words font-label text-[12.5px] font-normal leading-[18px] text-[#f4f1eb]">
                {resolved.conclusion}
              </p>
            </div>
          )}
        </>
      )}
    </section>
  )
}

export default TutorExplanationCard
