# Local visual and accessibility checks

Use the same local production build, Chromium version, OS fonts and viewport configuration for both captures. Screenshots are viewport snapshots, including the current scroll position. Keep them outside the repository.

## Prepare

From the Next app directory, use its locked Node dependencies (including axe-core). Install Python 3.10+, Playwright Python and Pillow locally. The runner prefers a system `chromium` executable, otherwise it uses Playwright's previously installed Chromium. Tested with Playwright 1.62 and Pillow 13. The script never downloads tools.

Start an already built **local** app in another shell. Use isolated test configuration. Do not use any production service or credentials.

```sh
NEXT_TELEMETRY_DISABLED=1 node_modules/.bin/next start -H 127.0.0.1 -p 3112
```

The runner accepts only a port on 127.0.0.1. Playwright blocks service workers, WebSockets, nonlocal requests and the Next image proxy. Browser API calls return in-memory fixtures. The host application itself should also run in an isolated environment. The harness exercises the client UI and does not validate real authentication, model responses, databases, offline workers or device APIs.

## Capture and compare

```sh
python scripts/visual_qa.py --out /tmp/recipes-before
# After changing the app and restarting its local server:
python scripts/visual_qa.py --out /tmp/recipes-after --baseline /tmp/recipes-before
# A faster single scenario and stricter accessibility gate:
python scripts/visual_qa.py --scenario evening --strict --out /tmp/recipes-evening
```

Use a new or empty output directory for each run. A baseline is read-only. Never promote a failing capture without inspecting its report and screenshots. When an intentional design change is reviewed, use that output directory as the next baseline.

| Scenario | Viewport | Appearance | Motion |
| --- | --- | --- | --- |
| mobile | 390 × 844 | Day | Normal |
| evening | 390 × 844 | Evening | Reduced |
| desktop | 1366 × 900 | Day | Normal |
| narrow | 320 × 740 | Day | Reduced |

Pass multiple `--scenario` options to select a subset. Without them the script captures 36 screens. Each scenario exercises the Hebrew home page, keyboard navigation and preferences, toggling the reading theme twice, the AI suggestion dialog, search results, changing recipe portions, advancing a cooking step, menu creation and preview, and checking/filtering a shopping list. The clock is fixed for repeatable relative dates. Screenshots finish animations, while a separate assertion checks for running animations longer than 1 ms in reduced motion mode.

## Interpret the output

- `report.json` contains the browser version, violations per screen with selectors, and failed assertions. Any flow failure, page exception, horizontal page overflow, theme mismatch, reduced-motion failure, or serious/critical axe violation makes the process exit nonzero. `--strict` also fails on lower-impact findings. The checks cover axe's automated WCAG 2.0–2.2 A/AA rules, not full accessibility conformance.
- With `--baseline`, missing screenshots or dimension changes fail. An RGB channel change greater than 12 counts as a changed pixel. The default maximum changed fraction is 0.001 (0.1%). Use `--tolerance 0` for zero changed pixels above that channel threshold.
- A `*.diff.png` highlights changed pixels in pink over the new capture, even for differences below the failure threshold. Review both captures, especially typography, clipped controls, RTL alignment, and overlays. For sticky headers, inspect the live scroll position before interpreting an obscured-target warning.
