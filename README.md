# Flight video maker

Give Claude your plane tickets and get back a vertical video of your year in flights: a plane flying your real routes over a 3D globe, with flags, a boarding pass for each flight, and your totals at the end.

<p>
  <a href="docs/demo.mp4"><img src="docs/demo.gif" width="270" alt="Demo: a plane flying between cities on a globe"></a>
  <img src="docs/poster.jpg" width="270" alt="Demo end card with flight totals">
</p>

*The demo uses made-up flights. [Watch it in better quality](docs/demo.mp4).*

## Make yours

You need [Claude Code](https://claude.com/claude-code) (the terminal app or the Code tab in the Claude desktop app) and [Node.js](https://nodejs.org) 20 or newer.

1. Open Claude Code in any folder and say:

   > Clone https://github.com/Anann99/flight-video-maker and make my flight video.

2. Drag in your tickets. PDFs, screenshots, boarding passes, booking emails or a typed list all work.
3. Claude shows you the list of flights it found. Correct anything that is wrong.
4. Claude renders the video and a matching poster.

You get `flight-video.mp4` (1080×1920, usually 15 to 40 seconds, no sound) and `poster.png`. Add a song when you post it.

This runs on your own computer, so the regular Claude chat website is not enough by itself. It is tested on a Mac and on Linux.

## Your privacy

- Claude reads your tickets under your own Claude account. This project has no server and sends your trips nowhere else.
- Only dates, airports, airlines, flight numbers and times go into the project. Names and booking references are left out.
- `tickets/` and `trip.json` are ignored by git, so they stay out of any copy you push.
- The finished video shows dates and flight numbers. Ask Claude to hide them if you are posting trips you have not taken yet.

## Without Claude

Copy `examples/sample-trip.json` to `trip.json`, put your flights in, then:

```bash
npm install
```
```bash
npm run preview
```
```bash
npm run video
```
```bash
npm run poster
```

| Command | What it does |
| --- | --- |
| `npm run prep` | Checks `trip.json` and prints the flights and totals |
| `npm run check` | Checks that the plane and labels stay in view, without rendering |
| `npm run preview` | Renders key frames to `out/preview/` |
| `npm run studio` | Opens the video in Remotion Studio, to scrub through it |
| `npm run video` | Renders `out/flight-video.mp4` |
| `npm run poster` | Renders `out/poster.png` |

Every option for `trip.json` is described in [the Claude skill](.claude/skills/flight-video/SKILL.md).

## Good to know

- Around 8,800 airports are built in. You can add your own.
- Routes are drawn as the shortest path between airports, not the track the plane actually flew. Distances are measured the same way.
- Hong Kong, Macau, Puerto Rico and similar places have their own country code, so they count separately. To change that, tell Claude which country to count them under.
- Borders come from Natural Earth and are not a statement about disputed areas.

## Credits and licence

The code is [MIT](LICENSE). It is built on other people's work:

- [Remotion](https://www.remotion.dev) renders the video. It has [its own licence](https://www.remotion.dev/docs/license): free for individuals and for companies of up to 3 people, paid for larger companies.
- Earth imagery: NASA Earth Observatory, [Blue Marble Next Generation](https://science.nasa.gov/earth/earth-observatory/blue-marble-next-generation/), free to use.
- Airports: [OurAirports](https://ourairports.com/data/), public domain. Country shapes: [Natural Earth](https://www.naturalearthdata.com), through [world-atlas](https://github.com/topojson/world-atlas).
- Flags: [flag-icons](https://github.com/lipis/flag-icons), MIT. Fonts: Inter Tight and JetBrains Mono, Open Font License.
