/**
 * Who's talking, and a channel for the characters the store's scenes run (Bob, Madame Poussière, the inchworm, SAM when
 * she's in the back) to speak through the HUD's speech bubble, bottom center, like SAM does on the sales floor.
 * Scenes emit; the store UI listens and shows the line with that speaker's portrait and name.
 */
export type Speaker = 'sam' | 'bob' | 'madame' | 'worm';

export interface SpeakerLook {
  name: string;
  portrait: string;
  /** Name tag color. */
  tag: string;
  /** Behind the portrait while it loads. */
  bg: string;
}

const base = import.meta.env.BASE_URL;
export const SPEAKERS: Record<Speaker, SpeakerLook> = {
  sam: { name: 'SAM', portrait: `${base}textures/sam-portrait.png`, tag: 'bg-unplayed-pink', bg: '#2b4a47' },
  bob: { name: 'BOB', portrait: `${base}textures/bob-portrait.png`, tag: 'bg-[#5b8cff]', bg: '#2a3346' },
  madame: { name: 'MADAME', portrait: `${base}textures/madame-portrait.png`, tag: 'bg-[#ffd866]', bg: '#4a111c' },
  worm: { name: 'WORM', portrait: `${base}textures/worm-portrait.png`, tag: 'bg-[#a3f7bf]', bg: '#2b3a52' },
};

type Listener = (lines: string[], who: Speaker) => void;
const listeners = new Set<Listener>();

/** A scene's character says something: shown in the HUD bubble. */
export function speak(lines: string[], who: Speaker) {
  listeners.forEach((l) => l(lines, who));
}

/** The store UI listens; returns the unsubscribe. */
export function onSpeech(l: Listener): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}
