# Security

## What Altarwatch exposes

- **The page is public by design.** Anyone who can reach it sees the server's state, who is
  on and for how long, the join address if you set one, and the world's statistics. Put it
  behind your own proxy or VPN if that's more than you want to share. `/metrics` gives the
  same facts to Prometheus, so it goes behind the same door.
- **Restart, stop and start** exist only when `ALTARWATCH_PASSWORD` is set. A correct
  password gets an `HttpOnly`, `SameSite=Strict` session cookie for 30 days, signed with an
  HMAC and marked `Secure` when the page is reached over HTTPS (directly or with
  `X-Forwarded-Proto: https`). Writes from another site are refused. Ten wrong passwords in
  fifteen minutes lock an address out for a while.
- **Docker's socket is root on the host.** A container that can use it can start any
  container with any mount. Mount it only if you want the controls or the CPU, memory and
  network charts; mount it read-only either way. Without it, Altarwatch still shows the
  server's state, players and world.
- **The game's folder** is meant to be mounted read-only. Altarwatch writes only to its own
  data folder.
- **The mirror token** lets whoever holds it push to your mirror. Make it long and random
  (`openssl rand -hex 32`) and keep it out of anything you share. A mirror runs a restart
  only when its host allows restarts from the mirror and the person asking has signed in
  with the mirror's password.

## Reporting a vulnerability

Report it privately through GitHub: on the repository's **Security** tab, choose **Report a
vulnerability**. Please don't open a public issue for it. You'll get an answer within a few
days.

Only the latest release is supported.
