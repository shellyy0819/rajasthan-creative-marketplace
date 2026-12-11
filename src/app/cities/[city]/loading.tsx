import { PlaceLoading } from '@/components/PlaceLoading';

/** Shown at once when a city link is clicked, while the city page's lists load (see PlaceLoading). */
export default function CityLoading() {
  return <PlaceLoading kind="city" />;
}
