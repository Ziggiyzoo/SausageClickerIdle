export type StorageAdapter = {
  read(key: string): Promise<string | null>
  // An implementation used from a `pagehide` handler must have stored the value before it returns,
  // because that handler cannot await.
  write(key: string, value: string): Promise<void>
  remove(key: string): Promise<void>
}
