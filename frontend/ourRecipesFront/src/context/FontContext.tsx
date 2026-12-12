'use client'
import { createContext, useContext, useEffect, useState } from 'react'

type FontFamily = 'heebo' | 'alemnew' | 'amit' | 'aviya' | 'omer' | 'savyon' | 'shilo' | 'shir' | 'uriyah';

interface FontContextType {
  currentFont: FontFamily
  setFont: (font: FontFamily) => void
  fonts: Array<{ id: FontFamily; name: string; description: string }>
}

const FontContext = createContext<FontContextType | undefined>(undefined)

const fonts: Array<{ id: FontFamily; name: string; description: string }> = [
  { id: 'heebo', name: 'Heebo', description: 'כתב קריא גם בכותרות' },
  { id: 'alemnew', name: 'אלמנו פלקה', description: 'כתב יד מסורתי' },
  { id: 'amit', name: 'עמית מן', description: 'כתב יד מודרני' },
  { id: 'aviya', name: 'אביה גנות', description: 'כתב יד אלגנטי' },
  { id: 'omer', name: 'עומר וולף', description: 'כתב יד קליל' },
  { id: 'savyon', name: 'סביון חן קיפר', description: 'כתב יד עגול' },
  { id: 'shilo', name: 'שילה ראוכברגר', description: 'כתב יד קלאסי' },
  { id: 'shir', name: 'שיר חנה גורגי', description: 'כתב יד נשי' },
  { id: 'uriyah', name: 'אוריה מש', description: 'כתב יד מסורתי' }
]

export function FontProvider({ children }: { children: React.ReactNode }) {
  const [currentFont, setCurrentFont] = useState<FontFamily>('heebo')

  // Update CSS variable when font changes
  useEffect(() => {
    document.documentElement.style.setProperty(
      '--current-font',
      `var(--font-${currentFont})`
    )
  }, [currentFont])

  const setFont = (font: FontFamily) => {
    setCurrentFont(font)
    document.documentElement.style.setProperty('--recipe-script', 'var(--font-' + font + ')')
    try { localStorage.setItem('preferred-font', font) } catch { /* Session only. */ }
  }

  useEffect(() => {
    try {
      const saved = localStorage.getItem('preferred-font')
      const selected = fonts.find(font => font.id === saved)
      if (selected) {
        setCurrentFont(selected.id)
        document.documentElement.style.setProperty('--recipe-script', 'var(--font-' + selected.id + ')')
      }
    } catch { /* Keep the default when storage is unavailable. */ }
  }, [])

  return (
    <FontContext.Provider value={{ currentFont, setFont, fonts }}>
      {children}
    </FontContext.Provider>
  )
}

export function useFont() {
  const context = useContext(FontContext)
  if (!context) throw new Error('useFont must be used within FontProvider')
  return context
} 