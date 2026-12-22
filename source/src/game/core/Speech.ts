import { settings } from './Settings';

export type SpeechSource = 'chat' | 'menu' | 'preview';

/** Speak short UI/game text with the browser's built-in speech engine when the player enables it. */
export function speakText(text: string, source: SpeechSource = 'preview'): boolean {
  if (!settings.value.narrator || typeof window === 'undefined' || !('speechSynthesis' in window) || !('SpeechSynthesisUtterance' in window)) return false;
  const clean = text.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
  if (!clean) return false;
  try {
    const utterance = new SpeechSynthesisUtterance(clean.slice(0, 500));
    utterance.rate = settings.value.narratorSpeed;
    utterance.volume = settings.value.speechVolume;
    utterance.lang = settings.value.language;
    // Focus narration should replace a stale menu label; chat is left queued so incoming lines
    // are not silently lost. The user can disable narration at any time in Accessibility.
    if (source === 'menu' || source === 'preview') window.speechSynthesis.cancel();
    window.speechSynthesis.speak(utterance);
    return true;
  } catch {
    return false;
  }
}

export function speechSupported(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window;
}
