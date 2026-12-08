/**
 * Training mode: the takeoff beeps, a short tone made on the spot. The context is created at the first beep (the
 * player has pressed and clicked by then, so the browser lets it sound); where there is no audio it stays silent.
 */
let context: AudioContext | null = null;

export function beep(frequencyHz: number, durationS = 0.06): void {
  try {
    if (!("AudioContext" in globalThis)) return;
    context ??= new AudioContext();
    const c = context;
    if (c.state === "suspended") void c.resume();
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.frequency.value = frequencyHz;
    gain.gain.setValueAtTime(0.18, c.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, c.currentTime + durationS);
    osc.connect(gain).connect(c.destination);
    osc.start();
    osc.stop(c.currentTime + durationS);
  } catch {
    // No sound then.
  }
}
