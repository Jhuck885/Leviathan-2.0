'use client';

type Props = {
  onClick: () => void;
  label?: string;
  /** Override default absolute top-right placement. */
  className?: string;
};

/** Top-right X used on Carta popups. */
export function OmPopupClose({ onClick, label = 'Close', className }: Props) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className={
        className ||
        'absolute top-1.5 right-1.5 z-10 inline-flex items-center justify-center w-7 h-7 rounded text-gray-500 hover:text-mci-charcoal hover:bg-gray-100 text-lg leading-none font-semibold'
      }
    >
      ×
    </button>
  );
}
