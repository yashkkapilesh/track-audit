from .events import Events, track_event


def delete_account(user, reason=None):
    user.soft_delete()
    track_event(user, Events.ACCOUNT_DELETED, {"reason": reason})
