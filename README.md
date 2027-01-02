# portfolio-website

Next.js 15 App Router. Run `npm run dev` from the repository root.

If this project is deployed on Vercel, set **Root Directory** to `.` (the git root).

## The island

The home page is a 3D island drawn with WebGL2, no library. Every section is also an ordinary page with its own address, rendered on the server, so the site reads the same without JavaScript or a graphics card.

- `content/` holds the words. Change copy here.
- `components/SiteShell.js` stays mounted and holds the header, the island and the open page. `lib/page.js` places the page beside or over the island.
- `lib/island/island.js` runs the controls, camera, train and hidden finds. `scene.js` draws using light runtime modules (`worldRuntime.js`, `meshRuntime.js`, `finds.js`). `buildIsland.js`, `world.js`, `meshes.js`, `landmarks.js`, `findsMeshes.js` and `creature.js` build the geometry, off-thread in `worldWorker.js` (or loaded lazily if workers fail). `seasons.js` holds the colours.
- Holidays appear by themselves around their dates. Preview one with `/?holiday=newyear`, `july4`, `halloween`, `christmas` or `april`; `off` hides them.
- The season follows the visitor's date. The season button and `?holiday=` are only for trying things out: they work locally, in tests and on Vercel previews, and are left out when `VERCEL_ENV` is `production`. See production locally with `VERCEL_ENV=production npm run build && npm start`.

Tests need a graphics card, so the test job runs on a Mac.
