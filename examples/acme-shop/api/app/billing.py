from posthog import Posthog

from .events import Events, track_event

posthog = Posthog(project_api_key="phc_example", host="https://eu.posthog.com")


def on_renewal(user, plan):
    track_event(user, Events.SUBSCRIPTION_RENEWED, {"plan": plan.name, "mrr": plan.mrr})


def on_charge_failed(user, reason, amount):
    posthog.capture(
        distinct_id=user.id,
        event="payment_failed",
        properties={"reason": reason, "amount": amount, "retry": True},
    )


def on_trial_end(user, converted):
    track_event(user, Events.TRIAL_EXPIRED, {"converted": converted})
