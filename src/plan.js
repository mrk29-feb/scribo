// Turn findings + the author's decisions into edit and comment operations.
// decisions: Map(findingId -> option index | -1 for rejected); missing = default.
export function defaultChoice(f) { return f.label === 'OTOMATIS' && f.options.length ? 0 : -1; }

export function plan(findings, decisions, settings = {}) {
  const { commentSuggestions = true, commentFlags = true, skipCodes = new Set() } = settings;
  const edits = [], comments = [], conflicts = [];
  const taken = new Map(); // pi -> [[start,end]]
  const order = [...findings].sort((a, b) => (a.label === 'OTOMATIS' ? 0 : 1) - (b.label === 'OTOMATIS' ? 0 : 1));
  for (const f of order) {
    if (f.pi < 0) continue;
    const choice = decisions.has(f.id) ? decisions.get(f.id) : defaultChoice(f);
    if (choice >= 0 && f.options[choice] !== undefined) {
      const rs = taken.get(f.pi) || [];
      const clash = rs.some(([s, e]) => f.start < e && s < f.end || (f.start === f.end && f.start >= s && f.start <= e) || (s === e && s >= f.start && s <= f.end));
      if (clash) { conflicts.push(f); continue; }
      rs.push([f.start, f.end]); taken.set(f.pi, rs);
      edits.push({ pi: f.pi, start: f.start, end: f.end, text: f.options[choice], id: f.id });
    } else if (skipCodes.has(f.code)) continue;
    else if (f.label === 'PENANDA' && commentFlags) comments.push({ pi: f.pi, start: f.start, end: f.end, msg: `[${f.code}] ${f.msg}`, id: f.id });
    else if (f.label !== 'PENANDA' && commentSuggestions && choice < 0 && !decisions.has(f.id))
      comments.push({ pi: f.pi, start: f.start, end: f.end, msg: `[${f.code}] ${f.msg}${f.options.length ? ': ' + f.options.map(o => `"${o}"`).join(' / ') : ''}`, id: f.id });
  }
  return { edits, comments, conflicts };
}
