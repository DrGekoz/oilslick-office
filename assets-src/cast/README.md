# Cast asset conversion (experimental)

Source: Dungeon Diner cast FBX files; never write to the Unity project. Blender 5.2.5 headless. Full machine-readable FBX inspection: `probe.json`; bind-pose comparison: `rig_comparison.json`; GLB re-import: `validation.json`.

Both characters and all 48 accessories were imported from the actual source. Lyra now has a CH-02/Wardrobe directory containing all 12 pieces, so her own pieces were used. Every FBX mesh had an armature modifier. The 52 common bone world rest matrices in every accessory match its own body at source precision; extra hair/beard bones are collapsed into Head at export, so secondary motion is lost. Re-imported GLB bind matrices match their body within 0.000001. Matching binds does not prove clipping-free fit or animated behavior in the WebGPU renderer.

Character body GLBs preserve six armature actions. Idle loops are marked for both characters and bar idle only for Brakk: Lyra bar idle has a measured seam. Other gestures are one-shot, not seated typing. No true seated work clip was identified. Shape-key animations are not exported. GLB is glTF Y-up in meters; preview renders show idle mid-frame.

## Source clips

### Brakk: 52 bones; 298 Blender actions; 149 armature clips plus same-count shape-key actions

Bone names: Hips, Spine, Chest, UpperChest, Neck, Head, Shoulder.L, UpperArm.L, Forearm.L, Hand.L, Thumb1.L, Thumb2.L, Thumb3.L, Index1.L, Index2.L, Index3.L, Middle1.L, Middle2.L, Middle3.L, Ring1.L, Ring2.L, Ring3.L, Little1.L, Little2.L, Little3.L, Shoulder.R, UpperArm.R, Forearm.R, Hand.R, Thumb1.R, Thumb2.R, Thumb3.R, Index1.R, Index2.R, Index3.R, Middle1.R, Middle2.R, Middle3.R, Ring1.R, Ring2.R, Ring3.R, Little1.R, Little2.R, Little3.R, Thigh.L, Shin.L, Foot.L, Toe.L, Thigh.R, Shin.R, Foot.R, Toe.R

