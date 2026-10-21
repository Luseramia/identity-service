# Identity Service FE

Standalone React + TypeScript + Vite frontend for [`../identity-service`](../identity-service/README.md). This project was moved out of `identity-service/web` into its own sibling folder, `identity-service-fe`.

## Run locally

Start the backend in `../identity-service` first:

```powershell
bun run dev
```

In a second terminal, from this frontend directory:

```powershell
Copy-Item .env.example .env
npm.cmd ci
npm.cmd run dev
```

Open http://localhost:5173. The default API URL is http://localhost:3001; set `VITE_IDENTITY_API_URL` in `.env` to change it and restart Vite. The backend's `CORS_ALLOWED_ORIGINS` must include `http://localhost:5173`.

The client, callback URL, and resource in `.env` must match an active OAuth client in the backend database. The frontend and approval portal must connect to the same Identity API. No backend database, Redis, or Vault credentials belong in this project.

## Login and approvals

The default screen accepts a name, creates or reuses a browser key, proves possession of that key, and waits for an approver to select permissions. The request is redeemed for access/refresh tokens and an HttpOnly session cookie after approval. The private key stays in the browser.

Administrators can register an enrolled device and sign in to use the console's approval and grant controls. Create users and grant the `approver` role through the backend CLI; see [the backend bootstrap instructions](../identity-service/README.md#bootstrap-an-approver) and [approval integration guide](../identity-service/docs/login-approvals.md).

The separate portal for `sso.tarchunk.win` is in `../sso/sso-fe`.

## Bear Hugs theme

The Bear Hugs theme uses pink pastel glass, traveling jewel highlights, three depths of fairy dust, and a local SVG teddy that blinks and wiggles its ears and bow. An aurora canopy, pearly heart bubbles, hanging heart crystals, large prism glints, satin card reflections, an ornamental gem frame, a rotating teddy magic circle, and shooting stars fill the scene. The pink heart cursor leaves floating pastel hearts, three tiny hearts orbit it, and clicks bloom into heart outlines and heart confetti. Falling bears bounce into piles with heart-and-light impacts, then dissolve into star dust. The regular scene includes 320 dust particles on desktop (170 on mobile) and periodic heart fountains at the edges. **วิ้งทะลุจักรวาล** runs a 16-second show with 520 dust particles on desktop (270 on mobile), bear rain, and paired heart fireworks; it also plays once on entry when motion is enabled. This decorative show does not change login or approval state. Successful login approval opens a short, click-through portal with a big bear hug and heart confetti. **โปรยหมี** adds a shower; **พักความวิ้ง** pauses decoration and remembers the preference. Reduced-motion settings start the experience with decoration paused. Cached canvas sprites keep particle work bounded; the effects never capture form clicks and stop drawing while the page is hidden.

The scroll rendering experiment remains opt-in at `http://localhost:5173/?scrollLayers=on`. The normal URL and `?scrollLayers=off` use the original rendering path.

## Build

```powershell
npm.cmd run build
npm.cmd run preview
```

The build output is `dist/`. Set `VITE_*` values for the target environment before building; Vite embeds them into the frontend bundle. Configure the static host to serve `index.html` for the `/oauth/callback` route. This project can be installed and built independently of the backend's dependencies.
