# Stint sync format (v1)

Stint can sync between devices through one file, `stint.sync.json`, in a private GitHub repo that the owner picks. The file is encrypted on the device before upload. GitHub, and anyone who reads the repo, sees only ciphertext. This repo (the app) never holds data, keys or tokens.

## Envelope

```json
{
  "format": "stint-sync",
  "v": 1,
  "kdf":    { "name": "PBKDF2", "hash": "SHA-256", "iterations": 600000, "salt": "<base64, 16 bytes>" },
  "cipher": { "name": "AES-GCM", "iv": "<base64, 12 bytes, new on every write>" },
  "updated": "<ISO 8601 time of the write>",
  "data":   "<base64 ciphertext + 16-byte GCM tag>"
}
```

## Decrypting (browser, WebCrypto)

1. `key = PBKDF2(passphrase as UTF-8, salt, iterations, SHA-256)` → AES-GCM 256-bit key.
2. `plaintext = AES-GCM-decrypt(key, iv, data)`, with no additional data.
3. `JSON.parse(UTF-8 decode(plaintext))` gives the Stint state below.

Read the file with `GET https://api.github.com/repos/{owner}/{repo}/contents/stint.sync.json`, sending `Authorization: Bearer <token>`. A fine-grained token with **Contents: Read-only** on that one repo is enough to read. `dashboard.html` uses the same read-write token as the app, because saving bloods writes back.

## Stint state (plaintext)

| Key | Meaning |
|---|---|
| `start` | First day Stint was used (YYYY-MM-DD) |
| `plan` | `{ retest, start, goalKg, baseKg, baseDate }` |
| `days` | Map of `YYYY-MM-DD` → day record |
| `labs` | Array of blood result sets `{ date, hba1c, fg, ldl, tc, tg, hdl, ggt, alt, ast, ferritin, egfr, vitd }`, one per collection date, added from the dashboard |
| `alc` | `{ perDay, cost, kj }` for the alcohol-free counter |
| `cgm` | Libre sensor data imported from a LibreView CSV: `{ "YYYY-MM-DD": [[minuteOfDay, mmolL], ...] }`, sorted by minute. Merged as a union (one value per minute), never deleted by sync. Parsing and stats live in cgm-core.js |
| `medLabels`, `swaps`, `taper`, `claimed` | App settings |
| `gpq` | Questions for the GP, one per line, typed on the report's GP page |
| `lastSave` | ms timestamp of the last local save |

Day record fields (all optional):

| Field | Meaning |
|---|---|
| `glu` | Array of `{ v: mmol/L, k: "f" fasting / "b" before meal / "a" 2h after / "o" other, t: "HH:MM", n?: optional short note (80 chars max) }` |
| `bp`, `bpR` | `bp` = `[sys, dia]` average of the readings in `bpR`. Each `bpR` entry is `[sys, dia, slot?, id?]`: slot `"am"` / `"pm"`, id = ms timestamp. Older entries have only the two numbers |
| `wt` | Weight in kg |
| `medsAM`, `medsPM`, `wegovy` | Doses taken (`wegovy` = the weekly injection) |
| `dose` | Dose in mg of the injection ticked that day, if recorded |
| `sx` | Symptoms: array of `{ k: "nausea" / "vomit" / "low" / "reflux", t: "HH:MM" or "", id: ms timestamp }`, one entry per tap |
| `drinks` | Standard drinks (0 = alcohol-free) |
| `sleep` | Hours slept the night before (4 = 4 or less, 9 = 9 or more) |
| `walk`, `food`, `teethAM`, `teethPM`, `swap`, `swapWhat`, `noise` | Habits |
| `touched`, `_m` | Day was logged; ms timestamp of the last edit (used for merging) |

## Merging

Each device keeps the last version it synced as a base and does a three-way merge. Days and readings from both devices are kept. A reading deleted on one device stays deleted. When both devices changed the same field, the later edit wins. A day is never removed by a sync.
