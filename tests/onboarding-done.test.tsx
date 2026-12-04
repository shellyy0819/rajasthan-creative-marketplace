// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest';
import { render, cleanup } from '@testing-library/react';
import { OnboardingDone } from '@/components/onboarding/OnboardingDone';

afterEach(cleanup);

describe('OnboardingDone lead sentence', () => {
  it('does not repeat the brand name: an underlined name looked like a link that did nothing', () => {
    const { container } = render(<OnboardingDone name="shelly" postsUrl="/dashboard/posts" postsUrlNew="/dashboard/posts?new=1" />);
    expect(container.querySelector('.onboard-lead')?.textContent).toBe('Your seller profile is ready. Here is what happens next.');
    expect(container.querySelector('.onboard-lead strong')).toBeNull();
  });
});
