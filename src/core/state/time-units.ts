// A leaf module: the config schema needs the hour too, and the state files import the config, so the constants cannot
// live beside the Franchise tree without an import cycle.
export const SECONDS_PER_MINUTE = 60
export const SECONDS_PER_HOUR = SECONDS_PER_MINUTE * 60