| Armature clip | Duration (s) | Exported |
|---|---:|---|
| Armature|Armature|AC-PL2-ARROW-LOOSE | 0.62 |  |
| Armature|Armature|AC-PL2-BAR-IDLE | 4.0 | yes |
| Armature|Armature|AC-PL2-BLOCK-HIT | 0.36 |  |
| Armature|Armature|AC-PL2-BLOCK-IDLE | 2.4 |  |
| Armature|Armature|AC-PL2-BOW-DRAW | 1.0 |  |
| Armature|Armature|AC-PL2-BOW-RELEASE | 0.5 |  |
| Armature|Armature|AC-PL2-BUTCHER-CUT | 1.3 |  |
| Armature|Armature|AC-PL2-CARRY-IDLE | 2.4 |  |
| Armature|Armature|AC-PL2-CARRY-WALK | 0.84 |  |
| Armature|Armature|AC-PL2-CHOP | 0.84 |  |
| Armature|Armature|AC-PL2-CLIMB | 2.0 |  |
| Armature|Armature|AC-PL2-COUNTER | 0.62 |  |
| Armature|Armature|AC-PL2-CROUCH | 4.8 |  |
| Armature|Armature|AC-PL2-CROUCH-WALK | 0.84 |  |
| Armature|Armature|AC-PL2-DASH | 0.52 |  |
| Armature|Armature|AC-PL2-DASH-BACK | 0.52 |  |
| Armature|Armature|AC-PL2-DASH-CUT | 0.88 |  |
| Armature|Armature|AC-PL2-DASH-HAMMER | 0.52 |  |
| Armature|Armature|AC-PL2-DASH-LEFT | 0.52 |  |
| Armature|Armature|AC-PL2-DASH-RIGHT | 0.52 |  |
| Armature|Armature|AC-PL2-DASH-SPEAR | 0.52 |  |
| Armature|Armature|AC-PL2-DEATH | 1.5 |  |
| Armature|Armature|AC-PL2-DEFEAT | 2.4 |  |
| Armature|Armature|AC-PL2-DIVE | 1.04 |  |
| Armature|Armature|AC-PL2-DODGE | 0.8 |  |
| Armature|Armature|AC-PL2-DRINK-CARRY | 2.4 |  |
| Armature|Armature|AC-PL2-DRINK-SERVE | 1.2 |  |
| Armature|Armature|AC-PL2-EAT | 1.8 |  |
| Armature|Armature|AC-PL2-EAT-FOOD | 1.5 |  |
| Armature|Armature|AC-PL2-EAT-MEAT | 1.7 |  |
| Armature|Armature|AC-PL2-EQUIP | 0.7 |  |
| Armature|Armature|AC-PL2-FALL | 0.82 |  |
| Armature|Armature|AC-PL2-FALLRUN | 0.82 |  |
| Armature|Armature|AC-PL2-FALLRUNM | 0.82 |  |
| Armature|Armature|AC-PL2-FARM-HARVEST | 1.3 |  |
| Armature|Armature|AC-PL2-FISH-BASH | 0.84 |  |
| Armature|Armature|AC-PL2-FISH-BASH-LONG | 2.3 |  |
| Armature|Armature|AC-PL2-FISH-CAST | 0.94 |  |
| Armature|Armature|AC-PL2-FISH-CATCH | 1.0 |  |
| Armature|Armature|AC-PL2-FISH-HOOK | 0.42 |  |
| Armature|Armature|AC-PL2-FISH-IDLE | 4.0 |  |
| Armature|Armature|AC-PL2-FISH-REEL | 1.0 |  |
| Armature|Armature|AC-PL2-FLIP | 1.2 |  |
| Armature|Armature|AC-PL2-HAMMER-1 | 1.5 |  |
| Armature|Armature|AC-PL2-HAMMER-2 | 1.76 |  |
| Armature|Armature|AC-PL2-HAMMER-3 | 1.3 |  |
| Armature|Armature|AC-PL2-HAMMER-CUT | 1.1 |  |
| Armature|Armature|AC-PL2-HAMMER-DEFLECT | 0.78 |  |
| Armature|Armature|AC-PL2-HAMMER-FALL | 1.3 |  |
| Armature|Armature|AC-PL2-HAMMER-FINISH | 1.5 |  |
| Armature|Armature|AC-PL2-HAMMER-HEAVY | 1.7 |  |
| Armature|Armature|AC-PL2-HAMMER-PARRY | 0.7 |  |
| Armature|Armature|AC-PL2-HAMMER-READY | 2.0 |  |
| Armature|Armature|AC-PL2-HAMMER-RUN | 1.1 |  |
| Armature|Armature|AC-PL2-HANDS | 0.6 |  |
| Armature|Armature|AC-PL2-HANG-UP | 1.08 |  |
| Armature|Armature|AC-PL2-HAY-LEAP | 1.3 |  |
| Armature|Armature|AC-PL2-HAY-OUT | 1.1 |  |
| Armature|Armature|AC-PL2-HAY-REST | 2.0 |  |
| Armature|Armature|AC-PL2-HIT | 0.42 |  |
| Armature|Armature|AC-PL2-HOE | 0.84 |  |
| Armature|Armature|AC-PL2-HOLDBOW | 0.02 |  |
| Armature|Armature|AC-PL2-HOLDCAN | 0.02 |  |
| Armature|Armature|AC-PL2-HOLDHAMMER | 0.02 |  |
| Armature|Armature|AC-PL2-HOLDHOE | 0.02 |  |
| Armature|Armature|AC-PL2-HOLDROD | 0.02 |  |
| Armature|Armature|AC-PL2-HOLDSPEAR | 0.02 |  |
| Armature|Armature|AC-PL2-HOLDSTAFF | 0.02 |  |
| Armature|Armature|AC-PL2-HOLDSWORD | 0.02 |  |
| Armature|Armature|AC-PL2-IDLE | 4.8 | yes |
| Armature|Armature|AC-PL2-JUMP | 0.5 |  |
| Armature|Armature|AC-PL2-JUMPRUN | 0.5 |  |
| Armature|Armature|AC-PL2-JUMPRUNM | 0.5 |  |
| Armature|Armature|AC-PL2-LAND | 0.96 |  |
| Armature|Armature|AC-PL2-LANDRUN | 0.7 |  |
| Armature|Armature|AC-PL2-LANDRUNM | 0.7 |  |
| Armature|Armature|AC-PL2-LEAP | 1.2 |  |
| Armature|Armature|AC-PL2-LEDGE | 1.36 |  |
| Armature|Armature|AC-PL2-MOP-SWEEP | 1.8 |  |
| Armature|Armature|AC-PL2-OPEN-CHEST | 1.7 |  |
| Armature|Armature|AC-PL2-OPEN-DOOR | 1.3 |  |
| Armature|Armature|AC-PL2-PARRY | 0.46 |  |
| Armature|Armature|AC-PL2-PATRON-ANGRY | 1.6 |  |
| Armature|Armature|AC-PL2-PATRON-HAPPY | 1.5 | yes |
| Armature|Armature|AC-PL2-PATRON-REQUEST | 1.8 |  |
| Armature|Armature|AC-PL2-PAY | 1.2 |  |
| Armature|Armature|AC-PL2-PLANT-SEED | 1.3 |  |
| Armature|Armature|AC-PL2-PLATE | 1.4 |  |
| Armature|Armature|AC-PL2-POUR | 1.6 |  |
| Armature|Armature|AC-PL2-RESPAWN | 2.3 |  |
| Armature|Armature|AC-PL2-RING-BELL | 1.3 |  |
| Armature|Armature|AC-PL2-RUN | 0.7 |  |
| Armature|Armature|AC-PL2-RUN-BACK | 0.6 |  |
| Armature|Armature|AC-PL2-SICK | 2.0 |  |
| Armature|Armature|AC-PL2-SIT | 1.1 | yes |
| Armature|Armature|AC-PL2-SKILL-FIRE | 1.1 |  |
| Armature|Armature|AC-PL2-SKILL-ICE | 1.2 |  |
| Armature|Armature|AC-PL2-SKILL-PORTAL | 1.2 |  |
| Armature|Armature|AC-PL2-SLIDE | 1.0 |  |
| Armature|Armature|AC-PL2-SLIDE-UP | 0.5 |  |
| Armature|Armature|AC-PL2-SPEAR-1 | 0.92 |  |
| Armature|Armature|AC-PL2-SPEAR-2 | 1.02 |  |
| Armature|Armature|AC-PL2-SPEAR-3 | 1.0 |  |
| Armature|Armature|AC-PL2-SPEAR-CUT | 0.92 |  |
| Armature|Armature|AC-PL2-SPEAR-DEFLECT | 0.7 |  |
| Armature|Armature|AC-PL2-SPEAR-FALL | 1.1 |  |
| Armature|Armature|AC-PL2-SPEAR-FINISH | 1.3 |  |
| Armature|Armature|AC-PL2-SPEAR-HEAVY | 1.1 |  |
| Armature|Armature|AC-PL2-SPEAR-PARRY | 0.64 |  |
| Armature|Armature|AC-PL2-SPEAR-READY | 1.8 |  |
| Armature|Armature|AC-PL2-SPEAR-RUN | 0.86 |  |
| Armature|Armature|AC-PL2-SPRINT | 0.56 |  |
| Armature|Armature|AC-PL2-STAFF-CAST | 0.62 |  |
| Armature|Armature|AC-PL2-STAFF-HOLD | 2.0 |  |
| Armature|Armature|AC-PL2-STAGGER | 1.1 |  |
| Armature|Armature|AC-PL2-STAND | 1.0 |  |
| Armature|Armature|AC-PL2-STARTRUN | 0.48 |  |
| Armature|Armature|AC-PL2-STIR | 1.0 | yes |
| Armature|Armature|AC-PL2-STOPL | 1.2 |  |
| Armature|Armature|AC-PL2-STOPR | 1.2 |  |
| Armature|Armature|AC-PL2-SWIM | 1.62 |  |
| Armature|Armature|AC-PL2-SWIM-DIVE | 1.3 |  |
| Armature|Armature|AC-PL2-SWIM-IDLE | 2.0 |  |
| Armature|Armature|AC-PL2-SWIM-UNDER | 1.96 |  |
| Armature|Armature|AC-PL2-SWORD-1 | 0.84 |  |
| Armature|Armature|AC-PL2-SWORD-2 | 0.82 |  |
| Armature|Armature|AC-PL2-SWORD-3 | 1.04 |  |
| Armature|Armature|AC-PL2-SWORD-DEFLECT | 0.7 |  |
| Armature|Armature|AC-PL2-SWORD-FALL | 1.1 |  |
| Armature|Armature|AC-PL2-SWORD-FINISH | 1.3 |  |
| Armature|Armature|AC-PL2-SWORD-HEAVY | 1.0 |  |
| Armature|Armature|AC-PL2-SWORD-PARRY | 0.64 |  |
| Armature|Armature|AC-PL2-SWORD-READY | 1.8 |  |
| Armature|Armature|AC-PL2-SWORD-RUN | 0.82 |  |
| Armature|Armature|AC-PL2-SWORD-SPIN | 1.12 |  |
| Armature|Armature|AC-PL2-SWORD-TURN | 0.92 |  |
| Armature|Armature|AC-PL2-TENDERISE | 0.7 |  |
| Armature|Armature|AC-PL2-TURNL | 0.92 | yes |
| Armature|Armature|AC-PL2-TURNR | 0.92 |  |
| Armature|Armature|AC-PL2-USE-POTION | 1.3 |  |
| Armature|Armature|AC-PL2-VAULT | 1.0 |  |
| Armature|Armature|AC-PL2-VICTORY | 2.0 |  |
| Armature|Armature|AC-PL2-WALK | 0.84 |  |
| Armature|Armature|AC-PL2-WALL-LEFT | 0.6 |  |
| Armature|Armature|AC-PL2-WALL-RIGHT | 0.6 |  |
| Armature|Armature|AC-PL2-WALL-RUN-LEFT | 1.04 |  |
| Armature|Armature|AC-PL2-WALL-RUN-RIGHT | 1.04 |  |
| Armature|Armature|AC-PL2-WASH-SCRUB | 0.8 |  |
| Armature|Armature|AC-PL2-WATER | 1.24 |  |

