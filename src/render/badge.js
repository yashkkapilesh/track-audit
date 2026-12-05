// Shields.io endpoint badge JSON and static badge URL.

export const GRADE_COLORS = { A: '1F9D55', B: '0B6E4F', C: 'D4A017', D: 'E86A1A', F: 'D7261E', n: '555555' };

/** @param {import('../audit.js').AuditResult} r */
export function badgeData(r) {
  const g = r.score.grade;
  const color = GRADE_COLORS[/** @type {keyof typeof GRADE_COLORS} */ (g[0])] || GRADE_COLORS.n;
  return { schemaVersion: 1, label: 'tracking health', message: r.score.score == null ? g : `${g} ${r.score.score}`, color, labelColor: '111111' };
}

/** @param {import('../audit.js').AuditResult} r */
export const renderBadge = (r) => `${JSON.stringify(badgeData(r))}\n`;

/** @param {{ label: string, message: string, color: string, labelColor?: string }} d */
export function staticBadgeUrl(d) {
  const enc = (/** @type {string} */ s) => encodeURIComponent(s.replace(/-/g, '--').replace(/_/g, '__'));
  return `https://img.shields.io/badge/${enc(d.label)}-${enc(d.message)}-${d.color}${d.labelColor ? `?labelColor=${d.labelColor}` : ''}`;
}
