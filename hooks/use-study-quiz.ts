'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

export interface StudyQuizQuestion {
  id: string
  question: string
  options: [string, string, string, string]
  correctIndex: 0 | 1 | 2 | 3
  explanation: string
}

export interface StudyQuizData {
  topic: string
  questions: StudyQuizQuestion[]
}

export type StudyQuizStatus = 'idle' | 'loading' | 'quiz' | 'summary' | 'error'
export type StudyQuestionCount = 3 | 4 | 5

export interface GenerateQuizInput {
  readExcerpt: string
  bookTitle?: string | null
  chapter?: string | null
  highlights?: string[] | null
  questionCount?: StudyQuestionCount
}

const MAX_EXCERPT_CHARS = 2400

export function useStudyQuiz() {
  const [status, setStatus] = useState<StudyQuizStatus>('idle')
  const [questionCount, setQuestionCount] = useState<StudyQuestionCount>(3)
  const [quiz, setQuiz] = useState<StudyQuizData | null>(null)
  const [currentIndex, setCurrentIndex] = useState(0)
  const [answers, setAnswers] = useState<Record<number, number>>({})
  const [error, setError] = useState<string | null>(null)
  const abortControllerRef = useRef<AbortController | null>(null)

  const resetQuiz = useCallback(() => {
    abortControllerRef.current?.abort()
    abortControllerRef.current = null
    setStatus('idle')
    setQuiz(null)
    setCurrentIndex(0)
    setAnswers({})
    setError(null)
  }, [])

  const generateQuiz = useCallback(
    async (input: GenerateQuizInput, options?: { skipCache?: boolean }) => {
      const cleanedExcerpt = input.readExcerpt.replace(/\s+/g, ' ').trim()
      if (cleanedExcerpt.length < 80) {
        setError('Leia um pouco mais da página ou capítulo para gerar perguntas sobre o conteúdo.')
        setStatus('error')
        return
      }

      const targetCount = input.questionCount ?? questionCount
      abortControllerRef.current?.abort()
      const controller = new AbortController()
      abortControllerRef.current = controller

      setStatus('loading')
      setError(null)
      setQuiz(null)
      setCurrentIndex(0)
      setAnswers({})

      try {
        const response = await fetch('/api/ai/quiz', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            readExcerpt: cleanedExcerpt.slice(0, MAX_EXCERPT_CHARS),
            questionCount: targetCount,
            bookTitle: input.bookTitle?.slice(0, 200) ?? null,
            chapter: input.chapter?.slice(0, 200) ?? null,
            highlights: input.highlights?.slice(0, 3) ?? null,
            skipCache: Boolean(options?.skipCache),
          }),
          signal: controller.signal,
        })

        const payload = (await response.json().catch(() => ({}))) as {
          quiz?: StudyQuizData
          error?: string
        }

        if (!response.ok || !payload.quiz || payload.quiz.questions.length === 0) {
          throw new Error(
            payload.error || 'Não foi possível gerar as perguntas agora. Tente novamente.'
          )
        }

        setQuiz(payload.quiz)
        setStatus('quiz')
      } catch (err: unknown) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return
        }
        const message =
          err instanceof Error ? err.message : 'Erro ao conectar com o Tutor de IA.'
        setError(message)
        setStatus('error')
      }
    },
    [questionCount]
  )

  const selectAnswer = useCallback(
    (optionIndex: number) => {
      if (status !== 'quiz' || !quiz) return
      setAnswers((prev) => {
        if (prev[currentIndex] !== undefined) return prev
        return { ...prev, [currentIndex]: optionIndex }
      })
    },
    [currentIndex, quiz, status]
  )

  const nextQuestion = useCallback(() => {
    if (!quiz) return
    if (currentIndex + 1 < quiz.questions.length) {
      setCurrentIndex((prev) => prev + 1)
    } else {
      setStatus('summary')
    }
  }, [currentIndex, quiz])

  const score = useMemo(() => {
    if (!quiz) return 0
    return quiz.questions.reduce((acc, q, idx) => {
      return acc + (answers[idx] === q.correctIndex ? 1 : 0)
    }, 0)
  }, [answers, quiz])

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort()
    }
  }, [])

  return {
    status,
    isGenerating: status === 'loading',
    questionCount,
    setQuestionCount,
    quiz,
    currentIndex,
    answers,
    score,
    error,
    generateQuiz,
    selectAnswer,
    nextQuestion,
    resetQuiz,
  }
}
