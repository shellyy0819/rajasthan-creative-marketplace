import { PlaceLoading } from '@/components/PlaceLoading';

/** Shown at once when a state link is clicked, while the state page's lists load (see PlaceLoading). */
export default function StateLoading() {
  return <PlaceLoading kind="state" />;
}
