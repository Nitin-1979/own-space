import { createContext, useCallback, useContext, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { deriveKey, verifyKey } from '../crypto'
import type { Category } from '../api'

// Holds derived AES keys for categories the user has unlocked THIS SESSION.
// Nothing here is persisted — a page refresh re-locks everything.
interface KeyVault {
  isUnlocked: (categoryId: number) => boolean
  getKey: (categoryId: number) => CryptoKey | undefined
  // Try to unlock a category with a password. Returns true on success.
  unlock: (category: Category, password: string) => Promise<boolean>
  lock: (categoryId: number) => void
  lockAll: () => void
  // bumps on any change so consumers re-render
  version: number
}

const Ctx = createContext<KeyVault | null>(null)

export function KeyVaultProvider({ children }: { children: ReactNode }) {
  const [keys] = useState<Map<number, CryptoKey>>(() => new Map())
  const [version, setVersion] = useState(0)
  const bump = useCallback(() => setVersion((v) => v + 1), [])

  const isUnlocked = useCallback((id: number) => keys.has(id), [keys])
  const getKey = useCallback((id: number) => keys.get(id), [keys])

  const unlock = useCallback(
    async (category: Category, password: string) => {
      if (!category.encrypted || !category.kdf_salt || !category.key_check) {
        return false
      }
      const key = await deriveKey(password, category.kdf_salt)
      const ok = await verifyKey(key, category.key_check)
      if (ok) {
        keys.set(category.id, key)
        bump()
      }
      return ok
    },
    [keys, bump],
  )

  const lock = useCallback(
    (id: number) => {
      keys.delete(id)
      bump()
    },
    [keys, bump],
  )

  const lockAll = useCallback(() => {
    keys.clear()
    bump()
  }, [keys, bump])

  const value = useMemo(
    () => ({ isUnlocked, getKey, unlock, lock, lockAll, version }),
    [isUnlocked, getKey, unlock, lock, lockAll, version],
  )

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useKeyVault(): KeyVault {
  const ctx = useContext(Ctx)
  if (!ctx) throw new Error('useKeyVault must be used within KeyVaultProvider')
  return ctx
}
