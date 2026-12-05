## Tracking health C (73/100): 3 planned events never fire, 4 fire off the plan

9 of 14 planned events fire, 2 calls use a near-miss name, 5 property faults at call sites and 1 name built at runtime.

| Component | Share | Measured |
|---|--:|---|
| Coverage | 64% | 9 of 14 planned events fire |
| Conformance | 63% | 10 of 16 call sites use a planned name |
| Properties | 89% | 42 of 47 property checks pass |
| Naming | 90% | 18 of 20 event names follow the convention |

### Broken traces

| Plan | Code | Result |
|---|---|---|
| `team_invite_sent` | `team_invite_sent` | property faults |
| `checkout_started` | `checkout_startd` | typo of checkout_started |
| `order_completed` | `Order Completed` | case style of order_completed |
| `plan_upgraded` | `plan_upgraded` | property faults |
| `payment_failed` | `payment_failed` | property faults |
| `trial_ended` |  | never fires |
| `report_exported` |  | never fires |
| `dashboard_viewed` |  | never fires |
| `feature_flag_evaluated` |  | planned, not built |
| `legacy_page_view` | `legacy_page_view` | deprecated, still fires |
|  | `trial_expired` | not in plan |
|  | `ShareLinkCopied` | not in plan |
|  | `'search_${mode}_used'` | runtime name |

### Findings (10 errors, 7 warnings)

| | Where | Finding | Fix | Rule |
|---|---|---|---|---|
| Error | `tracking-plan.yaml:83` | trial_ended is in the plan but never fires | Instrument it where the action completes, or mark it status: planned until it ships. | TA001 |
| Error | `tracking-plan.yaml:95` | report_exported is in the plan but never fires | Instrument it where the action completes, or mark it status: planned until it ships. | TA001 |
| Error | `tracking-plan.yaml:101` | dashboard_viewed is in the plan but never fires | Instrument it where the action completes, or mark it status: planned until it ships. | TA001 |
| Error | `api/app/billing.py:21` | trial_expired fires in 1 place but is not in the plan | Add it to the plan with a description and its properties, or remove the call. | TA002 |
| Error | `web/src/components/ShareButton.tsx:8` | ShareLinkCopied fires in 1 place but is not in the plan | Add it to the plan with a description and its properties, or remove the call. | TA002 |
| Error | `web/src/pages/Checkout.tsx:8` | checkout_startd fires instead of planned checkout_started (a likely typo) | Rename the call to checkout_started. | TA003 |
| Error | `web/src/pages/Checkout.tsx:13` | Order Completed fires instead of planned order_completed (the same words in a different spelling style) | Rename the call to order_completed. | TA003 |
| Error | `web/src/pages/Onboarding.tsx:9` | team_invite_sent is missing required property source | Pass source here, or mark it optional in the plan. | TA006 |
| Error | `web/src/pages/Checkout.tsx:15` | order_completed.revenue is string "49.00", the plan expects number | Send revenue as number. | TA008 |
| Error | `web/src/pages/Settings.tsx:6` | plan_upgraded.billing is "annually", not one of "monthly", "annual" | Use one of "monthly", "annual", or add "annually" to the plan. | TA008 |
| Warning | `web/src/components/ShareButton.tsx:8` | ShareLinkCopied does not follow snake_case object_action | Rename to share_link_copied. | TA004 |
| Warning | `web/src/pages/Checkout.tsx:13` | Order Completed does not follow snake_case object_action | Rename to order_completed. | TA004 |
| Warning | `api/app/billing.py:16` | payment_failed sends retry, which the plan does not define | Add retry to the plan for payment_failed, or stop sending it. | TA007 |
| Warning | `web/src/legacy/pageviews.js:3` | legacy_page_view sends path, which the plan does not define | Add path to the plan for legacy_page_view, or stop sending it. | TA007 |
| Warning | `web/src/components/ShareButton.tsx:8` | Property pageUrl does not follow snake_case | Rename to page_url. | TA009 |
| Warning | `web/src/components/SearchBar.tsx:7` | Event name 'search_${mode}_used' is built at runtime and cannot be traced | Use a fixed name and move the variable part into a property. | TA010 |
| Warning | `web/src/legacy/pageviews.js:3` | legacy_page_view is deprecated in the plan but still fires | Remove the call or switch to the replacement event. | TA011 |

<sub>track-audit 0.1.0: deterministic scan of 12 files against `tracking-plan.yaml`. Generated locally.</sub>
