'use client';
import { useEffect, useRef, useState } from 'react';
import { CityRequestPanel, type AddedCity } from './CityRequestPanel';
import { usePlaceSuggest } from './usePlaceSuggest';

type CitySuggestion = { label: string; name: string; state?: string; ref?: string };
/** What the form submits: an existing city by id (the untouched default) or a signed pick from the search. */
type Choice = { kind: 'id'; id: number; label: string } | { kind: 'ref'; ref: string; label: string; name?: string; state?: string };

export const CITY_SEARCH_DOWN = 'City search is unavailable. Your current city is kept.';
const CHOOSE = 'Choose a city from the suggestions.';

/**
 * City picker for product, workshop and profile forms. Selection only: typed text never counts until a
 * suggestion is chosen. A chosen suggestion submits a hidden `cityRef`, the untouched default a hidden `cityId`.
 */
export type PickedCity = { ref: string; label: string; /** The bare city name (the label without the state). */ name?: string; state?: string };

export function CityInput({ name = 'city', defaultCity, defaultRef, defaultText, required = false, onPick: onPicked, ariaInvalid, describedBy, valueFormat = 'label', allowRequest = false, onMessage }: {
  name?: 'city';
  defaultCity?: { id: number; label: string };
  /** A previously picked (signed) suggestion, e.g. restored from a draft. */
  defaultRef?: PickedCity;
  /** Text to start with when no city is chosen yet (an admin reviewing a request whose typed city matches no known city). It is only shown: no search runs and no list opens until the text is edited. Left as it is it is accepted (the server uses the request's own city); edited, it must be replaced by a pick. */
  defaultText?: string;
  required?: boolean;
  /** Called with the picked suggestion, or null once the text is edited and no city is chosen. */
  onPick?: (city: PickedCity | null) => void;
  ariaInvalid?: boolean;
  describedBy?: string;
  /** What the input shows after a pick: the suggestion label ("Udaipur, Rajasthan", default) or only the city name. The list always shows labels. */
  valueFormat?: 'label' | 'name';
  /** Sellers: offer "Cannot find your city? Add it", which adds a place the search did not offer, live at once, for the team to review. */
  allowRequest?: boolean;
  /** Where messages go instead of under the field (a toast): an error (search down, the add-a-city panel) or a success (the city was added). Left out, they show under the field. */
  onMessage?: (kind: 'success' | 'error', text: string) => void;
}) {
  const shown = (c: { label: string; name?: string }) => (valueFormat === 'name' ? c.name ?? c.label : c.label);
  const initial: Choice | null = defaultRef ? { kind: 'ref', ref: defaultRef.ref, label: defaultRef.label, name: defaultRef.name, state: defaultRef.state }
    : defaultCity ? { kind: 'id', id: defaultCity.id, label: defaultCity.label } : null;
  const [value, setValue] = useState(initial ? shown(initial) : defaultText ?? '');
  const [choice, setChoice] = useState<Choice | null>(initial);
  // The last valid choice: restored when the search service fails.
  const kept = useRef<Choice | null>(initial);
  const [down, setDown] = useState(false);
  const [adding, setAdding] = useState(false);
  const [added, setAdded] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  const { search, loading, inputProps, list } = usePlaceSuggest<CitySuggestion>({
    url: q => `/api/places?q=${encodeURIComponent(q)}&type=city`,
    onPick: s => {
      if (!s.ref) return; // the server signs every city result; anything else is not selectable
      const next: Choice = { kind: 'ref', ref: s.ref, label: s.label, name: s.name, state: s.state };
      setValue(shown(next)); setChoice(next); kept.current = next; setDown(false);
      onPicked?.({ ref: s.ref, label: s.label, name: s.name, state: s.state });
    },
    onError: () => {
      setDown(true);
      if (kept.current) {
        setValue(shown(kept.current)); setChoice(kept.current);
        if (kept.current.kind === 'ref') onPicked?.({ ref: kept.current.ref, label: kept.current.label, name: kept.current.name, state: kept.current.state });
      }
    },
  });

  /** A place the seller just added: it becomes the chosen city, exactly as if it had been picked from the list. */
  const adopt = (c: AddedCity) => {
    const next: Choice = { kind: 'ref', ref: c.ref, label: c.label, name: c.name, state: c.state };
    setValue(shown(next)); setChoice(next); kept.current = next; setDown(false); setAdding(false);
    setAdded(`“${c.name}” is added and ready to use. We have told the Craftofy team.`);
    onPicked?.({ ref: c.ref, label: c.label, name: c.name, state: c.state });
  };

  useEffect(() => { if (down && onMessage) onMessage('error', CITY_SEARCH_DOWN); }, [down]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (added && !adding && onMessage) onMessage('success', added); }, [added, adding]); // eslint-disable-line react-hooks/exhaustive-deps

  // Free text that is not a chosen city makes the form invalid; an empty optional field is fine. The text a request came with, left as it is, is accepted: the server uses the city from the request itself.
  const invalid = value.trim() !== '' && !choice && !(defaultText && value === defaultText);
  useEffect(() => { inputRef.current?.setCustomValidity(invalid ? CHOOSE : ''); }, [invalid]);

  return (
    <>
      <span className={`place-field${loading ? ' busy' : ''}`}>
        <input
          ref={inputRef} name={name} value={value} required={required} maxLength={200}
          placeholder="Search your city, e.g. Udaipur" {...inputProps}
          // While the suggestions are open they are the guidance: the browser's "Choose a city" bubble would sit on top of the first one. The form is still blocked.
          onInvalid={e => { if (list) e.preventDefault(); }}
          aria-invalid={ariaInvalid ? true : undefined}
          aria-describedby={describedBy}
          onChange={e => {
            const next = e.target.value;
            setValue(next);
            setChoice(null);
            onPicked?.(null);
            setDown(false);
            search(next);
          }}
        />
        {list}
      </span>
      {choice?.kind === 'id' && <input type="hidden" name="cityId" value={choice.id} />}
      {choice?.kind === 'ref' && <input type="hidden" name="cityRef" value={choice.ref} />}
      {down && !onMessage && <small role="alert" className="field-error">{CITY_SEARCH_DOWN}</small>}
      {added && !adding && !onMessage && <small role="status" className="field-hint">{added}</small>}
      {allowRequest && !adding && <button type="button" className="text-link city-request-link" onClick={() => { setAdding(true); setAdded(''); }}>Cannot find your city? Add it</button>}
      {allowRequest && adding && <CityRequestPanel query={value} onAdded={adopt} onClose={() => setAdding(false)} onMessage={onMessage} />}
    </>
  );
}
