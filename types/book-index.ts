import type { BookmarkItem } from './bookmark'

export interface BookMapChapter {
  id: string
  title: string
  wordIndex: number
  endWordIndex: number
  startTime: number
  page?: number | null
  source?: 'outline' | 'heading'
}

export interface BookIndexItem {
  id: string
  title: string
  pageNumber: number // 1-based page number
  wordIndex?: number
  startTime?: number
  items?: BookIndexItem[]
}

export interface BookOutlineResult {
  items: BookIndexItem[]
  hasOutline: boolean
}

export interface BookIndexSidebarProps {
  isOpen: boolean
  onClose: () => void
  items: BookIndexItem[]
  currentPage: number // 1-based current page
  currentSpreadPage?: number // 1-based current spread end page
  activeWordIndex?: number
  totalPages: number
  onSelectPage: (pageNumber: number, wordIndex?: number) => void
  onSelectChapterItem?: (item: BookIndexItem) => void
  bookmarks?: BookmarkItem[]
  onSelectBookmark?: (bookmark: BookmarkItem) => void
  onDeleteBookmark?: (id: string) => Promise<void> | void
  isDeletingBookmarkId?: string | null
}