Shape-key actions have the same clip names prefixed `Key|Armature|`; durations are recorded individually in `probe.json`.

### Lyra: 52 bones; 296 Blender actions; 148 armature clips plus same-count shape-key actions

Bone names: Hips, Spine, Chest, UpperChest, Neck, Head, Shoulder.L, UpperArm.L, Forearm.L, Hand.L, Thumb1.L, Thumb2.L, Thumb3.L, Index1.L, Index2.L, Index3.L, Middle1.L, Middle2.L, Middle3.L, Ring1.L, Ring2.L, Ring3.L, Little1.L, Little2.L, Little3.L, Shoulder.R, UpperArm.R, Forearm.R, Hand.R, Thumb1.R, Thumb2.R, Thumb3.R, Index1.R, Index2.R, Index3.R, Middle1.R, Middle2.R, Middle3.R, Ring1.R, Ring2.R, Ring3.R, Little1.R, Little2.R, Little3.R, Thigh.L, Shin.L, Foot.L, Toe.L, Thigh.R, Shin.R, Foot.R, Toe.R

| Armature clip | Duration (s) | Exported |
|---|---:|---|
| Armature|Armature|AC-PL2-ARROW-LOOSE | 0.62 |  |
| Armature|Armature|AC-PL2-BAR-IDLE | 4.0 | yes |
| Armature|Armature|AC-PL2-BLOCK-HIT | 0.36 |  |
| Armature|Armature|AC-PL2-BLOCK-IDLE | 2.4 |  |
| Armature|Armature|AC-PL2-BOW-DRAW | 1.0 |  |
| Armature|Armature|AC-PL2-BOW-RELEASE | 0.5 |  |
| Armature|Armature|AC-PL2-BUTCHER-CUT | 1.3 |  |
| Armature|Armature|AC-PL2-CARRY-IDLE | 2.4 |  |
| Armature|Armature|AC-PL2-CARRY-WALK | 0.88 |  |
| Armature|Armature|AC-PL2-CHOP | 0.84 |  |
| Armature|Armature|AC-PL2-CLIMB | 2.0 |  |
| Armature|Armature|AC-PL2-COUNTER | 0.62 |  |
| Armature|Armature|AC-PL2-CROUCH | 5.3 |  |
| Armature|Armature|AC-PL2-CROUCH-WALK | 0.88 |  |
| Armature|Armature|AC-PL2-DASH | 0.52 |  |
| Armature|Armature|AC-PL2-DASH-BACK | 0.52 |  |
| Armature|Armature|AC-PL2-DASH-CUT | 0.88 |  |
| Armature|Armature|AC-PL2-DASH-HAMMER | 0.52 |  |
| Armature|Armature|AC-PL2-DASH-LEFT | 0.52 |  |
| Armature|Armature|AC-PL2-DASH-RIGHT | 0.52 |  |
| Armature|Armature|AC-PL2-DASH-SPEAR | 0.52 |  |
| Armature|Armature|AC-PL2-DEATH | 1.5 |  |
| Armature|Armature|AC-PL2-DEFEAT | 2.4 |  |
| Armature|Armature|AC-PL2-DIVE | 1.04 |  |
| Armature|Armature|AC-PL2-DODGE | 0.8 |  |
| Armature|Armature|AC-PL2-DRINK-CARRY | 2.4 |  |
| Armature|Armature|AC-PL2-DRINK-SERVE | 1.2 |  |
| Armature|Armature|AC-PL2-EAT | 1.8 |  |
| Armature|Armature|AC-PL2-EAT-FOOD | 1.5 |  |
| Armature|Armature|AC-PL2-EAT-MEAT | 1.7 |  |
| Armature|Armature|AC-PL2-EQUIP | 0.7 |  |
| Armature|Armature|AC-PL2-FALL | 0.82 |  |
| Armature|Armature|AC-PL2-FALLRUN | 0.82 |  |
| Armature|Armature|AC-PL2-FALLRUNM | 0.82 |  |
| Armature|Armature|AC-PL2-FARM-HARVEST | 1.3 |  |
| Armature|Armature|AC-PL2-FISH-BASH | 0.84 |  |
| Armature|Armature|AC-PL2-FISH-BASH-LONG | 2.3 |  |
| Armature|Armature|AC-PL2-FISH-CAST | 0.94 |  |
| Armature|Armature|AC-PL2-FISH-CATCH | 1.0 |  |
| Armature|Armature|AC-PL2-FISH-HOOK | 0.42 |  |
| Armature|Armature|AC-PL2-FISH-IDLE | 4.0 |  |
| Armature|Armature|AC-PL2-FISH-REEL | 1.0 |  |
| Armature|Armature|AC-PL2-FLIP | 1.2 |  |
| Armature|Armature|AC-PL2-HAMMER-1 | 1.5 |  |
| Armature|Armature|AC-PL2-HAMMER-2 | 1.76 |  |
| Armature|Armature|AC-PL2-HAMMER-3 | 1.3 |  |
| Armature|Armature|AC-PL2-HAMMER-CUT | 1.1 |  |
| Armature|Armature|AC-PL2-HAMMER-DEFLECT | 0.78 |  |
| Armature|Armature|AC-PL2-HAMMER-FALL | 1.3 |  |
| Armature|Armature|AC-PL2-HAMMER-FINISH | 1.5 |  |
| Armature|Armature|AC-PL2-HAMMER-HEAVY | 1.7 |  |
| Armature|Armature|AC-PL2-HAMMER-PARRY | 0.7 |  |
| Armature|Armature|AC-PL2-HAMMER-READY | 2.0 |  |
| Armature|Armature|AC-PL2-HAMMER-RUN | 1.1 |  |
| Armature|Armature|AC-PL2-HANG-UP | 1.08 |  |
| Armature|Armature|AC-PL2-HAY-LEAP | 1.3 |  |
| Armature|Armature|AC-PL2-HAY-OUT | 1.1 |  |
| Armature|Armature|AC-PL2-HAY-REST | 2.0 |  |
| Armature|Armature|AC-PL2-HIT | 0.42 |  |
| Armature|Armature|AC-PL2-HOE | 0.84 |  |
| Armature|Armature|AC-PL2-HOLDBOW | 0.02 |  |
| Armature|Armature|AC-PL2-HOLDCAN | 0.02 |  |
| Armature|Armature|AC-PL2-HOLDHAMMER | 0.02 |  |
| Armature|Armature|AC-PL2-HOLDHOE | 0.02 |  |
| Armature|Armature|AC-PL2-HOLDROD | 0.02 |  |
| Armature|Armature|AC-PL2-HOLDSPEAR | 0.02 |  |
| Armature|Armature|AC-PL2-HOLDSTAFF | 0.02 |  |
| Armature|Armature|AC-PL2-HOLDSWORD | 0.02 |  |
| Armature|Armature|AC-PL2-IDLE | 5.3 | yes |
| Armature|Armature|AC-PL2-JUMP | 0.5 |  |
| Armature|Armature|AC-PL2-JUMPRUN | 0.5 |  |
| Armature|Armature|AC-PL2-JUMPRUNM | 0.5 |  |
| Armature|Armature|AC-PL2-LAND | 0.96 |  |
| Armature|Armature|AC-PL2-LANDRUN | 0.68 |  |
| Armature|Armature|AC-PL2-LANDRUNM | 0.68 |  |
| Armature|Armature|AC-PL2-LEAP | 1.2 |  |
| Armature|Armature|AC-PL2-LEDGE | 1.36 |  |
| Armature|Armature|AC-PL2-MOP-SWEEP | 1.8 |  |
| Armature|Armature|AC-PL2-OPEN-CHEST | 1.7 |  |
| Armature|Armature|AC-PL2-OPEN-DOOR | 1.3 |  |
| Armature|Armature|AC-PL2-PARRY | 0.46 |  |
| Armature|Armature|AC-PL2-PATRON-ANGRY | 1.6 |  |
| Armature|Armature|AC-PL2-PATRON-HAPPY | 1.5 | yes |
| Armature|Armature|AC-PL2-PATRON-REQUEST | 1.8 |  |
| Armature|Armature|AC-PL2-PAY | 1.2 |  |
| Armature|Armature|AC-PL2-PLANT-SEED | 1.3 |  |
| Armature|Armature|AC-PL2-PLATE | 1.4 |  |
| Armature|Armature|AC-PL2-POUR | 1.6 |  |
| Armature|Armature|AC-PL2-RESPAWN | 2.3 |  |
| Armature|Armature|AC-PL2-RING-BELL | 1.3 |  |
| Armature|Armature|AC-PL2-RUN | 0.68 |  |
| Armature|Armature|AC-PL2-RUN-BACK | 0.56 |  |
| Armature|Armature|AC-PL2-SICK | 2.0 |  |
| Armature|Armature|AC-PL2-SIT | 1.1 | yes |
| Armature|Armature|AC-PL2-SKILL-FIRE | 1.1 |  |
| Armature|Armature|AC-PL2-SKILL-ICE | 1.2 |  |
| Armature|Armature|AC-PL2-SKILL-PORTAL | 1.2 |  |
| Armature|Armature|AC-PL2-SLIDE | 1.0 |  |
| Armature|Armature|AC-PL2-SLIDE-UP | 0.5 |  |
| Armature|Armature|AC-PL2-SPEAR-1 | 0.92 |  |
| Armature|Armature|AC-PL2-SPEAR-2 | 1.02 |  |
| Armature|Armature|AC-PL2-SPEAR-3 | 1.0 |  |
| Armature|Armature|AC-PL2-SPEAR-CUT | 0.92 |  |
| Armature|Armature|AC-PL2-SPEAR-DEFLECT | 0.7 |  |
| Armature|Armature|AC-PL2-SPEAR-FALL | 1.1 |  |
| Armature|Armature|AC-PL2-SPEAR-FINISH | 1.3 |  |
| Armature|Armature|AC-PL2-SPEAR-HEAVY | 1.1 |  |
| Armature|Armature|AC-PL2-SPEAR-PARRY | 0.64 |  |
| Armature|Armature|AC-PL2-SPEAR-READY | 1.8 |  |
| Armature|Armature|AC-PL2-SPEAR-RUN | 0.86 |  |
| Armature|Armature|AC-PL2-SPRINT | 0.56 |  |
| Armature|Armature|AC-PL2-STAFF-CAST | 0.62 |  |
| Armature|Armature|AC-PL2-STAFF-HOLD | 2.0 |  |
| Armature|Armature|AC-PL2-STAGGER | 1.1 |  |
| Armature|Armature|AC-PL2-STAND | 1.0 |  |
| Armature|Armature|AC-PL2-STARTRUN | 0.56 |  |
| Armature|Armature|AC-PL2-STIR | 1.0 | yes |
| Armature|Armature|AC-PL2-STOPL | 1.08 |  |
| Armature|Armature|AC-PL2-STOPR | 1.08 |  |
| Armature|Armature|AC-PL2-SWIM | 1.4 |  |
| Armature|Armature|AC-PL2-SWIM-DIVE | 1.3 |  |
| Armature|Armature|AC-PL2-SWIM-IDLE | 1.6 |  |
| Armature|Armature|AC-PL2-SWIM-UNDER | 1.76 |  |
| Armature|Armature|AC-PL2-SWORD-1 | 0.84 |  |
| Armature|Armature|AC-PL2-SWORD-2 | 0.82 |  |
| Armature|Armature|AC-PL2-SWORD-3 | 1.04 |  |
| Armature|Armature|AC-PL2-SWORD-DEFLECT | 0.7 |  |
| Armature|Armature|AC-PL2-SWORD-FALL | 1.1 |  |
| Armature|Armature|AC-PL2-SWORD-FINISH | 1.3 |  |
| Armature|Armature|AC-PL2-SWORD-HEAVY | 1.0 |  |
| Armature|Armature|AC-PL2-SWORD-PARRY | 0.64 |  |
| Armature|Armature|AC-PL2-SWORD-READY | 1.8 |  |
| Armature|Armature|AC-PL2-SWORD-RUN | 0.82 |  |
| Armature|Armature|AC-PL2-SWORD-SPIN | 1.12 |  |
| Armature|Armature|AC-PL2-SWORD-TURN | 0.92 |  |
| Armature|Armature|AC-PL2-TENDERISE | 0.7 |  |
| Armature|Armature|AC-PL2-TURNL | 0.58 | yes |
| Armature|Armature|AC-PL2-TURNR | 0.58 |  |
| Armature|Armature|AC-PL2-USE-POTION | 1.3 |  |
| Armature|Armature|AC-PL2-VAULT | 1.0 |  |
| Armature|Armature|AC-PL2-VICTORY | 2.0 |  |
| Armature|Armature|AC-PL2-WALK | 0.88 |  |
| Armature|Armature|AC-PL2-WALL-LEFT | 0.6 |  |
| Armature|Armature|AC-PL2-WALL-RIGHT | 0.6 |  |
| Armature|Armature|AC-PL2-WALL-RUN-LEFT | 1.04 |  |
| Armature|Armature|AC-PL2-WALL-RUN-RIGHT | 1.04 |  |
| Armature|Armature|AC-PL2-WASH-SCRUB | 0.8 |  |
| Armature|Armature|AC-PL2-WATER | 1.24 |  |

