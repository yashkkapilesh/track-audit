# Rules

Every rule is deterministic. Override a severity in the plan (`rules: { TA007: off }`) or on the command line (`--rule TA007=off`).

| Rule | Default | Category | What it checks |
|---|---|---|---|
| [TA001 missing-event](#ta001-missing-event) | error | continuity | A planned event never fires in code. |
| [TA002 unplanned-event](#ta002-unplanned-event) | error | continuity | Code fires an event that is not in the tracking plan. |
| [TA003 renamed-event](#ta003-renamed-event) | error | continuity | Code fires a near-miss of a planned name (typo, reordered words or a different case style). |
| [TA004 event-naming](#ta004-event-naming) | warning | naming | Event name does not follow the naming convention of the plan. |
| [TA005 event-tense](#ta005-event-tense) | warning | naming | Object-action event names should end in a past-tense verb ("order_completed", not "complete_order"). |
| [TA006 missing-required-property](#ta006-missing-required-property) | error | properties | A call site does not send a property the plan marks as required. |
| [TA007 unplanned-property](#ta007-unplanned-property) | warning | properties | A call site sends a property the plan does not define for this event. |
| [TA008 property-type](#ta008-property-type) | error | properties | A literal property value has the wrong type or is not one of the allowed values. |
| [TA009 property-naming](#ta009-property-naming) | warning | naming | Property name does not follow the property naming convention (snake_case by default). |
| [TA010 dynamic-event-name](#ta010-dynamic-event-name) | warning | continuity | The event name is built at runtime, so it cannot be checked against the plan. |
| [TA011 deprecated-event](#ta011-deprecated-event) | warning | continuity | Code still fires an event the plan marks as deprecated. |
| [TA012 duplicate-plan-event](#ta012-duplicate-plan-event) | error | plan | The plan defines the same event twice, or two names that differ only in spelling style. |
| [TA013 undocumented-event](#ta013-undocumented-event) | off | plan | A planned event has no description (off by default). |

## TA001 missing-event

A planned event never fires in code.

**Why it matters.** Dashboards and funnels built on this event will stay empty, and nobody notices until a launch review.

**Fix.** Instrument the event where the action completes, or mark it `status: planned` until it is built.

Default severity: error.

## TA002 unplanned-event

Code fires an event that is not in the tracking plan.

**Why it matters.** Unplanned events have no owner or definition, pile up in the analytics tool and get misread.

**Fix.** Add the event to the plan with a description and properties, or remove the call.

Default severity: error.

## TA003 renamed-event

Code fires a near-miss of a planned name (typo, reordered words or a different case style).

**Why it matters.** A near-miss name splits one event into two in the analytics tool, so every chart on the planned name undercounts.

**Fix.** Use the planned name exactly. If the new name is intended, rename it in the plan and migrate the history.

Default severity: error.

## TA004 event-naming

Event name does not follow the naming convention of the plan.

**Why it matters.** Mixed conventions ("Signup Completed", "signup_completed", "signupCompleted") make events hard to find and easy to duplicate.

**Fix.** Rename to the plan convention (set `convention:` in the plan; the default is detected from the plan).

Default severity: warning.

## TA005 event-tense

Object-action event names should end in a past-tense verb ("order_completed", not "complete_order").

**Why it matters.** An event records something that already happened. Past tense keeps names predictable and sortable by object.

**Fix.** Put the object first and the past-tense action last: `report_exported`, `Order Completed`.

Default severity: warning.

## TA006 missing-required-property

A call site does not send a property the plan marks as required.

**Why it matters.** Breakdowns by a required property silently drop these events, so segments stop adding up.

**Fix.** Pass the property at the call site, or make it optional in the plan.

Default severity: error.

## TA007 unplanned-property

A call site sends a property the plan does not define for this event.

**Why it matters.** Undefined properties have no type or meaning; they drift between call sites and leak data you did not mean to collect.

**Fix.** Add the property to the plan, or stop sending it. Set `allow_extra_properties: true` to turn this off.

Default severity: warning.

## TA008 property-type

A literal property value has the wrong type or is not one of the allowed values.

**Why it matters.** A revenue sent as "49.00" cannot be summed; an enum value outside the list becomes its own segment.

**Fix.** Send the planned type and one of the allowed values, or update the plan.

Default severity: error.

## TA009 property-naming

Property name does not follow the property naming convention (snake_case by default).

**Why it matters.** `cartValue` and `cart_value` become two columns in the warehouse.

**Fix.** Rename to the plan convention (`property_convention:` in the plan).

Default severity: warning.

## TA010 dynamic-event-name

The event name is built at runtime, so it cannot be checked against the plan.

**Why it matters.** Template-literal names (`search_${mode}`) create an open-ended set of events no plan can describe.

**Fix.** Use one fixed name and move the variable part into a property, or a constant the scanner can resolve.

Default severity: warning.

## TA011 deprecated-event

Code still fires an event the plan marks as deprecated.

**Why it matters.** Deprecated events keep costing volume and keep confusing people who find them in the analytics tool.

**Fix.** Remove the call or move it to the replacement event.

Default severity: warning.

## TA012 duplicate-plan-event

The plan defines the same event twice, or two names that differ only in spelling style.

**Why it matters.** Two definitions of one event drift apart and nobody knows which one is right.

**Fix.** Keep one definition and delete the other.

Default severity: error.

## TA013 undocumented-event

A planned event has no description (off by default).

**Why it matters.** Without a definition, two people will read the same event differently.

**Fix.** Add one sentence: when exactly the event fires.

Default severity: off.
