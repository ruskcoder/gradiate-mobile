import { Input } from '@/components/ui/input';
import { Text } from '@/components/ui/text';
import { useStore } from '@/lib/store';
import * as React from 'react';
import { View } from 'react-native';

/** Free-form notes for one class, stored per account on this device. */
export function NotesContent({ course, name }: { course: string; name: string }) {
  const changeUserData = useStore((s) => s.changeUserData);
  const key = `${course}|${name}`;
  const [note, setNote] = React.useState(
    () => useStore.getState().currentUser()?.classNotes?.[key] ?? ''
  );
  const noteRef = React.useRef(note);
  React.useEffect(() => {
    noteRef.current = note;
  }, [note]);

  const save = React.useCallback(() => {
    const notes = { ...(useStore.getState().currentUser()?.classNotes || {}) };
    if (noteRef.current.trim()) notes[key] = noteRef.current;
    else delete notes[key];
    changeUserData('classNotes', notes);
  }, [key, changeUserData]);

  // Also save when leaving the page without the input blurring first.
  React.useEffect(() => save, [save]);

  return (
    <View className="gap-2 py-4">
      <Text className="text-lg font-semibold">Notes</Text>
      <Input
        value={note}
        onChangeText={setNote}
        onBlur={save}
        placeholder="Test dates, teacher preferences, reminders…"
        multiline
        textAlignVertical="top"
        className="h-auto min-h-80 py-3 sm:h-auto"
      />
      <Text className="text-muted-foreground text-xs">Saved on this device.</Text>
    </View>
  );
}
