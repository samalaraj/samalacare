// Pictures for routine items and choices. Emoji work offline on every phone and browser.
// Each picture also has the words people use for it, so speech can be matched to it.

export type IconKey =
  | 'wake' | 'brush' | 'breakfast' | 'lunch' | 'dinner' | 'snack' | 'food' | 'bath' | 'dress'
  | 'car' | 'centre' | 'therapy' | 'home' | 'walk' | 'play' | 'music' | 'tv' | 'bed' | 'rest'
  | 'star' | 'gift' | 'help' | 'calm' | 'train' | 'draw' | 'talk' | 'hard';

export const ICONS: Record<IconKey, string> = {
  wake: '☀️', brush: '🪥', breakfast: '🍳', lunch: '🍱', dinner: '🍛', snack: '🍪', food: '🍽️',
  bath: '🛁', dress: '👕', car: '🚗', centre: '🏫', therapy: '🤸', home: '🏠', walk: '🚶',
  play: '🧩', music: '🎵', tv: '📺', bed: '🛏️', rest: '😌', star: '⭐', gift: '🎁', help: '🙋',
  calm: '🌿', train: '🚆', draw: '🖍️', talk: '💬', hard: '🌧️',
};

export const iconFor = (key?: string | null) => ICONS[(key as IconKey) ?? 'star'] ?? ICONS.star;

/** Words that point to each activity. Order matters: more specific first. */
export const ACTIVITY_WORDS: Array<{ icon: IconKey; label: string; plan?: string; words: RegExp; half?: 'am' | 'pm' }> = [
  { icon: 'wake', label: 'Woke up', plan: 'Wake up', words: /\b(wake|wakes|woke|waking|got up|gets up|get up|getting up|is up|was up|up at|^up)\b/i, half: 'am' },
  { icon: 'brush', label: 'Brushed teeth', plan: 'Brush teeth', words: /\b(brush\w*|teeth)\b/i, half: 'am' },
  { icon: 'breakfast', label: 'Breakfast', words: /\bbreakfast\b/i, half: 'am' },
  { icon: 'lunch', label: 'Lunch', words: /\blunch\b/i },
  { icon: 'dinner', label: 'Dinner', words: /\b(dinner|supper)\b/i, half: 'pm' },
  { icon: 'snack', label: 'Snack', words: /\b(snack|tea time|evening tea)\b/i },
  { icon: 'bath', label: 'Bath', words: /\b(bath\w*|shower\w*)\b/i },
  { icon: 'dress', label: 'Got dressed', plan: 'Get dressed', words: /\b(dress\w*|clothes|changed)\b/i },
  { icon: 'therapy', label: 'Therapy', words: /\b(therapy|ot|speech therapy|session|physio)\b/i },
  { icon: 'centre', label: 'Day centre', words: /\b(day ?cent(re|er)|cent(re|er)|school|class|college)\b/i },
  { icon: 'car', label: 'Car ride', words: /\b(car|drive|drove|bus|van|ride|cab|auto|trip)\b/i },
  { icon: 'home', label: 'Home', words: /\b(home|back home|came back)\b/i },
  { icon: 'walk', label: 'Walk', words: /\b(walk\w*)\b/i },
  { icon: 'music', label: 'Music', words: /\b(music|song\w*|sang|singing)\b/i },
  { icon: 'tv', label: 'TV and videos', words: /\b(tv|television|video\w*|youtube)\b/i },
  { icon: 'play', label: 'Play', words: /\b(play\w*|puzzle\w*|game\w*)\b/i },
  { icon: 'rest', label: 'Rest', words: /\b(rest\w*|nap\w*)\b/i },
  { icon: 'bed', label: 'Bed', words: /\b(bed|bedtime|sleep\w*|slept)\b/i, half: 'pm' },
  { icon: 'food', label: 'Ate', plan: 'Meal', words: /\b(ate|eat\w*|meal|food)\b/i },
];

export const HARD_WORDS = /\b(meltdown|melt down|upset|cried|crying|cry|scream\w*|shout\w*|hit\w*|bit(?:es|ten)?|angry|tantrum|hard time|hard moment|difficult|anxious|scared|panic\w*|overwhelm\w*|aggressive|threw)\b/i;
export const CALM_WORDS = /\b(calm|happy|good mood|smil\w*|relaxed|settled|fine|well)\b/i;
