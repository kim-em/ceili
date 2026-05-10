# Céilí

An Android app for Irish set dancing — browse Matt Cunningham's 21-volume
*Dance Music of Ireland* series by set or by tune type, see calling
instructions from setdanceteacher.ie / danceminder.com, and play the
matching CD track with a pitch-preserving tempo control.

## Features

- **Set list** — every set we have calling instructions for, with a free-text
  filter and a per-set notes field.
- **Set detail** — large buttons for each figure showing tune type and bar count;
  links out to the source pages on setdanceteacher.ie / danceminder.com;
  optional auto-advance through all figures with a 10s gap.
- **By tune type** — filter to Jigs / Reels / Slides / Polkas / Hornpipes /
  Marches and see all matching figures sorted by bar length, with a chevron to
  jump to the parent set.
- **Mini-player** — persistent at the bottom of every screen, with play/pause,
  stop, and a pitch-preserving tempo slider (0.85×–1.15×).
- **Streaming + caching** — if a track isn't on disk, it's streamed from
  YouTube via NewPipeExtractor and saved to `/sdcard/Music/Matt Cunningham/`
  for next time.

## Build

```bash
JAVA_HOME=/opt/homebrew/opt/openjdk@17 \
ANDROID_HOME=/opt/homebrew/share/android-commandlinetools \
./gradlew assembleDebug
```

APK: `app/build/outputs/apk/debug/app-debug.apk`

## Install

```bash
adb install -r app/build/outputs/apk/debug/app-debug.apk
adb shell pm grant net.tqft.ceili android.permission.READ_MEDIA_AUDIO
adb shell pm grant net.tqft.ceili android.permission.READ_MEDIA_VIDEO
```

## Music files

Place files at:

```
/sdcard/Music/Matt Cunningham/Dance Music of Ireland, Vol. N/<NN> - <title>.webm
```

The app indexes them via MediaStore on first tap (~2s scan per track). To
prepopulate from the desktop, `adb push` the local Music folder there.

## Data

The track index ships bundled at `app/src/main/assets/tracks.csv` —
478 rows, one per CD track, with bar counts joined from
[setdanceteacher.ie](https://setdanceteacher.ie/) and the Wayback Machine
copy of [danceminder.com](https://danceminder.com/). See the source notes in
`~/Music/Matt Cunningham/dance-music-of-ireland-bars.README.md` for how the
CSV was assembled.

## Stack

Kotlin · Jetpack Compose · Media3 ExoPlayer · Room · NewPipeExtractor.
Min SDK 26, target SDK 34.

🤖 Prepared with Claude Code
