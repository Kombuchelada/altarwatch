# Design decisions

Short records of the decisions that shape Altarwatch: the context, what was decided, the
alternatives rejected, and the consequences.

| # | Decision |
| --- | --- |
| [0001](0001-one-image-two-modes.md) | One image, two modes: a host beside the game, and a mirror it pushes to |
| [0002](0002-controls-off-by-default.md) | Restart, stop and start are off without a password, and from a mirror only when both sides allow them |
| [0003](0003-read-only-folder-optional-socket.md) | The game's folder is read-only, and Docker's socket is optional |
| [0004](0004-no-server-framework.md) | No server framework: TypeScript run by Node's type stripping |
| [0005](0005-state-as-a-flame.md) | The server's state is a flame that never relies on hue |
| [0006](0006-save-reading-in-its-own-package.md) | Reading the save lives in its own package, enshrouded-save |

Altarwatch 0.1.0 came before these records, so they were written afterwards from the code
and from the private project it grew out of ([HOW_IT_WAS_BUILT.md](../HOW_IT_WAS_BUILT.md)).
Their "alternatives rejected" are the options the design rules out, not a debate that was
written down at the time.

To add one, take the next number and keep it short. A decision earns a record when it's hard
to undo, would surprise a reader of the code, and came from a real trade-off.
