// A line-level diff for two raw HTTP messages. Comparison is a first-class gap in
// the tool — single-selection everywhere — so this backs the pin-to-compare view.
// It trims the common head and tail first (the cheap, common case: two responses
// that differ in the middle), then runs an LCS over what is left, with a size guard
// so a pathological pair degrades to a block replace rather than hanging the tab.

export type DiffOp = 'eq' | 'add' | 'del'

export interface DiffRow {
  op: DiffOp
  /** 1-based line number on the left (absent for an added line). */
  left?: number
  /** 1-based line number on the right (absent for a removed line). */
  right?: number
  text: string
}

const LCS_CELL_BUDGET = 4_000_000 // ~2000×2000 lines before we stop computing LCS

/** Diffs two strings line by line. Lines are split on \n with \r stripped, so CRLF
 *  and LF messages compare the same. */
export function diffLines(a: string, b: string): DiffRow[] {
  const left = a.split('\n').map((l) => (l.endsWith('\r') ? l.slice(0, -1) : l))
  const right = b.split('\n').map((l) => (l.endsWith('\r') ? l.slice(0, -1) : l))

  const rows: DiffRow[] = []
  let li = 0
  let ri = 0
  let lEnd = left.length
  let rEnd = right.length

  // Common prefix.
  while (li < lEnd && ri < rEnd && left[li] === right[ri]) {
    rows.push({ op: 'eq', left: li + 1, right: ri + 1, text: left[li] })
    li++
    ri++
  }

  // Common suffix (held aside, emitted after the middle).
  const suffix: DiffRow[] = []
  while (lEnd > li && rEnd > ri && left[lEnd - 1] === right[rEnd - 1]) {
    lEnd--
    rEnd--
    suffix.push({ op: 'eq', left: lEnd + 1, right: rEnd + 1, text: left[lEnd] })
  }
  suffix.reverse()

  const midL = left.slice(li, lEnd)
  const midR = right.slice(ri, rEnd)

  if (midL.length * midR.length > LCS_CELL_BUDGET) {
    // Too large to diff precisely — show the middle as a straight delete-then-add.
    for (let i = 0; i < midL.length; i++) rows.push({ op: 'del', left: li + i + 1, text: midL[i] })
    for (let j = 0; j < midR.length; j++) rows.push({ op: 'add', right: ri + j + 1, text: midR[j] })
  } else {
    rows.push(...lcsDiff(midL, midR, li, ri))
  }

  rows.push(...suffix)
  return rows
}

/** Classic LCS-DP backtrace over the middle section. `offL`/`offR` carry the line
 *  numbers from before the trimmed prefix so the emitted rows stay 1-based against
 *  the whole message. */
function lcsDiff(a: string[], b: string[], offL: number, offR: number): DiffRow[] {
  const n = a.length
  const m = b.length
  if (n === 0 && m === 0) return []
  // dp[i][j] = LCS length of a[i..] and b[j..]
  const dp: number[][] = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0))
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1])
    }
  }
  const rows: DiffRow[] = []
  let i = 0
  let j = 0
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      rows.push({ op: 'eq', left: offL + i + 1, right: offR + j + 1, text: a[i] })
      i++
      j++
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      rows.push({ op: 'del', left: offL + i + 1, text: a[i] })
      i++
    } else {
      rows.push({ op: 'add', right: offR + j + 1, text: b[j] })
      j++
    }
  }
  while (i < n) rows.push({ op: 'del', left: offL + i + 1, text: a[i++] })
  while (j < m) rows.push({ op: 'add', right: offR + j + 1, text: b[j++] })
  return rows
}

/** Counts added/removed lines, for a one-line summary above the diff. */
export function diffStat(rows: DiffRow[]): { added: number; removed: number } {
  let added = 0
  let removed = 0
  for (const r of rows) {
    if (r.op === 'add') added++
    else if (r.op === 'del') removed++
  }
  return { added, removed }
}
