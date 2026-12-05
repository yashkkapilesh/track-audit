import mixpanel from 'mixpanel-browser';

export function ShareButton({ url }: { url: string }) {
  return (
    <button
      onClick={() => {
        navigator.clipboard.writeText(url);
        mixpanel.track('ShareLinkCopied', { channel: 'clipboard', pageUrl: url });
      }}
    >
      Copy link
    </button>
  );
}
