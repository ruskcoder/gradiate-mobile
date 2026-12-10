import { requireOptionalNativeModule } from 'expo';
import { Platform } from 'react-native';
import { gradeAndColor } from '@/components/custom/grades-item';
import { formatGrade } from '@/lib/grade-display';
import { getCurrentClasses, projectGpa } from '@/lib/insights';
import { useStore, type User } from '@/lib/store';

type NativeGradesWidget = { setData?: (json: string) => void };

// Android only, and only in a build that includes modules/grades-widget.
const native =
  Platform.OS === 'android' ? requireOptionalNativeModule<NativeGradesWidget>('GradesWidget') : null;

/** What the home-screen widget shows, preformatted with the app's display settings. */
function buildPayload(user: User | null | undefined): string {
  if (!user) return '';
  const { term, loadedAt, classes } = getCurrentClasses(user);
  if (!classes.length) return '';
  const display =
    user.roundLikeHac && (user.numberDisplay ?? 'decimal') === 'decimal' ? 'rounded' : user.numberDisplay ?? 'decimal';
  // A PIN means the student wants their GPA kept private; a home screen isn't.
  const gpa = user.privacyPinHash ? null : projectGpa(user, classes);
  return JSON.stringify({
    title: term ? `Grades · ${term}` : 'Grades',
    gpa: gpa ? `GPA ${gpa.gpa.toFixed(2)}` : '',
    updated: loadedAt
      ? `Updated ${new Date(loadedAt).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}`
      : '',
    classes: classes
      .filter((c) => c.average !== null)
      .slice(0, 8)
      .map((c) => ({
        name: c.name,
        grade: formatGrade(c.average, display),
        color: user.hideColors ? '' : gradeAndColor(c.average, null, false).bgColor,
      })),
  });
}

let started = false;
let last: string | null = null;
let lastUser: User | null | undefined;

/** Push the widget data now if it changed. */
export function syncGradesWidget(): void {
  if (!native?.setData) return;
  const user = useStore.getState().currentUser();
  // The store changes for many reasons; the user object only when its data does.
  if (user === lastUser && last !== null) return;
  lastUser = user;
  const payload = buildPayload(user);
  if (payload === last) return;
  last = payload;
  try {
    native.setData(payload);
  } catch (e) {
    console.warn('Grades widget update failed', e);
  }
}

/**
 * Keep the widget in step with the store: whenever grades load (foreground or
 * the background check) or a display setting changes, it redraws. Safe to call
 * more than once.
 */
export function startGradesWidgetSync(): void {
  if (started || !native?.setData) return;
  started = true;
  syncGradesWidget();
  useStore.subscribe(() => syncGradesWidget());
}
