/** Liest einen Text vor; ein zweiter Aufruf stoppt. `false`, wenn der Browser es nicht kann. */
export function toggleSpeech(text: string): boolean {
  const synth = window.speechSynthesis;
  if (!synth) return false;
  if (synth.speaking) {
    synth.cancel();
    return true;
  }
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = "de-DE";
  synth.speak(utterance);
  return true;
}
