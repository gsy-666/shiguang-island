// A small bell made in the existing audio context: no extra download or audio owner.
const NOTES = Object.freeze([587.33, 659.25, 739.99, 880, 987.77, 1174.66]);
const MAX_VOICES = 16;

export class ConstellationSound {
 constructor(game) { this.game = game; this.voices = new Set(); this.events = []; }

 play(count, completed = false) {
  const g = this.game, audio = g.app?.audio, ctx = audio?.ctx, music = g.music;
  const volume = Number(music?.volume);
  if (!Number.isInteger(count) || count < 1 || count > NOTES.length || !ctx || ctx.state !== 'running'
   || g.owner !== 'constellation' || g.orientationSuspended || globalThis.document?.hidden
   || audio.muted || music?.muted || music?.paused || music?.gamePaused || !Number.isFinite(volume) || volume <= 0) return false;

  const finish = completed === true && count === NOTES.length;
  const now = ctx.currentTime + .006, level = Math.min(1, volume), frequency = NOTES[count - 1];
  const notes = [
   { frequency, start: now, duration: .92, amplitude: .024 },
   { frequency: frequency * 2.003, start: now, duration: .29, amplitude: .006 },
  ];
  if (finish) {
   // An unhurried D major arpeggio, its last three notes gently overlapping.
   [NOTES[0], NOTES[2], NOTES[3], NOTES[5]].forEach((hz, index) => notes.push({
    frequency: hz, start: now + .16 + index * .18, duration: 1.25, amplitude: .017,
   }));
  }
  if (this.voices.size + notes.length > MAX_VOICES) return false;

  const created = [];
  try {
   for (const note of notes) {
    // Register nodes as soon as they exist so even partial browser failures clean up.
    const voice = { oscillator: null, gain: null };
    created.push(voice); this.voices.add(voice);
    voice.oscillator = ctx.createOscillator(); voice.gain = ctx.createGain();
    const { oscillator, gain } = voice;
    oscillator.type = 'sine';
    oscillator.frequency.setValueAtTime(note.frequency, note.start);
    gain.gain.setValueAtTime(0, note.start);
    gain.gain.linearRampToValueAtTime(note.amplitude * level, note.start + .012);
    gain.gain.exponentialRampToValueAtTime(.0001 * level, note.start + note.duration);
    gain.gain.linearRampToValueAtTime(0, note.start + note.duration + .025);
    oscillator.connect(gain); gain.connect(audio.limiter || ctx.destination);
    oscillator.onended = () => this.release(voice);
    oscillator.start(note.start); oscillator.stop(note.start + note.duration + .04);
   }
  } catch {
   for (const voice of created) this.release(voice, true);
   return false;
  }
  this.events.push({ count, completed: finish, time: now, voices: notes.length });
  if (this.events.length > 12) this.events.shift();
  return true;
 }

 release(voice, cancel = false) {
  // Disconnect immediately when cancelling, including notes scheduled in the future.
  if (voice.oscillator) {
   voice.oscillator.onended = null;
   if (cancel) { try { voice.oscillator.stop(); } catch {} }
   try { voice.oscillator.disconnect(); } catch {}
  }
  try { voice.gain?.disconnect(); } catch {}
  this.voices.delete(voice);
 }

 stop() { for (const voice of [...this.voices]) this.release(voice, true); }
 diagnostics() { return { activeVoices: this.voices.size, events: this.events.slice(-8) }; }
}
