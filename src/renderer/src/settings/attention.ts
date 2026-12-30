const NOTES_HZ = [660, 880] as const;
const NOTE_SECONDS = 0.16;
const LOUDNESS = 0.08;
const ATTACK_SECONDS = 0.015;
/** An exponential ramp cannot reach zero itself. */
const SILENCE = 0.0001;

function chime(): void {
  const audio = new AudioContext();
  const oscillators = NOTES_HZ.map((frequency, index) => {
    const start = audio.currentTime + index * NOTE_SECONDS;
    const end = start + NOTE_SECONDS;
    const volume = new GainNode(audio, { gain: SILENCE });
    volume.gain.setValueAtTime(SILENCE, start);
    volume.gain.exponentialRampToValueAtTime(LOUDNESS, start + ATTACK_SECONDS);
    volume.gain.exponentialRampToValueAtTime(SILENCE, end);
    const oscillator = new OscillatorNode(audio, { type: 'sine', frequency });
    oscillator.connect(volume).connect(audio.destination);
    oscillator.start(start);
    oscillator.stop(end);
    return oscillator;
  });
  // Browsers allow only a few open contexts at a time.
  oscillators.at(-1)?.addEventListener('ended', () => void audio.close());
}

/** A quiet sound, and a flashing taskbar button when the window is not in front. */
export function callAttention(): void {
  window.maptool.flashWindow();
  try {
    chime();
  } catch (error) {
    // A computer may have no sound at all; the flashing still works there.
    console.warn('The signal could not be played', error);
  }
}
