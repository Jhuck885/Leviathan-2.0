/**
 * Pressed look for icon toggle buttons (style guide, Ghost/icon toggle): action blue, not red.
 * Red stays reserved for danger and errors. Used by x₂ / x² today; B/I/U and the ribbon's
 * Text › Font group can adopt the same constant later.
 * Lives under src/components so Tailwind's content scan picks the classes up.
 */
export const OM_TOGGLE_PRESSED = 'border-[#1565A3] bg-[#EEF4FA] text-[#1565A3]';

/** Idle look for the same small toggle buttons. */
export const OM_TOGGLE_IDLE = 'border-gray-300 bg-white text-gray-800';
