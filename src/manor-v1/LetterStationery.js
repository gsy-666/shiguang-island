const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));

// Keep the author's wording and line breaks; only give the sign-off its own place.
export function letterParagraphs(text) {
 return String(text ?? '').trim().split(/\n\s*\n/).filter(Boolean).map(paragraph =>
  `<p${/^\s*[—－-]{2}/.test(paragraph) ? ' class="letter-signature"' : ''}>${escape(paragraph).replace(/\n/g,'<br>')}</p>`
 ).join('');
}

const crest = `<svg class="letter-crest" viewBox="0 0 180 70" fill="none" aria-hidden="true"><path d="M4 35h42m88 0h42M45 35l8-4-3 4 3 4-8-4m90 0-8-4 3 4-3 4 8-4"/><path d="M81 13a22 22 0 1 0 17 38A25 25 0 0 1 81 13Z"/><circle cx="105" cy="29" r="10"/><path d="M105 11V7m0 44v-4m18-18h4m-44 0h4m5-13-3-3m29 29 3 3m-3-29 3-3M92 42l-3 3"/><path d="m88 60 2-3 2 3-2 3Z"/></svg>`;
const corners = `<svg class="letter-corner" viewBox="0 0 100 100" fill="none" aria-hidden="true"><path d="M8 94V8h86M16 76V16h60M8 42c20 0 34-14 34-34M16 54c22 0 38-16 38-38M16 35c4-11 13-15 19-19-4 9-10 16-19 19Z"/><path d="m8 69 5 6-5 6-5-6Zm61-61 6 5 6-5-6-5Z"/></svg>`;

export function letterDocument({eyebrow, title, body, actions, footnote='',variant='letter',closeAction='close'}) {
 return `<div class="letter-toolbar"><span>拾光岛 <i>·</i> 私人藏信</span><button class="letter-dismiss" data-action="${escape(closeAction)}" aria-label="合上信笺"><svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="m7 7 10 10M17 7 7 17"/></svg></button></div><div class="letter-scroll" tabindex="0" role="region" aria-label="信笺正文"><article class="letter-sheet letter-sheet--${escape(variant)}"><div class="letter-ornaments" aria-hidden="true">${corners.repeat(4)}</div><div class="letter-heading">${crest}<small>${escape(eyebrow)}</small><h2>${escape(title)}</h2><span class="letter-dedication">给小太阳</span></div><div class="letter-prose">${body}</div><div class="letter-colophon" aria-hidden="true"><span></span><svg viewBox="0 0 40 40" fill="none"><path d="M23 7a14 14 0 1 0 9 23A17 17 0 0 1 23 7Z"/><path d="m27 11 1.5 3.5L32 16l-3.5 1.5L27 21l-1.5-3.5L22 16l3.5-1.5Z"/></svg><span></span></div>${footnote?`<p class="letter-footnote">${escape(footnote)}</p>`:''}</article></div><div class="letter-actions">${actions}</div>`;
}
