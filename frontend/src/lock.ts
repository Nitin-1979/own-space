import { entriesApi, lockableKeys, type Category } from './api'
import { decrypt, encrypt, isLocked } from './crypto'

// Encrypt (lock) or decrypt (unlock) the lockable text fields of every entry
// directly in a category. Used when adding/removing password protection.
export async function reprocessEntries(
  cat: Category,
  key: CryptoKey,
  direction: 'lock' | 'unlock',
) {
  const keys = lockableKeys(cat.fields)
  if (keys.length === 0) return
  const entries = await entriesApi.list(cat.id)
  for (const e of entries) {
    const data = { ...e.data }
    let changed = false
    for (const k of keys) {
      const v = data[k]
      if (direction === 'lock') {
        if (typeof v === 'string' && v && !isLocked(v)) {
          data[k] = await encrypt(v, key)
          changed = true
        }
      } else if (isLocked(v)) {
        data[k] = await decrypt(v, key)
        changed = true
      }
    }
    if (changed) await entriesApi.update(e.id, { data })
  }
}
