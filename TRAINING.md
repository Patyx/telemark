# Telemark training (fork)

This branch adds training aids to Telemark: a coaching indicator, coach ghosts that fly in your own wind, timing
bars, a jump log with a summary, per-hill tuned targets for the original's 37 hills, and the office records as a
line to beat.

## Install on Windows

In PowerShell:

```powershell
irm https://raw.githubusercontent.com/Patyx/telemark/training-mode/install-training.ps1 | iex
```

It installs Git, Node.js and pnpm when they are missing, puts the game in `%USERPROFILE%\telemark`, and adds
**Telemark Training** to the Desktop. That launcher updates the game, starts it and opens it in the browser; close
its window to stop the game. Load your own `Dsj.exe` and `Dsj.dat` from the main menu for the original's hills.

## Keys on the hill

- I indicator, G coach ghost, T your-takeoff ghost (orange), B timing bars, M takeoff beeps
- W: jump again in the same wind as the last jump
- [ and ]: previous and next hill by K point, H: list of hills
- P: watch the last jump with the full overlay, S: keep it

The **Training log** in the main menu sums up every jump per hill and lists what to work on.
