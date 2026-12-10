# Andrea Musacchio — portfolio site

Static personal site: hero orbit plot, missions, research (with a live thruster
dispatch toy), toolkit, flight log, contact, and the **Δv challenge** mini game.
No build step, no framework, no tracking. Fonts are self-hosted (SIL OFL 1.1).

## Files

| Path | What |
|---|---|
| `index.html` | All page text. Edit content here. |
| `css/style.css` | Styles (colours at the top in `:root`). |
| `js/main.js` | Mission clock, hero animation, mission patches, flight-log timeline, contact, easter egg. |
| `js/thrusters.js` | Research figure: 8-thruster minimum-propellant LP, solved by vertex enumeration. |
| `js/dv-physics.js` | Game physics + level data: patched-conic two-body dynamics, RK4. |
| `js/game.js` | Game input, camera, drawing, HUD. |
| `tests/physics.test.js` | Physics checks; also prints each level's reference Δv. |
| `404.html` | "Signal lost" page (GitHub Pages serves it automatically). |
| `og.jpg` | Link preview image (LinkedIn, Slack...). |
| `deploy.sh` | Copies this folder to the GitHub Pages repository and pushes. |

## Preview locally

```bash
python3 -m http.server 8000      # from this folder, then open http://localhost:8000
node tests/physics.test.js       # physics tests (Node 18+)
```

## The game

- Drag from the satellite: the arrow is the Δv vector; release to burn.
- Planar two-body dynamics with patched conics: inside Lambert's sphere of
  influence only Lambert pulls. Mass ratio Lambert/Tsiolkovsky = Moon/Earth.
- Speeds are scaled so the starting circular orbit is 7.7 km/s; times so it is 90 min.
- Levels: orbit raise (Hohmann), moon transfer (TLI + capture), tumbling target
  (phasing, transfer, velocity match; a nod to ERASED).
- Reference Δv per level is the best two-impulse solution found by the tests.
- Best scores are kept in the visitor's browser (`localStorage`).
- Easter egg: type `hohmann` anywhere on the page.

## Hosting on GitHub Pages (free)

The vault is private, and Pages on a private repo needs a paid plan, so keep
the source here and publish a copy to a small public repository.

1. On GitHub create a **public** repository named exactly `antand97.github.io`
   (tick "Add a README" so it has a `main` branch).
2. From this folder run `./deploy.sh` (it clones that repo to a temp folder,
   replaces its files with this folder and pushes).
3. Repo → Settings → Pages → Source: *Deploy from a branch*, `main`, `/ (root)`.
4. After about a minute the site is live at **https://antand97.github.io**.

Re-run `./deploy.sh` after every change. Notes:

- `404.html` and `og:image` use root URLs, which assume the `antand97.github.io`
  user site. For a project site (`antand97.github.io/portfolio`) change `/` links
  in `404.html` and the `og:image` URL in `index.html`.
- Custom domain (optional, ~10 €/year): buy e.g. `andreamusacchio.space`, add it
  in Settings → Pages, create the DNS records GitHub shows, tick *Enforce HTTPS*,
  then update the `og:image` URL.
- Alternatives: Netlify or Cloudflare Pages (drag-and-drop this folder).
