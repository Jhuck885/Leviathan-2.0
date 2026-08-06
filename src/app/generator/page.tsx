import { redirect } from 'next/navigation';

/** Generator lives at / — keep this route as a redirect for bookmarks. */
export default function GeneratorRedirect() {
  redirect('/');
}
