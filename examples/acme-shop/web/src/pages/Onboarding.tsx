import { EVENTS, track } from '../lib/analytics';

export function InviteStep({ emails, role }: { emails: string[]; role: 'admin' | 'member' }) {
  track(EVENTS.ONBOARDING_STEP_VIEWED, { step: 2, step_name: 'invite_team' });

  function sendInvites() {
    api.invite(emails, role);
    // source is required by the plan but missing here
    track(EVENTS.TEAM_INVITE_SENT, { invitee_count: emails.length, role });
  }

  return <button onClick={sendInvites}>Send invites</button>;
}
