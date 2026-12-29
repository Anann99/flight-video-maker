# Flight video maker

Turns someone's flight tickets into a vertical video (1080x1920) of a plane flying their routes over a globe.

**When someone gives you tickets, a list of flights, or asks for their flight video, follow `.claude/skills/flight-video/SKILL.md` from start to finish.** They may not be technical: run the commands yourself and talk to them in plain words.

- The only file you write for a new video is `trip.json` in the project root. Do not edit `src/` to make someone's video.
- `src/generated/` and `public/` are written by `tools/prep.mjs`. Never edit them by hand.
- `trip.json` and `tickets/` are private and ignored by git. Never commit them, force-add them, or copy their contents into another file.
- If you change `src/` or `tools/`, run `npm run typecheck` and `npm run check`, then look at `npm run preview` before you call it done.
