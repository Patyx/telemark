/**
 * Training mode: a request that the next training jump starts as the last one did (the same wind and gusts),
 * set by the W key just before it starts the jump again and taken by the start of that jump.
 */
let requested = false;

export function requestSameWind(): void {
  requested = true;
}

/** Whether the next jump is to repeat the last one's start; the request is used up either way. */
export function takeSameWind(): boolean {
  const was = requested;
  requested = false;
  return was;
}
