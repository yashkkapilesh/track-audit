// Analytics SDK call patterns. Add an SDK by appending an entry: `methods` are the
// callee names, `receiver` (optional) must match the object the method is called on.
// `form` selects how the event name and properties are read from the arguments:
//   'standard' : (name, props) or server style (userId, name, props), or ({ event, properties })
//   'gtag'     : gtag('event', name, params)
//   'kwargs'   : Python constructors such as BaseEvent(event_type=..., event_properties=...)

/**
 * @typedef {{ id: string, label: string, methods: string[], receiver?: RegExp, bare?: boolean, form?: 'standard'|'gtag'|'kwargs', lang?: 'js'|'py' }} SdkPattern
 */

/** @type {SdkPattern[]} */
export const SDKS = [
  { id: 'segment', label: 'Segment', methods: ['track'], receiver: /(^|\.)(analytics|rudderanalytics|rudder|jitsu|htevents|segment|segmentClient)$/i },
  { id: 'posthog', label: 'PostHog', methods: ['capture'], receiver: /posthog|(^|\.)ph$/i },
  { id: 'amplitude', label: 'Amplitude', methods: ['track', 'logEvent'], receiver: /amplitude/i },
  { id: 'mixpanel', label: 'Mixpanel', methods: ['track'], receiver: /mixpanel/i },
  { id: 'heap', label: 'Heap', methods: ['track'], receiver: /(^|\.)heap$/i },
  { id: 'gtag', label: 'Google tag', methods: ['gtag'], bare: true, form: 'gtag' },
  { id: 'amplitude', label: 'Amplitude', methods: ['BaseEvent'], form: 'kwargs', lang: 'py' },
];

/** Method names tried on any receiver; only literal or constant event names count. */
export const GENERIC_METHODS = ['track', 'capture', 'trackEvent', 'logEvent', 'track_event', 'capture_event', 'log_event', 'trackAnalytics'];

export const SDK_LABELS = /** @type {Record<string, string>} */ ({ generic: 'track()', custom: 'custom', wrapper: 'wrapper' });
for (const s of SDKS) SDK_LABELS[s.id] = s.label;

/**
 * Patterns for user-configured calls: "trackEvent" (any receiver) or "tracker.send".
 * @param {string[]} calls
 * @returns {SdkPattern[]}
 */
export function customPatterns(calls) {
  return calls.filter(Boolean).map((c) => {
    const parts = c.split('.');
    const method = /** @type {string} */ (parts.pop());
    const recv = parts.join('.');
    return { id: 'custom', label: c, methods: [method], receiver: recv ? new RegExp(`(^|\\.)${recv.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`) : undefined };
  });
}

/**
 * The SDK pattern a call matches, if any.
 * @param {SdkPattern[]} patterns
 * @param {string} name
 * @param {string} receiver
 * @param {'js'|'py'} lang
 */
export function matchSdk(patterns, name, receiver, lang) {
  for (const p of patterns) {
    if (!p.methods.includes(name)) continue;
    if (p.lang && p.lang !== lang) continue;
    if (p.bare && receiver) continue;
    if (p.receiver && !p.receiver.test(receiver)) continue;
    return p;
  }
  return null;
}
