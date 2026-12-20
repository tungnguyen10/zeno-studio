// Remembers the last source folder per filter page in IndexedDB. Only the handle and its permission mode are
// stored, never file names or results. Storage may be unavailable (private mode, blocked): loading then
// returns null and saving/forgetting report false instead of throwing.

export interface RememberedSource { handle: FileSystemDirectoryHandle; mode: 'read' | 'readwrite' }

const DATABASE = 'zeno-local-filter'
const STORE = 'sources'

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1)
    request.onupgradeneeded = () => { request.result.createObjectStore(STORE) }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

async function withStore<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const database = await openDatabase()
  try {
    return await new Promise<T>((resolve, reject) => {
      const request = action(database.transaction(STORE, mode).objectStore(STORE))
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
  } finally { database.close() }
}

function isRememberedSource(value: unknown): value is RememberedSource {
  if (!value || typeof value !== 'object') return false
  const { handle, mode } = value as Partial<RememberedSource>
  return !!handle && handle.kind === 'directory' && (mode === 'read' || mode === 'readwrite')
}

export async function loadRememberedSource(key: string): Promise<RememberedSource | null> {
  try {
    const value = await withStore<unknown>('readonly', store => store.get(key))
    return isRememberedSource(value) ? value : null
  } catch { return null }
}

export async function saveRememberedSource(key: string, value: RememberedSource): Promise<boolean> {
  try { await withStore('readwrite', store => store.put({ handle: value.handle, mode: value.mode }, key)); return true }
  catch { return false }
}

export async function forgetRememberedSource(key: string): Promise<boolean> {
  try { await withStore('readwrite', store => store.delete(key)); return true }
  catch { return false }
}
