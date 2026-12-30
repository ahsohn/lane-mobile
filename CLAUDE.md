# Lane Arcade - Development Notes

## Version Management

**IMPORTANT:** Update the version number in `index.html` every time changes are made and pushed.

Location: `index.html` footer section
```html
<p class="version">vX.X.X</p>
```

Version format: `vMAJOR.MINOR.PATCH`
- **MAJOR** - New games or major feature additions
- **MINOR** - Significant changes to existing games
- **PATCH** - Bug fixes and small tweaks

## Project Structure

```
lane-mobile/
├── index.html      # Game launcher (version number here), shows best scores
├── arcade.js       # Shared engine: loop, sound + music, pause menu, effects, game over
├── arcade.css      # Shared look: screens, buttons, HUD
├── shooter.*       # Space Lane Shooter   (each game is .html + .css + .js)
├── voxel.js        # Sprite stacking renderer and camera, used by the shooter
├── shooter-models.js # Voxel models for the shooter
├── flappy.*        # Flappy Sandal
├── bike.*          # Road Rider CB650
├── pacman.*        # Lemon Chomper
├── ant.*           # Ant Surfer
├── pinball.*       # Machine Shop Pinball
├── tetris.*        # Emoji Tetris
└── CLAUDE.md       # This file
```

## Shared Engine (arcade.js)

Load `arcade.css` before the game's CSS and `arcade.js` before the game's JS.

- `Arcade.run(game)`: `game` has `state`, `isActive()`, `start()`, `layout(w, h)`, `update()`, `draw(ctx)` and optional `onPause(p)`
- `update()` is one fixed 60Hz step, so tune speeds per step; games run the same on 60Hz and 120Hz screens
- `Arcade.after(frames, fn)` instead of `setTimeout` for anything in gameplay: it stops when paused and is cleared on restart
- `Arcade.fx`: `burst`, `ring`, `popup`, `say` (banner), `shake`, `flash`. The game calls `fx.draw(ctx)` in its own `draw`
- `Arcade.sound`: `tone`, `noise`, `arp`, `playSong`, `tempo`. Sound and music toggles are saved (`arcadeSfx`, `arcadeMusic`)
- `Arcade.showGameOver({ score, key, stats, note })` saves the best score and fills in the screen
- Pause button, pause menu (P/Esc), auto-pause when the app is backgrounded and Space/Enter to start are built in
- Register a game's own input handlers after `Arcade.run`, so menu keys are handled first
- Emoji Tetris has its own dt-based loop and only uses `Arcade.mountUI` for the menus
- `Arcade.step()` advances one frame by hand, for automated play-testing

Colours come from `--accent`, `--accent-dark`, `--on-accent` and `--bg` in each game's CSS.

## Sprite Stacking (voxel.js)

- `new Voxel.Model(w, d, h, (x, y, z) => 0xRRGGBB | null)`: coordinates from the middle; add `Voxel.GLOW` for unshaded lights
- Models are baked into slices along x, y and z; `Voxel.draw` uses the set that best faces the camera, so any angle looks solid
- `Voxel.draw(ctx, cam, model, x, y, h, unit, { yaw, pitch, roll, spin, flash, tall, mirror })`, `unit` = world size of a voxel
- `cam.aim({...})` places the camera, `cam.project(x, y, h)` gives `{ x, y, s }` (`s` is 0 behind the camera)
- Faces look out of the top (+z); `game.stand` is the pitch that turns them to the camera
- `Voxel.quality` drops to 0.5 by itself on slow devices

## Games

