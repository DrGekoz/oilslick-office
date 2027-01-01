# 0002 — Tower tiers: cron bottom, subagents middle, penthouse top; 12 desks/floor; cutaway

Status: accepted (2027-01-01)

Agents are arranged in a cutaway tower of floors holding 12 desks each. Cron
sessions occupy the lowest floors, subagent floors grow upward in the middle,
and the CLI/TUI tier always sits on the top (penthouse) floor with up to 12
seats. Each tier is dressed differently. The camera shows the whole tower as a
cutaway (front wall removed), with an idle auto-tour orbit that stops on any
input.

Alternatives considered: one expanding hall of desk bays (no floors), open
plaza, floors assigned by tier in arbitrary order, and bays-to-40-then-floors.
The tower makes the Hermes hierarchy (cron -> subagent -> CLI/TUI) readable at
a glance and scales to 100 agents in 9 floors.
