import { useStore, type User } from '@/lib/store';

const FORMAT = 'gradiate-backup';
const VERSION = 1;

// Everything a backup may carry — the same set as gradexis-web, so a backup made
// on one app restores on the other. Credentials and session data (password,
// clMFA, clsession, psCookies) and account identity are never exported and
// never overwritten on import.
const PORTABLE_KEYS: (keyof User)[] = [
  'colorTheme',
  'theme',
  'gradesView',
  'showPageTitles',
  'matchThemeWithLogo',
  'hideColors',
  'uiStyle',
  'wallpaperPreset',
  'wallpaperDim',
  'finalExamWeight',
  'numberDisplay',
  'gpaScale',
  'customGpaScale',
  'gpaExcludedClasses',
  'countdowns',
  'animationsEnabled',
  'bellSchedules',
  'courseTypesByCourseName',
  'deletedTranscriptCourses',
  'customCourses',
  'rankDataPoints',
  'todos',
  'shortcuts',
  'goals',
  'classNotes',
  'autoTodoFromMissing',
  'activeBellSchedule',
  'changeAlerts',
  'defaultPage',
  'gradesStore',
];

export function buildBackup(user: User): string {
  const data: Record<string, any> = {};
  for (const k of PORTABLE_KEYS) if (user[k] !== undefined) data[k] = user[k];
  return JSON.stringify({
    format: FORMAT,
    version: VERSION,
    app: 'Gradiate',
    exportedAt: new Date().toISOString(),
    account: { username: user.username, platform: user.platform, district: user.district },
    data,
  });
}

type History = User['gradesStore']['history'];

/** True for a plain object — `typeof null` is also 'object', and an array isn't one. */
function isPlainObject(v: any): boolean {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}

/**
 * Union two per-course snapshot histories, deduped by timestamp.
 *
 * A backup file is untrusted input — it can be hand-edited or truncated — so
 * every level is shape-checked before it is walked. Anything malformed is
 * skipped rather than merged in as junk (or thrown on).
 */
function mergeHistory(current: History = {}, incoming: History = {}): History {
  const out: History = isPlainObject(current) ? { ...current } : {};
  if (!isPlainObject(incoming)) return out;
  for (const term of Object.keys(incoming)) {
    const incomingTerm: any = (incoming as any)[term];
    if (!isPlainObject(incomingTerm)) continue;
    out[term] = isPlainObject(out[term]) ? { ...out[term] } : {};
    for (const course of Object.keys(incomingTerm)) {
      const mine = Array.isArray(out[term][course]) ? out[term][course] : [];
      const theirs = Array.isArray(incomingTerm[course]) ? incomingTerm[course] : [];
      const byTime = new Map<number, any>();
      for (const e of [...mine, ...theirs]) {
        if (!isPlainObject(e) || typeof e.loadedAt !== 'number') continue;
        byTime.set(e.loadedAt, e);
      }
      out[term][course] = [...byTime.values()].sort((a, b) => a.loadedAt - b.loadedAt);
    }
  }
  return out;
}

/** Restore backup JSON into the current account. Returns a summary string. */
export function restoreBackup(text: string): string {
  let payload: any;
  try {
    payload = JSON.parse(text);
  } catch {
    throw new Error('That text is not a valid backup.');
  }
  // `typeof null === 'object'`, so a `"data": null` payload used to pass this
  // check and then throw on the first property read.
  if (payload?.format !== FORMAT || !isPlainObject(payload.data)) {
    throw new Error('That text is not a valid backup.');
  }
  const { changeUserData, currentUser } = useStore.getState();
  const user = currentUser();
  if (!user) throw new Error('No account selected.');

  let restored = 0;
  for (const k of PORTABLE_KEYS) {
    const value = payload.data[k];
    if (value === undefined) continue;
    if (k === 'gradesStore') {
      // A hand-edited backup can carry anything here; only merge a real object.
      if (!isPlainObject(value)) continue;
      const cur = user.gradesStore;
      changeUserData('gradesStore', {
        ...cur,
        ...value,
        initialTerm: cur.initialTerm || value.initialTerm || '',
        termList: cur.termList?.length
          ? cur.termList
          : Array.isArray(value.termList)
            ? value.termList
            : [],
        history: mergeHistory(cur.history, value.history),
        // Describes this device's own last load; a backup's could be out of step
        // with the term list kept above.
        lastClasses: cur.lastClasses,
        lastLoadedAt: cur.lastLoadedAt,
      });
    } else {
      changeUserData(k, value);
    }
    restored++;
  }
  const other = payload.account?.username && payload.account.username !== user.username;
  return `Restored ${restored} sections${other ? ` (from account ${payload.account.username})` : ''}.`;
}
