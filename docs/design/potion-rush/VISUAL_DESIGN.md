# Potion Rush

The original conveyor in commit `52317a4` supplies words as ingredients. The Lesson game uses one pot and one customer. Players read the order, tap ingredients or drop them into the kettle in sentence order, then hand the bottle to the customer. Adding a wrong word spoils the batch. Emptying it keeps the customer, deadline and credit for positions already reached. The belt advances between words and holds its choices within reach while the player reads.

## Art workflow

1. Block out a customer at the final camera angle. Check the silhouette of the hair, ears and headwear against the wall and the mouth of the pot against the countertop.
2. Shape the face with a few planes, then paint the lashes, iris, cheeks and two expressions on those planes. Model the garment hems, sleeves and hair tips where they change the silhouette. The three customers use the same articulated rig with distinct headwear, hair details and palettes.
3. Author flat colour regions on the Three.js meshes. Batch static props by material. The live customer can look toward the kettle and extend a hand. The served bottle ends its arc at that hand.
4. Render the actual counter in the gameplay camera to produce the compact WebP posters for the 2D fallback. The mobile and teacher clients share the same models and interaction coordinates.

Lacruzo demonstrates the corresponding Blender workflow from head and hair blocking through UVs and hand painting. The open-source Blender Low Poly Modelling Skill documents a silhouette-first, palette-based approach to budgeting and reviewing props. [Character tutorial](https://www.youtube.com/watch?v=-XYryP_GU8o) · [Low-poly skill](https://github.com/ozanzeng/blender-LPM-skill)

## Visual feedback

| Player action | Counter response |
| --- | --- |
| Add a word | An herb, mushroom, crystal or small vial travels into the kettle and changes the brew. |
| Add a wrong word | The mixture turns plum, smoke appears and the controls offer to empty the kettle. |
| Finish the sentence | A corked golden bottle appears above the rim. |
| Serve | The customer smiles and reaches for the bottle. Service time is recorded when the game accepts the action. |

Review the full order on a 320 px screen, including a spoiled batch, a retry and handoff. Verify that graphics changes keep the current order, and that a served order contributes to the customer ranking after the ten-point Lesson limit.
