// The throttle `npm run perf` applies (architecture 7.4: desktop Chromium as a proxy for the reference phone, which is
// stricter than the 4G target).
//
// "Slow 4G" is the Chrome DevTools preset, `Slow4GConditions` in devtools-frontend front_end/core/sdk/NetworkManager.ts (the
// preset was called "Fast 3G" before May 2024): 1.6 Mbps down and 0.75 Mbps up, each at 90% as DevTools applies it, over a
// 150 ms round trip with the 3.75 multiplier DevTools uses for latency. CDP's `Network.emulateNetworkConditions` takes bytes
// per second and milliseconds.
export const SLOW_4G = {
  offline: false,
  latency: 150 * 3.75,
  downloadThroughput: (1.6 * 1000 * 1000 * 0.9) / 8,
  uploadThroughput: (750 * 1000 * 0.9) / 8,
} as const

// CDP `Emulation.setCPUThrottlingRate`: 4 is the DevTools "4x slowdown" and the architecture's figure.
export const CPU_THROTTLE_RATE = 4
