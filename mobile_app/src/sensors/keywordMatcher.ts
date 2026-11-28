/**
 * Pure TypeScript voice keyword matcher for on-device speech recognition.
 * Normalizes Spanish accents/diacritics and punctuation before matching.
 */

export function normalizeTranscript(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function matchVoiceKeyword(
  transcript: string,
  keywords: readonly string[]
): string | null {
  const normalizedTranscript = normalizeTranscript(transcript);
  if (!normalizedTranscript || keywords.length === 0) {
    return null;
  }

  const paddedTranscript = ` ${normalizedTranscript} `;

  for (const keyword of keywords) {
    const normalizedKeyword = normalizeTranscript(keyword);
    if (!normalizedKeyword) {
      continue;
    }
    if (paddedTranscript.includes(` ${normalizedKeyword} `)) {
      return keyword;
    }
  }

  return null;
}
