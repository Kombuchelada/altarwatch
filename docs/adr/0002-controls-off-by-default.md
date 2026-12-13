# Restart, stop and start are off by default

The page can restart, stop and start the game's container, but only when
`ALTARWATCH_PASSWORD` is set. On a mirror it takes three settings: a password on the
mirror, a password on the host, and `ALTARWATCH_MIRROR_CONTROLS=true` on the host.

## Context

A restart is the most useful thing the page can do (a stuck server, a mod change) and the
most harmful in the wrong hands: it disconnects everyone. The page itself is public by
design ([SECURITY.md](../../SECURITY.md)), so the controls can't ride on who can see it.
Not everyone wants the controls at all, and it should be possible to run Altarwatch with no
way to change anything.

## Decision

- **No password, no controls.** `createAuth` with a null password reports the controls as
  off, `/api/login` answers 404, the action routes answer 404, and the page shows no
  buttons (`server/auth.ts`, `server/http.ts`). The host also needs Docker's socket to
  have anything to run them with.
- **A signed session cookie** for 30 days after a correct password, `HttpOnly` and
  `SameSite=Strict`, `Secure` over HTTPS. Writes from another origin are refused, and ten
  wrong passwords in fifteen minutes lock an address out.
- **From a mirror, both sides must allow it.** The mirror needs its own password; the host
  decides whether it will run what a mirror asks (`acceptControls` in `server/relay.ts`)
  and tells the mirror with every push, so the mirror hides the buttons when the host won't.
- **The host has the last word.** It runs one action at a time, drops a request more than
  a minute old, and gives the game 90 seconds to save before Docker stops it
  (`server/control.ts`).

## Alternatives rejected

- **Controls on by default** with a generated password in the log. A password nobody chose
  is one nobody knows they have.
- **Accounts or OAuth.** One shared password fits a group of friends running a game server;
  user management would be most of the code.
- **Letting a mirror decide on its own.** The mirror is the more exposed of the two. Trust
  flows from the host.

## Consequences

- A fresh install changes nothing on the host, even with the socket mounted.
- `test/mirror.test.ts` holds the rule: it fails if the relay runs a mirror's request that
  the host didn't allow.
- Changing the password signs everyone out, because the cookie's key is derived from it
  unless `ALTARWATCH_SESSION_SECRET` is set.
