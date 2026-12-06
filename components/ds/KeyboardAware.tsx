import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Dimensions, Keyboard, Platform, ScrollView, TextInput, View, type ScrollViewProps, type StyleProp, type ViewStyle } from 'react-native';

/**
 * Live height of the on-screen keyboard (0 when hidden).
 *
 * Android draws apps edge-to-edge, so the window no longer shrinks when the keyboard opens and
 * a plain KeyboardAvoidingView does nothing there; the keyboard events still report the height,
 * so screens use it to lift their bottom area themselves.
 */
export function useKeyboardHeight(): number {
  const [height, setHeight] = useState(0);
  // The reported height leaves out the system navigation bar the keyboard also covers on Android,
  // so add that inset back or the bottom of the screen stays tucked under the keyboard.
  const navInset = useSafeAreaInsets().bottom;
  useEffect(() => {
    const show = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow', (e) => setHeight(e.endCoordinates.height));
    const hide = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide', () => setHeight(0));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  return height > 0 ? height + (Platform.OS === 'android' ? navInset : 0) : 0;
}

type Ctx = { ensureVisible: () => void };
const KeyboardScrollContext = createContext<Ctx | null>(null);
const noop = () => undefined;

/** Called by an input when it gains focus so the enclosing KeyboardAwareScroll can bring it into view. */
export function useEnsureFieldVisible(): () => void {
  return useContext(KeyboardScrollContext)?.ensureVisible ?? noop;
}

type Measurable = { measureInWindow: (cb: (x: number, y: number, w: number, h: number) => void) => void };

/**
 * ScrollView that keeps the focused field above the keyboard: when the keyboard opens, or focus moves
 * to another field while it is open, the view scrolls just far enough to show that field.
 */
export function KeyboardAwareScroll({
  children,
  contentContainerStyle,
  ...rest
}: Omit<ScrollViewProps, 'children'> & { children: ReactNode; contentContainerStyle?: StyleProp<ViewStyle> }) {
  const ref = useRef<ScrollView>(null);
  const offset = useRef(0);
  const keyboard = useKeyboardHeight();
  const keyboardRef = useRef(0);
  keyboardRef.current = keyboard;

  const ensureVisible = useCallback(() => {
    // The keyboard height, the shrunken scroll area and the focused field's position all settle a
    // moment after the focus event, and scrolling further than the old content allows is ignored,
    // so check a few times as the layout catches up; each pass only scrolls if the field is still hidden.
    for (const delay of [120, 350, 700]) {
      setTimeout(() => {
        const input = TextInput.State.currentlyFocusedInput?.() as unknown as Measurable | null | undefined;
        const scroller = ref.current;
        if (!input || !scroller || keyboardRef.current === 0) return;
        input.measureInWindow((_x, y, _w, h) => {
          const screenH = Dimensions.get('screen').height;
          const visibleBottom = screenH - keyboardRef.current - 24;
          const overflow = y + h - visibleBottom;
          if (overflow > 0) scroller.scrollTo({ y: offset.current + overflow + 8, animated: true });
        });
      }, delay);
    }
  }, []);

  useEffect(() => {
    if (keyboard > 0) ensureVisible();
  }, [keyboard, ensureVisible]);

  const ctx = useMemo(() => ({ ensureVisible }), [ensureVisible]);

  return (
    <KeyboardScrollContext.Provider value={ctx}>
      <ScrollView
        ref={ref}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        onScroll={(e) => {
          offset.current = e.nativeEvent.contentOffset.y;
        }}
        scrollEventThrottle={16}
        {...rest}
        contentContainerStyle={contentContainerStyle}
      >
        {children}
      </ScrollView>
    </KeyboardScrollContext.Provider>
  );
}

/** Wraps a screen body so everything inside rises above the keyboard by its height. */
export function KeyboardLift({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const keyboard = useKeyboardHeight();
  return <View style={[{ flex: 1, paddingBottom: keyboard }, style]}>{children}</View>;
}
