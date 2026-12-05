import { useEffect, useState } from 'react';
import { EVENTS, track } from '../lib/analytics';

export function Signup({ referrer }: { referrer?: string }) {
  const [method, setMethod] = useState<'email' | 'google' | 'github'>('email');

  useEffect(() => {
    track(EVENTS.SIGNUP_STARTED, { method: 'email' });
  }, []);

  async function onSubmit() {
    await createAccount(method);
    track(EVENTS.SIGNUP_COMPLETED, { method, plan: 'pro', referrer });
  }

  return (
    <form onSubmit={onSubmit}>
      <p>Don't have an account yet? It takes a minute.</p>
      <button type="submit">Create account</button>
    </form>
  );
}
