# Chauka

**3D Connect-4 that actually feels heavy, warm, and alive.**

Most browser board games look like flat spreadsheets wrapped in banner ads. You wait for popups, squint at stiff icons, and lose the match the second your signal drops. Chauka strips all that noise away and puts a tactile, sunlit 3D Connect-4 board right in your browser—ready in seconds, completely offline.

## Why It Hits Different

Drop a coral-orange disc into the center column and hear the pitch climb gently as the stack gets taller, complete with subtle micro-bounces and a faint shake of the frame. Switch the scenery from a sunlit **Park** bench to **Stadium** dusk floodlights, flip on **Indian Classical** (with a warm tanpura drone and soft tabla pulse) or **Lo-Fi** vinyl crackle, and suddenly a five-minute break feels like a tiny tabletop escape.

Even the AI has personality. Instead of snapping a piece instantly onto the board, `ChaukaAI` runs inside a background Web Worker, sweeps across candidate columns, occasionally feints toward a decoy slot, and lets you pick whether it plays first or second.

## What's Inside

- **Real-Time 3D Board & Lighting:** Rendered with Babylon.js (`WebGPU` / `WebGL2`), complete with bevelled framing, responsive framing for phones and desktops, and subtle camera parallax or device-tilt depth.
- **Pass-and-Play or Smart AI:** Duel a friend on the same screen with custom names, or challenge `ChaukaAI` across **Easy**, **Normal**, and **Hard** difficulties with selectable turn order.
- **5 Built-In Scenic Worlds:** Jump between **Park**, **Cafe**, **Living Room**, **Conference Hall**, and **Stadium**—all procedurally built so they work offline without heavy remote downloads.
- **8 Procedural Soundtracks + SFX:** Switch live between **Indian Classical**, **Serene**, **Country**, **Rock**, **EDM**, **Jazz**, **Hip Hop**, and **Lo-Fi** (or **None**) with a 1-second equal-power crossfade. Toggle synthesized SFX anytime.
- **5 Unlockable Disc Finishes:** Start with **Classic Vibrant**, then earn **Carved Teak** (3 Chaukas), **Brushed Brass** (3 win streak), **Frosted Glass** (10 Chaukas), and **Glowing Neon** (beat Hard AI).
- **Graphics Quality Control:** Choose **Auto**, **High**, or **Battery Saver** to match your device and battery mood.

### Little Details You'll Notice

- **Pitch-Escalating Drops:** Every row up the board nudges the wooden-resin impact sound slightly higher so full columns sound tense and crisp.
- **3-in-a-Row Tension:** When either player creates an active threat, a subtle low-volume swell builds the stakes without getting in your way.
- **Cancelable Touch Aiming:** Slide across columns on mobile to aim—if you change your mind, just drag downward to cancel the drop.
- **Engraved Player Motifs:** Player 1 discs carry concentric rings and Player 2 discs carry an 8-point sunburst, keeping both sides easy to tell apart even at a glance.

## Built to Respect Your Device

- **100% Offline-First:** Plays in airplanes, subways, and dead zones right after first load.
- **Zero Logins, Zero Ads, Zero Tracking:** No accounts, no analytics beacons, no popups.
- **Local-Only Data:** Names, stats, preferences, and unlocked finishes stay inside your browser's IndexedDB and Cache API.
- **Installable PWA:** Add it straight to your home screen for a full-screen app feel.

## Made For Moments Like This

- **Waiting on coffee or a train:** One quick round against Normal AI with Lo-Fi humming in your earbuds.
- **Passing the phone across the table:** Local 2-player matches where whoever spots the diagonal Chauka first wins bragging rights.
- **Grinding for the neon glow:** Stepping up to Hard AI until you finally crack it and unlock the **Glowing Neon** discs.

## Screenshots

![Active 3D match in the sunlit Park environment with engraved coral and teal discs](./01-hero.png)

![Dusk Stadium floodlights transformation mid-match](./02-core-flow.png)

![Settings sound tab featuring 8 procedural music genres and SFX controls](./03-standout-feature.png)

![5 built-in scenic worlds and unlockable disc finishes](./04-theme-or-customization.png)

![About panel with local stats, cache control, My Website, and Send a Tip](./05-about-support.png)
