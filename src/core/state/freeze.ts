// Frozen state is how tests prove purity: any mutation throws under strict mode. Stops at an
// already-frozen object, so freezing a new state costs only its new parts.
export const deepFreeze = <T>(value: T): T => {
  if (value !== null && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value)
    Object.values(value).forEach(deepFreeze)
  }
  return value
}
