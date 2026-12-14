import { cn } from '@/lib/utils';
import * as React from 'react';
import { Keyboard, Platform, StyleSheet, TextInput, View } from 'react-native';

// Only what a grade can look like while it's being typed.
const PARTIAL_GRADE = /^-?\d{0,3}(\.\d{0,2})?$/;

/**
 * An assignment's grade chip that doubles as its editor (What If): tap it, type,
 * then press Enter or tap away to apply. Escape cancels on web. Mirrors the
 * inline input in web's ClassGradesItem.
 */
export function GradeChipInput({
  label,
  percentage,
  display,
  onCommit,
  colorClassName,
  scrim,
  dimmed = false,
  struck = false,
}: {
  label: string;
  /** The stored percentage, which is what gets edited. */
  percentage: number | string | null;
  /** The formatted grade shown while not editing. */
  display: string;
  onCommit: (value: number | '') => void;
  colorClassName: string;
  /** Overlay drawn over the chip color in hide-colors mode. */
  scrim?: string;
  dimmed?: boolean;
  struck?: boolean;
}) {
  const inputRef = React.useRef<TextInput>(null);
  // null = not editing. Mirrored in a ref so blur always sees the last keystroke.
  const [draft, setDraft] = React.useState<string | null>(null);
  const draftRef = React.useRef<string | null>(null);
  // At most two decimals, like anything typed here: a longer value (93.3333) would
  // fail PARTIAL_GRADE on the first backspace and be impossible to edit.
  const stored = parseFloat(String(percentage ?? ''));
  const raw = Number.isFinite(stored) ? String(Math.round(stored * 100) / 100) : '';

  // Android's back button closes the keyboard but leaves the field focused, which
  // would keep the typed grade from being applied.
  const isEditing = draft !== null;
  React.useEffect(() => {
    if (Platform.OS === 'web' || !isEditing) return;
    const sub = Keyboard.addListener('keyboardDidHide', () => inputRef.current?.blur());
    return () => sub.remove();
  }, [isEditing]);

  const updateDraft = (value: string | null) => {
    draftRef.current = value;
    setDraft(value);
  };

  const startEditing = () => {
    updateDraft(raw);
    // After the raw value has replaced the formatted one, or the selection is lost.
    requestAnimationFrame(() => {
      const input = inputRef.current;
      if (Platform.OS === 'web') (input as unknown as HTMLInputElement | null)?.select();
      else input?.setSelection(0, raw.length);
    });
  };

  const finishEditing = () => {
    const value = draftRef.current;
    updateDraft(null);
    // Untouched: committing would needlessly recompute the average.
    if (value === null || value === raw) return;
    const parsed = parseFloat(value);
    if (value === '') onCommit('');
    else if (Number.isFinite(parsed)) onCommit(parsed);
  };

  return (
    <View className={cn('w-[80px] rounded-sm', colorClassName)}>
      {scrim && (
        <View
          pointerEvents="none"
          className="rounded-sm"
          style={[StyleSheet.absoluteFill, { backgroundColor: scrim }]}
        />
      )}
      <TextInput
        ref={inputRef}
        accessibilityLabel={`Edit grade for ${label}`}
        value={draft ?? display}
        onFocus={startEditing}
        onBlur={finishEditing}
        onChangeText={(text) => {
          const next = text.trim().replace(',', '.');
          if (PARTIAL_GRADE.test(next)) updateDraft(next);
        }}
        onKeyPress={(e) => {
          if (e.nativeEvent.key !== 'Escape') return;
          draftRef.current = null;
          inputRef.current?.blur();
        }}
        selectionColor="rgba(255,255,255,0.6)"
        keyboardType="decimal-pad"
        returnKeyType="done"
        className={cn(
          'rounded-sm font-semibold',
          dimmed && draft === null ? 'text-white/50' : 'text-white',
          // The browser's own selection style turns the text black.
          Platform.select({ web: 'outline-none selection:bg-black/35 selection:text-white' })
        )}
        style={{
          width: '100%',
          height: 38,
          padding: 0,
          fontSize: 21.6,
          textAlign: 'center',
          textAlignVertical: 'center',
          includeFontPadding: false,
          textDecorationLine: struck && draft === null ? 'line-through' : 'none',
          borderWidth: 2,
          borderColor: draft !== null ? 'rgba(255,255,255,0.75)' : 'transparent',
        }}
      />
    </View>
  );
}
