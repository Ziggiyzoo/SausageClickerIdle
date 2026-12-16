# Failure-path checklist

Every story spec that touches the core, the runtime, a platform adapter or a subscriber lists
how each item below behaves, and has a test for each that applies. Say "not applicable" with the
reason rather than leaving an item out. This is the first pass the reviewers would otherwise
make (Epic 1 retro F12: every story needed a review commit for failure handling).

- **A subscriber or listener throws.** Is the error reported, and does the action that triggered
  it still count as applied? Do other subscribers still run?
- **A step fails mid-loop.** What happened to earlier ticks, queued events and the carried gap?
  Is the rng rebuilt from the state, and does the loop stop?
- **Stopped, restarted or never started.** What do `dispatch`, a frame or a timer do before
  `start`, after `stop`, and after `stop` then `start`? Is the gap dropped or kept?
- **Bad input.** Non-finite numbers, negative or fractional counts, unknown ids, `null` and
  prototype keys, and a clock that returns NaN or Infinity (ASVS 2.2.1).
- **Time that is not finished.** Does the code behave when `pending` is above 0, or time has not
  moved since the last call?
