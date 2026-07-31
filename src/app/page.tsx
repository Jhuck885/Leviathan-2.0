import { DocumentNumberGenerator } from '@/components/DocumentNumberGenerator';

/**
 * Single entry point — same as the original static prototype.
 * Document Number Generator is the main (and only) home screen.
 * O&M Builder is opened only after generating an O&M document number.
 */
export default function HomePage() {
  return <DocumentNumberGenerator />;
}
