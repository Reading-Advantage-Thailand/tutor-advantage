# Lesson Arcade

Each game has a separate illustration language and an interaction a student can
learn from watching one example. Keep prompt, controls, warning, and reward
visible independently of the animated art.

| Game | Visual direction | Danger and reward |
| --- | --- | --- |
| Dragon Flight | Full-bleed sky, a large word and gate timer above, and two equal answer buttons aligned with the portals below. | The lead dragon reacts to the flight outcome. A new companion joins the formation on a rescue. The flock celebrates after crossing the storm or takes a safer route around it. |
| Wizard vs Zombie | A side view of a moonlit aqueduct. The wizard runs toward a broken bridge, cart or tangle of vines. Two fixed translation buttons appear as the action slows. | The crystal on the staff directs a spell at the obstacle. A miss lets the horde close in. The final rune releases a wave through the horde, then the camera moves in as the wizard smiles and lifts the staff. The result shares the screen with this pose. |
| Enchanted Library | Three flames light the owl’s reading room. Each word gives the reader one choice of book. A single pass preserves a flame and reveals the translation. | A rescued book opens into a paper bird, rabbit or whale on its way to the stamp desk. A mistake lets the ghost steal a flame and leaves a splash of ink. Three consecutive rescues light a constellation in the window and restore one spent flame. The final pop-up book reflects the actual collection. |
| Rune Match | A horned glass guardian and two casting stones face one another in an observatory. Children choose an English rune and commit to a translation below the arena. | One correct pair launches a bolt into the guardian’s core. On a warned turn a shield catches the incoming shard and sends it back. A mismatch costs one of three hearts, reveals the pair and redeals both rows. Recovering a missed pair can break a crystal. Lesson points come from first attempts. |
| Castle Defense | In a fixed isometric view, two bridges mark the top of the field. The roads wind down past the left and right towers and meet at the castle at the foot of the map. | Raiders march and towers fire while the student reads. Finishing a sentence unlocks an upgrade for the left or right tower. Shots, hits and damage to the gate follow the same clock in 3D and 2D. |
| Potion Rush | Low-poly anime customers visit a wooden apothecary counter. An amber window lights the faceted kettle. Word ingredients arrive on a conveyor below the order. | Each word goes into the one pot. A mistake spoils the brew. Completing the sentence produces a bottle to deliver to the customer's hand. |
| Rune Forge Chamber | A vaulted stone forge with an ember hearth, obsidian-and-brass anvil, and floating crystal relic. Accepted words fill a two-line strip above a four-choice rune tray. | Correct rune strikes heat the hearth and evolve the relic through four stages. A wrong tap gently cools the fire without erasing forged words. Completing a sentence quenches the relic onto the trophy rack. |

The viewport controls crop and scale independently of the source art. Play
buttons are semantic and the lesson text is selectable HTML. Keep feedback
localized, use short transform and opacity animations, and communicate the same
state in reduced motion. Classroom demo and phone share the same game scene.

HTML targets use the model's IDs. Three.js projects world anchors to CSS
percentages for placing the controls. When the canvas unloads, those positions
return to the game's 2D layout and the same controls still work. Dragon Flight
and Wizard vs Zombie keep their answer buttons independent of camera and graphics quality. The class
countdown and Solo start use a short example without starting a scored round.
In Wizard Solo, crossing the practice bridge carries the same scene into the
first Lesson word at the next obstacle. The round clock starts at that crossing.
Dragon Flight deals ten gates. Short lessons deal another shuffled pass through
the same words. Each correct gate earns one Lesson point and rescues one dragon.
Six rescues open the storm in the 3.2-second finale after the tenth gate.
Both renderers use the same elapsed time.
Rune includes both match taps. Castle and Potion demonstrate the transition
from the final word to the gate or bottle handoff. Both sentence rounds keep the
answer row stable as accepted words fill a two-line scrolling strip.

Art is original ImageGen work. For each game use a landscape environment and a
transparent 2×2 atlas. Produce the compact crop, wide crop, character-led cover,
and trimmed sprites by passing the source manifest to
`node scripts/build-lesson-arcade-art.mjs <imagegen-sources.json>`. The script
publishes identical v3 WebP assets into both apps.

## Three.js

The worlds render original procedural geometry from the same game state the
HTML controls use. Game rules and the round clock run independently
of rendering. When WebGL 2 is unavailable or the context is lost, the illustrated
scene takes over and the player can finish the round.

Dragon Flight loads its Blender-authored lead dragon from
`/games/v3/dragon-flight/hero-animated.glb` in both apps. The filename gives
cache-first clients a fresh copy for the animation update. The procedural dragon
is visible while the GLB loads and remains available if it cannot load. The exported
model faces −Z in Three.js and exposes `Head`, `Wing_L`, `Wing_R`, and the `Smile`,
`Surprise`, and `Blink` shape keys. The rig includes two tail joints and five
in-place actions: `Cruise`, `Launch`, `Glide`, `GustRecover`, and `WingShow`.
Three.js follows the flight paths and samples the pose at the current game time.
The 2D scene uses the same presentation clock and cue boundaries. Gate contact
is 430 ms and a new companion joins by 620 ms. Graphics changes keep the
clock running through the storm encounter.

The graphics menu in the game HUD remembers the player's choice. The 2D
setting turns off the canvas without interrupting play. Auto
targets the low profile for data saving, limited device hints, or touch devices
without memory information. Low renders at up to 0.7 drawing pixels per CSS
pixel with a 250,000-pixel ceiling, a 24 FPS cap, simpler geometry, and no
multisample antialiasing. High caps at 1.5 drawing pixels per CSS pixel and
1,400,000 pixels. The canvas never changes HTML text size or input targets.

Use the open-source [Three.js Graphics Builder](https://github.com/majidmanzarpour/threejs-game-skills/tree/main/skills/threejs-aaa-graphics-builder)
for modelling, camera, and level of detail, and [Three.js Debug Profiler](https://github.com/majidmanzarpour/threejs-game-skills/tree/main/skills/threejs-debug-profiler)
to compare draw calls, triangles, and buffer sizes in a fixed viewport. The
[Smoke-Testing Web Games](https://github.com/abagames/agentic-gamedev-skills/tree/main/.agents/skills/smoke-testing-web-games)
workflow covers load, idle and real input.

[Directing Game Visuals](https://github.com/abagames/agentic-gamedev-skills/blob/main/.agents/skills/directing-game-visuals/SKILL.md) ·
[Maximizing Game Feel](https://github.com/abagames/agentic-gamedev-skills/blob/main/.agents/skills/maximizing-game-feel/SKILL.md)
