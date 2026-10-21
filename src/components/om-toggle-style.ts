/**
 * Pressed look for icon toggle buttons (style guide, Ghost/icon toggle): action blue, not red.
 * Red stays reserved for danger and errors. Used by x₂ / x² today; B/I/U and the ribbon's
 * Text › Font group can adopt the same constant later.
 * Lives under src/components so Tailwind's content scan picks the classes up.
 */
export const OM_TOGGLE_PRESSED = 'border-[#1565A3] bg-[#EEF4FA] text-[#1565A3]';

/** Idle look for the same small toggle buttons. */
export const OM_TOGGLE_IDLE = 'border-gray-300 bg-white text-gray-800';

/**
 * Styled tooltip for a group of disabled toggles: the wrapper's data-tip shown on hover as
 * muted help text (11 px #4A4A4A). Drawn as ::after so the text stays out of the DOM text.
 */
export const OM_DISABLED_TIP =
  'after:content-[attr(data-tip)] after:hidden hover:after:block after:absolute after:right-0 after:top-full after:mt-1 after:z-20 after:whitespace-nowrap after:rounded after:border after:border-gray-200 after:bg-white after:px-2 after:py-1 after:text-[11px] after:font-normal after:leading-snug after:text-[#4A4A4A] after:shadow-sm after:pointer-events-none';
