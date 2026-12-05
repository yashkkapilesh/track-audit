"""Server-side analytics helpers (Segment Python library)."""
import analytics


class Events:
    SUBSCRIPTION_RENEWED = "subscription_renewed"
    ACCOUNT_DELETED = "account_deleted"
    TRIAL_EXPIRED = "trial_expired"


def track_event(user, name, props=None):
    """Send one server-side event for a user."""
    analytics.track(user.id, name, props or {})
