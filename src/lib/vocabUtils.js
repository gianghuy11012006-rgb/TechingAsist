export function cleanWordText(raw) {
  return String(raw ?? '')
    .trim()
    .replace(/^(?:\d+[.)]\s+|[-*•–—]+\s+)/, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function isValidVocabWord(raw) {
  const word = String(raw ?? '').trim();
  if (!word || word.length > 120) return false;
  if (/^(?:https?:\/\/|www\.)/i.test(word)) return false;
  if (!/[a-zA-Z\u00C0-\u024F]/.test(word)) return false;
  if (/^[\d\s\p{P}\p{S}]+$/u.test(word)) return false;
  if (/[<>{}|\\]/.test(word)) return false;
  return true;
}

export function extractUniqueWords(rawText) {
  const seen = new Set();
  const words = [];

  for (const part of String(rawText || '').split(/[\n,;]+/)) {
    const cleaned = cleanWordText(part);
    if (!isValidVocabWord(cleaned)) continue;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    words.push(cleaned);
  }

  return words;
}

export function sanitizeVocabItems(items, { requireMeaning = false } = {}) {
  const seenIndex = new Map();
  const result = [];

  for (const item of items || []) {
    const enWord = cleanWordText(item?.en_word);
    if (!isValidVocabWord(enWord)) continue;

    const viMeaning = String(item?.vi_meaning ?? '')
      .trim()
      .replace(/\s+/g, ' ');
    if (requireMeaning && !viMeaning) continue;

    const emoji = String(item?.emoji ?? '').trim() || '📘';
    const pos = String(item?.part_of_speech ?? '').trim() || null;

    const normalized = {
      ...(item?.id ? { id: item.id } : {}),
      ...(item?._uid ? { _uid: item._uid } : {}),
      en_word: enWord,
      vi_meaning: viMeaning,
      emoji,
      part_of_speech: pos,
    };

    const key = enWord.toLowerCase();
    if (seenIndex.has(key)) {
      const existingIdx = seenIndex.get(key);
      if (!result[existingIdx].vi_meaning && viMeaning) {
        result[existingIdx] = normalized;
      }
      continue;
    }

    seenIndex.set(key, result.length);
    result.push(normalized);
  }

  return result;
}

export function chunkArray(items, size) {
  const chunks = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}
