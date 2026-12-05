import { track } from '../lib/analytics';

export function BillingSettings({ workspace }: { workspace: Workspace }) {
  async function upgrade(toPlan: string) {
    await api.upgrade(workspace.id, toPlan);
    track('plan_upgraded', { from_plan: workspace.plan, to_plan: toPlan, billing: 'annually' });
  }

  function invite(emails: string[]) {
    track('team_invite_sent', { invitee_count: emails.length, role: 'member', source: 'settings' });
  }

  return <PlanPicker onPick={upgrade} onInvite={invite} />;
}
