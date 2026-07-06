# Wheel of Essen

A Node.js random wheel app with layered wheel routing, admin configuration, saved results, optional cheat picks, and a bonus wheel flow.

## Run

```powershell
npm start
```

The server uses port `3000` by default. To choose another port:

```powershell
$env:PORT='4173'; npm start
```

Open:

- Runner: `http://127.0.0.1:3000/`
- Admin: `http://127.0.0.1:3000/admin`

If you use a custom port, replace `3000` with that port.

## How It Works

- `/` is the normal wheel runner.
- `/admin` is the only place to configure wheels.
- Wheel configuration is stored in `config.json`.
- Spin output is stored in `output.json`.
- Once a final result exists in `output.json`, the runner keeps showing that saved result.
- To reset the runner, delete `output.json`.

## Admin

In `/admin`, you can:

- Add, rename, and delete wheels.
- Add and remove wheel options.
- Route an option into another wheel.
- Mark one optional `Cheat this option` checkbox per wheel.
- Save changes manually with `Save changes`.

Admin edits update the preview immediately, but `config.json` is only written after pressing `Save changes`.

## Cheat Options

Each wheel may have one checked cheat option.

- If no cheat option is checked, the wheel spins randomly.
- If one cheat option is checked, that option is always selected when that wheel runs.
- Only one cheat option can be active per wheel.

## Bonus Wheel

When a final result is shown, the runner can show a `Bonus wheel?` button.

If confirmed, the saved output is updated to continue into the configured bonus wheel. The bonus wheel is detected by:

- wheel id `bonus`, or
- a wheel name containing `bonus`

## Result Background

The final result scene uses the local Happy Happy Cat GIF:

```text
assets/happy-happy-cat.gif
```

## Files

- `server.js` - Node.js server and API routes.
- `index.html` / `run.js` - normal runner UI.
- `admin.html` / `admin.js` - admin configuration UI.
- `styles.css` - shared styling and result effects.
- `config.json` - saved wheel configuration.
- `output.json` - generated saved run result, ignored by reset-by-delete workflow.