Shape-key actions have the same clip names prefixed `Key|Armature|`; durations are recorded individually in `probe.json`.

## FBX mesh inventory

| Source | Mesh vertices | Rig bones | Extra bones |
|---|---:|---:|---:|
| CH-01/CH_01_Brakk.fbx | 6529, 178 | 52 | 0 |
| CH-01/Hair/CAST-FACIAL-HAIR-01-STUBBLE.fbx | 2714 | 52 | 0 |
| CH-01/Hair/CAST-FACIAL-HAIR-02-SHORT-BEARD.fbx | 2752 | 52 | 0 |
| CH-01/Hair/CAST-FACIAL-HAIR-03-FULL-BEARD.fbx | 2922 | 64 | 12 |
| CH-01/Hair/CAST-FACIAL-HAIR-04-MOUSTACHE.fbx | 290 | 52 | 0 |
| CH-01/Hair/CAST-FACIAL-HAIR-05-GOATEE.fbx | 2018 | 56 | 4 |
| CH-01/Hair/CAST-FACIAL-HAIR-06-FORKED-BEARD.fbx | 3253 | 60 | 8 |
| CH-01/Hair/CAST-FACIAL-HAIR-07-BRAIDED-BEARD.fbx | 4249 | 64 | 12 |
| CH-01/Hair/CAST-FACIAL-HAIR-08-SIDEBURNS.fbx | 1785 | 52 | 0 |
| CH-01/Hair/CAST-HAIR-01-SHORT-CROP.fbx | 3862 | 60 | 8 |
| CH-01/Hair/CAST-HAIR-02-LONG-WAVES.fbx | 3894 | 76 | 24 |
| CH-01/Hair/CAST-HAIR-03-SIDE-BRAID.fbx | 4013 | 56 | 4 |
| CH-01/Hair/CAST-HAIR-04-TWIN-BRAIDS.fbx | 4349 | 60 | 8 |
| CH-01/Hair/CAST-HAIR-05-TOPKNOT.fbx | 3218 | 56 | 4 |
| CH-01/Hair/CAST-HAIR-06-TEXTURED-CURLS.fbx | 3756 | 64 | 12 |
| CH-01/Hair/CAST-HAIR-07-SWEPT-UNDERCUT.fbx | 2858 | 60 | 8 |
| CH-01/Hair/CAST-HAIR-08-SHOULDER-BOB.fbx | 2973 | 68 | 16 |
| CH-01/Wardrobe/CAST-CH-01-FIELD-FOOTWEAR.fbx | 4766 | 52 | 0 |
| CH-01/Wardrobe/CAST-CH-01-FIELD-HEADWEAR.fbx | 3194 | 52 | 0 |
| CH-01/Wardrobe/CAST-CH-01-FIELD-LOWER.fbx | 3390 | 52 | 0 |
| CH-01/Wardrobe/CAST-CH-01-FIELD-TOP.fbx | 4076 | 52 | 0 |
| CH-01/Wardrobe/CAST-CH-01-NOBLE-FOOTWEAR.fbx | 3795 | 52 | 0 |
| CH-01/Wardrobe/CAST-CH-01-NOBLE-HEADWEAR.fbx | 654 | 52 | 0 |
| CH-01/Wardrobe/CAST-CH-01-NOBLE-LOWER.fbx | 2810 | 52 | 0 |
| CH-01/Wardrobe/CAST-CH-01-NOBLE-TOP.fbx | 3661 | 52 | 0 |
| CH-01/Wardrobe/CAST-CH-01-TAVERN-FOOTWEAR.fbx | 4092 | 52 | 0 |
| CH-01/Wardrobe/CAST-CH-01-TAVERN-HEADWEAR.fbx | 1080 | 52 | 0 |
| CH-01/Wardrobe/CAST-CH-01-TAVERN-LOWER.fbx | 3172 | 52 | 0 |
| CH-01/Wardrobe/CAST-CH-01-TAVERN-TOP.fbx | 3413 | 52 | 0 |
| CH-02/CH_02_Lyra.fbx | 2799, 210 | 52 | 0 |
| CH-02/Hair/CAST-HAIR-01-SHORT-CROP.fbx | 3554 | 60 | 8 |
| CH-02/Hair/CAST-HAIR-02-LONG-WAVES.fbx | 4097 | 76 | 24 |
| CH-02/Hair/CAST-HAIR-03-SIDE-BRAID.fbx | 3927 | 56 | 4 |
| CH-02/Hair/CAST-HAIR-04-TWIN-BRAIDS.fbx | 4383 | 60 | 8 |
| CH-02/Hair/CAST-HAIR-05-TOPKNOT.fbx | 3177 | 56 | 4 |
| CH-02/Hair/CAST-HAIR-06-TEXTURED-CURLS.fbx | 3912 | 76 | 24 |
| CH-02/Hair/CAST-HAIR-07-SWEPT-UNDERCUT.fbx | 2649 | 60 | 8 |
| CH-02/Hair/CAST-HAIR-08-SHOULDER-BOB.fbx | 3033 | 76 | 24 |
| CH-02/Wardrobe/CAST-CH-02-FIELD-FOOTWEAR.fbx | 4324 | 52 | 0 |
| CH-02/Wardrobe/CAST-CH-02-FIELD-HEADWEAR.fbx | 2851 | 52 | 0 |
| CH-02/Wardrobe/CAST-CH-02-FIELD-LOWER.fbx | 3814 | 52 | 0 |
| CH-02/Wardrobe/CAST-CH-02-FIELD-TOP.fbx | 4060 | 52 | 0 |
| CH-02/Wardrobe/CAST-CH-02-NOBLE-FOOTWEAR.fbx | 3802 | 52 | 0 |
| CH-02/Wardrobe/CAST-CH-02-NOBLE-HEADWEAR.fbx | 1231 | 52 | 0 |
| CH-02/Wardrobe/CAST-CH-02-NOBLE-LOWER.fbx | 3192 | 52 | 0 |
| CH-02/Wardrobe/CAST-CH-02-NOBLE-TOP.fbx | 3499 | 52 | 0 |
| CH-02/Wardrobe/CAST-CH-02-TAVERN-FOOTWEAR.fbx | 3786 | 52 | 0 |
| CH-02/Wardrobe/CAST-CH-02-TAVERN-HEADWEAR.fbx | 921 | 52 | 0 |
| CH-02/Wardrobe/CAST-CH-02-TAVERN-LOWER.fbx | 3792 | 52 | 0 |
| CH-02/Wardrobe/CAST-CH-02-TAVERN-TOP.fbx | 3302 | 52 | 0 |

