# WNI Simulator visual system

The user-approved tabletop direction is the visual authority. The interface is an operating game surface with a playful physical board at its center.

## Tokens

- Light UI: paper #f7f7f2, card #fffdf7, ink #183229, muted ink #53665c, forest #245e46.
- Dark UI: deep-forest paper #111e19, card #13231b, ivory ink #f1f0df, muted mint #b8c6bc, mint #8ecba7.
- The printed perimeter tiles, dice, and pawns keep their physical colors in both themes. In dark mode the board center becomes deep forest for night comfort, while geography colors remain semantic rather than decorative.
- Supporting island bands: pale sage, ochre, dusty blue, coral, plum. These encode game geography, never arbitrary UI emphasis.
- Font: self-hosted Outfit for display, self-hosted DM Sans for readable UI. Display is round, heavy, compact; body is clear and moderately spaced.
- Spacing: 4, 8, 12, 16, 20, 24, 32, 48 pixels. Paper sections use 20–24px padding.
- Radii: 16px panels, 10px inputs/buttons, circles for pawn selection, rounded pills for small status controls.
- Motion: short dice tumble, card reveal, pawn position change; reduced-motion removes animation. Avoid perpetual decorative motion.

## Composition

Persistent masthead, compact game introduction, square 40-space board on the left, room/turn information on the right. The board is immediately visible before joining and explicitly identified as a preview. Five colored symbolic pawns use a consistent icon family. Original generated neighborhood artwork gives the board its Indonesian place and sense of life.

On phones, the board is horizontally scrollable at a readable minimum size; controls flow immediately after it and square details open in a native dialog. A fit-board toggle provides an overview without sacrificing access to full-size controls. No global horizontal page overflow.

## State and interactions

Room creation and joining share a compact form. Lobby shows ready/connection states and the host's starting-player choice. In-game turn buttons come directly from the server's legal decision. A viewer waiting for another player can inspect properties, their hand, rules, and the history. Disconnection is a visible state with retry/resume, not a fabricated game result.

Cards use physical-paper proportions, strong deck identity, a clear title, short human flavor, and a separate effect. The library supports deck filters, search, full effect details, STOP markings, and source context for original additions.
