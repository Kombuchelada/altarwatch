# The server's state is a flame that never relies on hue

The page opens with the server's state as a flame beside a sentence: lit while the server
answers, kindling while it starts, stops or restarts, out otherwise. The three are told
apart by fill, outline and motion, never by colour alone.

## Context

The first question anyone opening the page has is "is it up?". The usual answer is a
coloured dot, green or red, which a large share of people with colour vision deficiency
can't read, the maintainer among them. Enshrouded is a game about Flame Altars pushing back
a fog, so a flame is the subject's own symbol for "alive here".

## Decision

- **Lit**: a filled ember flame with a soft glow and a slow flicker, and a bright hearth
  line under it.
- **Kindling**: a dashed outline that pulses.
- **Out**: a still, dim outline.
- **The headline says it in words** ("Long Night is up.", "… is restarting.") and the flame
  is `aria-hidden`; the words are the accessible version (`web/Flame.tsx`, `web/App.tsx`).
- **Reduced motion** stops the flicker and the pulse; fill and outline still differ.
- **Ember is the page's only warm colour**, kept for fire: the flame and the altars on the
  map. Everything else is the blue-grey "Shroud" palette, in dark and light themes.

## Alternatives rejected

- **A coloured status dot or badge.** Unreadable by hue alone, and generic.
- **A green "Online" pill.** The same problem, and it says nothing about the game.

## Consequences

- A visual change to the flame is checked with fill, outline and motion in mind, in both
  themes, with motion reduced too.
- The same rule holds across the page: chart series differ by dash and marker, and the
  congested ping is marked with a wavy underline and a word, not a colour.
