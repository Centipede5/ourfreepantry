import { normalizeEventName, normalizeParams } from '../../src/analytics/events';

describe('analytics event normalization', () => {
  it('normalizes event names and strips empty params', () => {
    expect(normalizeEventName(' Pantry Clicked! ')).toBe('pantry_clicked');
    expect(normalizeParams({ ok: true, empty: null })).toEqual({ ok: true });
  });

  it('does not create sensitive params unless callers pass them explicitly', () => {
    const params = normalizeParams({
      pantry_id: 'p1',
      source: 'discovery',
      email: undefined,
      image_url: undefined,
      prompt_text: undefined,
    });
    expect(params).toEqual({ pantry_id: 'p1', source: 'discovery' });
  });
});

