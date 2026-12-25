# Channel Critters

A UI prototype where every outreach channel is its own animal. The LinkedIn ape echoes Geo's logo. Pages are plain HTML, CSS, SVG, and vanilla JavaScript — no build step, no backend, and no package dependencies.

This is a visual concept, not a live product.

## Open locally

From this folder, open `index.html` in a browser, or serve the files:

```bash
python3 -m http.server 8000
```

Then visit [http://localhost:8000](http://localhost:8000).

- `index.html` — hub with links to the prototype pages
- `channels.html` — pick a channel and meet all six critters
- `campaign-linkedin.html`, `campaign-email.html`, `campaign-agentmail.html` — campaign floors where the channel critter walks around
- `derby.html` — Critter Derby

## Critter Derby

Open `derby.html` (or use the Critter Derby card on the hub). Pick a favorite, then start a 3-2-1 countdown. Apollo, Biscuit, Slinky, Pip, Rusty, and Mochi race in their own lanes.

The seed in the URL (`derby.html?seed=...`) decides the finishing order. The same seed always produces the same result. **Race again** starts a new seed, **Replay** reruns the current seed, and **Copy link** copies the shareable URL. A small win tally is stored in the browser, with a reset button.

The derby is just for fun. It is not campaign performance data.
