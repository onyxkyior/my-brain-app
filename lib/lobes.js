// The 7 lobes of Alter's brain. Each note is placed in one lobe by folder, tags and words.
export const LOBES = ['Career', 'School', 'Ventures', 'Ideas', 'Money', 'Creative', 'Me'];

const RULES = [
  ['Me', (n) => n.folder === '03 Brain' || n.tags.includes('memory') || /about me|how my brain|goals|now|model router|brief/i.test(n.title)],
  ['School', (n) => /school|class|study|quiz|flashcard|professor|msba|cox|exam|syllabus|assignment|essay|lecture/i.test(n.title + ' ' + n.tags.join(' ') + ' ' + n.path)],
  ['Career', (n) => n.folder === '06 Wins' || /career|job|resume|interview|hegi|linkedin|portfolio|recruit|internship|usajobs|cover letter/i.test(n.title + ' ' + n.tags.join(' ') + ' ' + n.path)],
  ['Ventures', (n) => /star care|violet stays|studio onyx|airbnb|llc|client|business|venture|nonprofit|restoration house/i.test(n.title + ' ' + n.tags.join(' ') + ' ' + n.text.slice(0, 300))],
  ['Money', (n) => n.tags.includes('sales') || /money|income|budget|invest|trading|vending|turo|side-income|revenue|price|salary|rent/i.test(n.title + ' ' + n.tags.join(' '))],
  ['Creative', (n) => n.tags.includes('content') || /creative|poetry|poem|art|paint|photo|design|substack|writing|music|tiktok|video|anime|tarot/i.test(n.title + ' ' + n.tags.join(' '))],
];

export function lobeOf(n) {
  const note = { title: '', tags: [], path: '', text: '', folder: '', ...n };
  for (const [lobe, test] of RULES) if (test(note)) return lobe;
  return 'Ideas';
}