## Runtime GLBs

| GLB | bytes | re-imported vertices | weighted |
|---|---:|---:|---:|
| brakk.glb | 4743436 | 6780 | 6780 |
| lyra.glb | 3751872 | 3964 | 3964 |
| brakk_beard_01_stubble.glb | 391784 | 5294 | 5294 |
| brakk_beard_02_short_beard.glb | 373940 | 4710 | 4710 |
| brakk_beard_03_full_beard.glb | 394724 | 5068 | 5068 |
| brakk_beard_04_moustache.glb | 134312 | 610 | 610 |
| brakk_beard_05_goatee.glb | 310380 | 3643 | 3643 |
| brakk_beard_06_forked_beard.glb | 431620 | 5709 | 5709 |
| brakk_beard_07_braided_beard.glb | 586416 | 8494 | 8494 |
| brakk_beard_08_sideburns.glb | 275312 | 3026 | 3026 |
| brakk_field_footwear.glb | 983056 | 7650 | 7650 |
| brakk_field_headwear.glb | 821264 | 6050 | 6050 |
| brakk_field_lower.glb | 1710216 | 5406 | 5406 |
| brakk_field_top.glb | 1805720 | 6955 | 6955 |
| brakk_hair_01_short_crop.glb | 475180 | 6409 | 6409 |
| brakk_hair_02_long_waves.glb | 463464 | 6153 | 6153 |
| brakk_hair_03_side_braid.glb | 515468 | 7151 | 7151 |
| brakk_hair_04_twin_braids.glb | 583736 | 8403 | 8403 |
| brakk_hair_05_topknot.glb | 408696 | 5264 | 5264 |
| brakk_hair_06_textured_curls.glb | 502164 | 6923 | 6923 |
| brakk_hair_07_swept_undercut.glb | 363196 | 4467 | 4467 |
| brakk_hair_08_shoulder_bob.glb | 376556 | 4690 | 4690 |
| brakk_noble_footwear.glb | 848448 | 5855 | 5855 |
| brakk_noble_headwear.glb | 462772 | 1480 | 1480 |
| brakk_noble_lower.glb | 1681900 | 4358 | 4358 |
| brakk_noble_top.glb | 1809500 | 6129 | 6129 |
| brakk_tavern_footwear.glb | 1007332 | 7472 | 7472 |
| brakk_tavern_headwear.glb | 489328 | 1676 | 1676 |
| brakk_tavern_lower.glb | 1624868 | 4674 | 4674 |
| brakk_tavern_top.glb | 1625016 | 5837 | 5837 |
| lyra_field_footwear.glb | 992552 | 7449 | 7449 |
| lyra_field_headwear.glb | 668620 | 4334 | 4334 |
| lyra_field_lower.glb | 1699288 | 6148 | 6148 |
| lyra_field_top.glb | 1649504 | 6269 | 6269 |
| lyra_hair_01_short_crop.glb | 445300 | 5896 | 5896 |
| lyra_hair_02_long_waves.glb | 491584 | 6638 | 6638 |
| lyra_hair_03_side_braid.glb | 513992 | 7133 | 7133 |
| lyra_hair_04_twin_braids.glb | 587596 | 8462 | 8462 |
| lyra_hair_05_topknot.glb | 406632 | 5226 | 5226 |
| lyra_hair_06_textured_curls.glb | 529416 | 7407 | 7407 |
| lyra_hair_07_swept_undercut.glb | 344948 | 4154 | 4154 |
| lyra_hair_08_shoulder_bob.glb | 379564 | 4728 | 4728 |
| lyra_noble_footwear.glb | 862588 | 5699 | 5699 |
| lyra_noble_headwear.glb | 564184 | 2762 | 2762 |
| lyra_noble_lower.glb | 1386312 | 4604 | 4604 |
| lyra_noble_top.glb | 1619712 | 5576 | 5576 |
| lyra_tavern_footwear.glb | 896816 | 6083 | 6083 |
| lyra_tavern_headwear.glb | 474752 | 1539 | 1539 |
| lyra_tavern_lower.glb | 1494384 | 5778 | 5778 |
| lyra_tavern_top.glb | 1417776 | 5294 | 5294 |

Preview files: `previews/brakk.png`, `previews/lyra.png`, `previews/brakk_other.png`, `previews/lyra_other.png`; field examples: `previews/brakk_field.png`, `previews/lyra_field.png`. Field examples were visually checked in an idle pose, not every combination or animation.

Build scripts: `scripts/probe.py`, `rig_comparison.py`, `export_bodies.py`, `export_accessories.py`, `validate.py`, `preview.py`, `preview_assembled.py`, and `publish_manifest.py`. The existing pack writes to `web/assets/models`; copies were byte-verified there. The cast manifest remains separate from the static asset manifest.
