// Pidgin and ward slang -> clinical English, using the doctor's own glossary.
// Deterministic on purpose: the same words always give the same result, and every
// replacement can be shown to the doctor ("heard" -> "understood").
const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const key = (s) => s.toLowerCase().replace(/[\s-]+/g, ' ').trim();
// Abbreviations such as "IVF" only match in capitals, so "ivf" inside speech is left alone.
const isAbbreviation = (term) => term === term.toUpperCase() && /[A-Z]/.test(term);

function buildMatcher(terms) {
  const usable = terms.filter((t) => t.local_term.trim() && t.clinical_equivalent.trim());
  if (usable.length === 0) return null;
  const byKey = new Map(usable.map((t) => [key(t.local_term), t]));
  const alternatives = [...byKey.keys()]
    .sort((a, b) => b.length - a.length) // longest first: "belle dey pain" before "belle"
    .map((k) => k.split(' ').map(escapeRegex).join('[\\s-]+'));
  const regex = new RegExp(`(?<![\\p{L}\\p{N}])(?:${alternatives.join('|')})(?![\\p{L}\\p{N}])`, 'giu');
  return { regex, byKey };
}

function normalize(terms, text) {
  const matcher = buildMatcher(terms);
  if (!matcher) return { text, replaced: [] };
  const replaced = new Map();
  const output = text.replace(matcher.regex, (match) => {
    const term = matcher.byKey.get(key(match));
    if (!term) return match;
    if (isAbbreviation(term.local_term) && match !== match.toUpperCase()) return match;
    replaced.set(key(match), { heard: match, understood: term.clinical_equivalent, confidence: term.confidence });
    return term.clinical_equivalent;
  });
  return { text: output, replaced: [...replaced.values()] };
}

module.exports = { normalize };
