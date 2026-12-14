export type AdResult = 'rewarded' | 'dismissed' | 'failed'

export type AdProvider = {
  isAvailable(): boolean
  showRewarded(): Promise<AdResult>
}
