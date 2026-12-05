// Thin wrapper around Segment's analytics.js so every event carries the app version.
import { APP_VERSION } from './version';

export const EVENTS = {
  SIGNUP_STARTED: 'signup_started',
  SIGNUP_COMPLETED: 'signup_completed',
  ONBOARDING_STEP_VIEWED: 'onboarding_step_viewed',
  TEAM_INVITE_SENT: 'team_invite_sent',
} as const;

export type EventName = (typeof EVENTS)[keyof typeof EVENTS];

export function track(event: EventName | string, props: Record<string, unknown> = {}): void {
  window.analytics?.track(event, { ...props, app_version: APP_VERSION });
}