### Space Lane Shooter
- No emoji: every ship, enemy, boss, pickup and building is a voxel sprite stack (`voxel.js`, models in `shooter-models.js`)
- Rules run on a flat lane (`x` across, `y` along, enemies from `y = 0`) and are drawn through a camera; it always flies up the screen, in portrait and landscape
- `CAMS` holds the camera presets; in AUTO each wave picks one (`waveCam`), Overdrive dives low and warp runs go right behind the ship. The view button or V fixes it (`shooterView`)
- Relative drag to fly, auto-fire; arrows / WASD on desktop
- Double-tap, second finger or Space = barrel roll: can't be hit, and bullets bounce back as homing shots; short recharge
- Kills, gems and grazed bullets charge Overdrive, which starts by itself (double fire rate, no ammo use, chain can't lapse)
- Kill chain raises the multiplier up to ×8; getting hit or waiting too long resets it
- Clearing a whole wave drops a power-up; each sector ends in a boss, and every boss defeated upgrades the ship gun
- Warp run halfway through each sector and after each boss: up/down changes height (`ship.h`), fly through rings, shoot or dodge rocks
- 9 special weapons with ammo (the same one twice levels it up), shield, hearts, gems, and the bomb with its BOOM! jump scare
- 5 bosses with telegraphed attacks that enrage at half health, then repeat tougher; 5 sector themes with their own scenery
- 6 characters with perks, unlocked by score (`unlockedCharacters`, `shooterShip`)
- High score: `spaceShooterHighScore`

### Flappy Sandal
- Flappy Bird style game with Greek mythology theme; Mars' winged sandal between Corinthian pillars
- Middle of the gap = Perfect bonus with streaks; pillars start moving from score 14; time of day changes
- Drachmas unlock sandal skins (`flappyDrachmas`, `flappySkin`); ambrosia saves you once; medals at 10/25/50/80
- High score: `flappySandalHighScore`

### Road Rider CB650
- Vertical racing on a procedural road; drag to steer, double-tap or Space for nitro
- Near misses with traffic chain for points and fill nitro; ramps give air bonuses; a helmet saves one crash
- Traffic phases and hazard phases alternate, so moving cars can't block the only way past a hazard
- 5 biomes, including night with a headlight
- High score: `roadRiderHighScore`

### Lemon Chomper
- Pac-Man style maze with Polly the Parrot; lemons are dots, mangos let you eat the cats (200 to 1600 chain)
- 3 mazes scaled to the screen; 4 cats with different personalities (chase, ambush, flank, shy)
- Swipe anywhere (turns are buffered), slide on the D-pad, or arrow keys; bonus fruit; extra life at 10,000
- High score: `lemonChomperHighScore`

### Ant Surfer
- 3-lane endless runner on slithering snakes, seen from behind the ant (pseudo-3D)
- Swipe left/right to change lane, up or tap to jump, down to duck; arrows / WASD / Space on desktop
- Low obstacles are jumped, webs and birds are ducked under, tall ones need another lane; rows always leave a way through
- Every 25 treats raises the multiplier (up to ×6); power-ups: shield, magnet, double, wings
- High score: `antSurferHighScore`

### Machine Shop Pinball
- Fixed 420×820 table scaled to the screen; 8 physics substeps per frame
- Hold and release anywhere to launch, tap left/right halves for flippers, swipe up to nudge (too much tilts)
- Desktop: ←/→ or A/D flippers, Space or ↓ launch, ↑ nudge
- DRILL bank raises the multiplier (up to ×6), LATHE bank starts 3-ball multiball with jackpots on the big gear
- C-N-C lanes recharge the outlane kickbacks (flipping shifts the lit lanes); spinner lane; ball save; extra ball at 150,000
- High score: `machineShopPinballHighScore`

### Emoji Tetris
- Hybrid Tetris / Brick Breaker game
- Tetris side: standard 10x20 grid with emoji blocks (7 tetrominoes)
- Each piece type uses a different emoji: I=🟦, O=🟨, T=🟪, S=🟩, Z=🟥, J=🔵, L=🟧
- Proper SRS rotation (CW + CCW) with wall kicks, 7-bag randomizer, hold slot, 3-piece next queue, ghost piece
- Lock delay with limited move resets; danger pulse when the stack nears the top
- Scoring: line clears, T-Spins (3-corner rule), back-to-back ×1.5, combos, perfect clear (all × level)
- Flip to Brick Breaker on a Tetris, a T-Spin Double/Triple, or every 10 lines
- Flip transition: 3D flip animation, each Tetris block becomes 2x2 bricks, then morphs into the breaker layout
- Brick Breaker side: paddle + ball, 30s timer (+0.3s per brick); ends on time up, ball lost, or board clear
- A Tetris cell returns only if 2+ of its 4 bricks survive (cracked/dimmed visuals show this); columns then settle
- "Your Board" mini-map previews the returning board; rows that come back full clear as a CASCADE bonus (never chains a flip)
- Brick combo multiplier (bricks without touching paddle), brick score scales with level, ball speeds up each round
- Power-ups (10% per Tetris cell): Multi-ball (⚡), Wide Paddle (↔️), Fireball (🔥), Slow Ball (🐢), Score Bonus (💎), Sticky Paddle (🧲)
- Each power-up caught also banks a Tetris perk: ⚡ I-piece next, ↔️ breaker bar head start, 🔥 burn bottom row,
  🐢 slow drop (10 pieces), 💎 2× score (30s), 🧲 long lock delay (10 pieces)
- Controls (mobile): drag to move, tap left/right half to rotate CCW/CW, drag down soft drop, flick down hard drop,
  swipe up or tap HOLD to hold
- Controls (desktop): mouse or ←→/A,D move the paddle; ←→/A,D move, ↑/W/X rotate CW, Z/Q rotate CCW, ↓/S soft drop, Space hard drop, C/Shift hold, P/Esc pause
- All timers are dt-based so the game behaves the same at 60Hz and 120Hz
- Game over only on Tetris side (blocks reach top)
- High scores saved to localStorage (`emojiTetrisHighScore`)

## Deployment

Static files - works on GitHub Pages with no backend required.
