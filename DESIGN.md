# SilkyList

The world is Kanchipuram silk: a saturated body cloth with a contrast border, and shot threads that change colour with direction.

- **Colour.** Six cloths in `public/silk.mjs`, each with a ground, text, border and deep tone. The page takes the colour of the cloth being drawn or viewed. There is no neutral theme and no black canvas.
- **Border as toolbox.** The contrast border under the loom holds every tool. Threads are two-tone hanks, cloths are swatches with their own border, symmetry is drawn as petals.
- **Shelf.** Projects are folded cloths in an uneven stack. Reaching for one unfolds it. Without hover, or on narrow screens, they hang open.
- **Type.** Anek Latin only. Its width axis is the signature: titles are narrow when folded and spread when open, and the breathing words widen with the breath.
- **Thread engine.** `public/weave.mjs`. Each point drifts 150 steps through a field that depends only on the stroke, so any drawing replays identically at any size or speed. Lines add up in a float texture, then a shader lights them as opaque thread on cloth. Undo draws the same lines with subtraction.
- **Motion.** Light follows the pointer. Silk settles after release, unravels on undo and slides off on Clear. With reduced motion every one of these is immediate.
- **Sound.** Off until turned on. Each cloth plays its own five-note scale.
- **Avoid.** Black with neon glow, cream paper, card grids, decorative patterns that are not the visitor's silk, streaks or guilt mechanics.
