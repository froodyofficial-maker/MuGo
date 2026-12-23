# 🎵 MuGo

**Your own offline music streaming app.** Paste a YouTube link and MuGo adds it to your library, downloads the audio and artwork to your laptop in the background, and plays it from disk, even with no internet.
It also has a **Studio** for trimming songs, cutting out parts and slowing down (or speeding up) sections.

**🌐 Website: [froodyofficial-maker.github.io/MuGo](https://froodyofficial-maker.github.io/MuGo/)** (also in [`docs/site`](docs/site))

![Home](docs/site/img/home.jpg)

## ⬇ Download

### **[Windows: MuGo-Setup.exe](https://github.com/froodyofficial-maker/MuGo/releases/latest/download/MuGo-Setup.exe)** · [portable zip](https://github.com/froodyofficial-maker/MuGo/releases/latest/download/MuGo-portable-win64.zip) · **[Android: MuGo-Android.apk](https://github.com/froodyofficial-maker/MuGo/releases/latest/download/MuGo-Android.apk)**

Double-click it, and MuGo opens. That's it: ffmpeg and the YouTube downloader are built in, and you don't need Python.

- If Windows says **"Windows protected your PC"**, click **More info → Run anyway**. It shows up because the app isn't code-signed.
- MuGo is a real desktop app: its own window (Windows' built-in WebView2, no browser tab), remembered size and position, and a **system tray** icon. Closing the window keeps the music playing in the tray; right-click the tray icon to **Open** or **Quit**.
- A **mini player** (cover, title, previous/play/next, progress) pops up in the corner when you minimise MuGo or switch to another app. Close it with ×, or turn it off in ⚙ Settings.
- Your music is saved in `%USERPROFILE%\MuGo`. Uninstalling MuGo doesn't delete it.
- The downloader updates itself automatically, so it keeps working when YouTube changes things.

## What's new

- **▶ YouTube inside MuGo:** search YouTube, watch a video, then press **Add song** to keep the audio in your library, or **Video** to save the whole thing as an MP4 (480p up to 4K). Saved videos are on the Downloads page and play offline. The start page suggests songs from the artist you play most, which means that artist's name is searched on YouTube when you open it.
- **🎨 Colour glass:** soft coloured light behind the whole app, with thin glass on top. Opening a playlist lights the page in that playlist's colour. ⚙ Settings → Look has five colour schemes (Tide, Meadow, Candy, Honey, Dusk) and one that follows the cover of the song that's playing. Each in dark and light.
- **🎛 22 sounds and 6 new effects:** muffle, air, robot, stutter, spread and side to side, with new presets like Underwater, Party next door, Phonk, Stadium and 8-bit. On the phone, too.
- **🎚 Live pitch:** change how high a song sounds without changing how fast it is, and hear it while you drag. In the Studio and on the phone.
- **✨ Now Playing looks:** click the moving picture of the sound for the next one: bars, wave, mirror, dots or comets.
- **🪟 Real glass:** the sidebar, player, menus and buttons refract what is behind them, using a lens map calculated from the shape of each panel. You can turn it off in ⚙ Settings → Look.
- **🎤 DJ hall show:** every 16D song plays with a night-time festival: a DJ at the decks, your cover on the LED wall, a crowd that jumps on the beat, and a real light show (moving heads, haze, lasers, blinders) whose patterns and colours change with the music. Turn it off in ⚙ Settings → Extras.
- **📱 MuGo for Android:** search YouTube, keep songs and edit them right on the phone, without the PC. The editor keeps or cuts a part, and has all of the Studio's sounds plus speed, reverb, bass and fades. With Phone sync on, songs you find or edit on the phone are sent to your PC as well.
- **📶 Phone sync:** turn on ⚙ Settings → Phone sync, type the address and pairing code into the app, and every song, cover and playlist copies over your Wi-Fi for offline listening. Phone plays count in your recaps. If the phone can't connect, **Fix connection** lets it through Windows Firewall, and the panel shows whether your phone got through.
- **📊 Recaps:** monthly recaps, and the big yearly one in December, as swipeable story cards (top songs, artists, minutes, listening personality). Save a card as an image or turn a recap into a playlist. Listening from before recaps existed is included, estimated from your play counts.
- **📂 Add files from your computer:** MP3, FLAC, WAV, OGG, M4A and videos, with their tags and cover art.
- **Startup animation** (can be turned off in Settings).

## Features

- **Speed dial** on Home: nine picks based on what you listen to most. It weighs how often you play each song, likes, artists you play a lot, songs in playlists with your favourites, and what you usually play at this time of day. Right-click a song to **pin** it.
- **Playlists from YouTube:** paste a playlist link and MuGo downloads every song *and* creates a matching playlist. Any playlist can be **downloaded as a ZIP** (numbered tracks + an .m3u8 list).
- **Cover art editor:** brightness, contrast, saturation, hue, warmth, tint, blur, vignette, grain, zoom/position, a text label and looks (Vivid, Moody, Mono, Vaporwave, Night…). It always starts from the original art, which you can restore anytime.
- **Studio organisation:** songs are grouped by original, with every edited version listed underneath and labelled (16D, slowed, reverb, lo-fi…). Search, filter and sort them, and jump between versions inside the Studio.
- **Light on your computer:** a smaller ffmpeg build, unused parts left out, temporary render files cleaned up automatically, and smaller thumbnails. ⚙ Settings shows how much space your library uses and has a *Clean up* button.

- **Paste to add.** Use the search field at the top, press `Ctrl/⌘+V` anywhere on the page, or drag a link onto the window. Videos, Shorts, `music.youtube.com` links and whole playlists all work.
- **Background downloads** with live progress rings. If you close the app mid-download, it resumes the next time you start it.
- **Offline playback.** Audio (`.m4a`) and thumbnails are stored in `~/MuGo`. The whole UI is served locally and needs no CDN or internet.
- **Playlists.** Create, rename, reorder by drag and drop, or drag songs onto a playlist in the sidebar.
- **Player.** Shuffle, repeat (all/one), queue, play next, likes, seek, volume, media keys and lock-screen controls.
- **Now Playing view** with a blurred-art backdrop, a live audio visualizer and artwork that pulses on the beat.
- **💥 Aggressive shakes:** in the full-screen Now Playing view, toggle it (or press `X`) and the artwork moves with the music on springs. Kick drums give big punches, snares and hats give smaller hits, and the overall loudness adds a gentle sway, so it bounces and settles naturally instead of jittering.
- **Hide from Home:** right-click a song or a playlist (in the sidebar or on Home) → *Hide from Home*. Songs stay in your Library (with an 👁 tag) and playlists stay in the sidebar, but they no longer appear on the Home page. *Show on Home* undoes it.
- **Custom covers:** right-click a song → *Change cover image…*, or drop an image file onto any song. *Restore original cover* brings the YouTube art back.
- **Studio (music editor):**
  - Drag on the waveform to select a part, then **Cut out**, **Keep only this** (trim) or **change its speed**. Use the slider (0.5×–1.5×), or type any speed from 0.25× to 3× (`0.83`, `83%` or `1.07x`; Enter applies, ↑/↓ nudge by 0.01).
  - **Deeper** (default) works like slowing a record: pitch and tone drop with the speed, through a high-precision soxr resampler. That's the classic "slowed" sound.
  - **Keep pitch** changes only the tempo, using the studio-grade [Rubber Band](https://breakfastquay.com/rubberband/) time-stretch engine.
  - **Pitch** moves the whole song up or down by up to 12 semitones without changing its speed, live while it plays. *Keep the voice natural* moves only the notes, so singers still sound like themselves. **Warm, heavy tone** boosts the bass and softens the highs.
  - **Convolution reverb** (Room / Hall / Dreamy) with an **amount** slider, for the slowed + reverb sound: from a subtle space up to an echo as loud as the song. It has pre-delay and a low-cut so the song stays clear, and you hear it live in the quick preview. A limiter keeps everything from clipping, and edits are saved as 256 kbps AAC.
  - **🎛 Effects rack** with one-click **presets**: Nightcore, Slowed + reverb, Bass boosted, Lo-fi, Vaporwave, Karaoke, Old radio, Concert hall, Echo chamber, 16D.
    - **Tone:** 5-band EQ (sub bass, low mids, mids, presence, air).
    - **Character:** drive (saturation), bitcrush, lo-fi tape (wobble + vinyl crackle), radio/phone, vocal remover (karaoke).
    - **Modulation:** chorus, flanger, phaser, tremolo, vibrato (with speed).
    - **Echo & width:** echo (amount, time, repeats), stereo width from mono to extra wide.
    - **Volume & punch:** compressor, volume, loudness target (*match original*, streaming −14, loud −9 or max −7 LUFS).
    - Effects have automatic gain, so they change the *sound* and not the *volume*. Saved songs keep the original's loudness unless you choose a target.
  - **Parts of the song:** select a part, then **Reverse** it, **Mute** it, or **Repeat** it ×2/×3/×4.
  - **🎧 16D (binaural engine):** the music plays at a moving point around you inside a virtual room, the way "16D" tracks are made. It uses a binaural head model, so you get real time and tone differences between your ears, front/back and height cues, and the far ear is softened by your head. Echoes from all six walls/floor/ceiling each arrive from their own direction, plus the room's diffuse tail, and the bass stays centred.
    - **Movement:** circle, figure 8, ping-pong, spiral or wander, clockwise or counter-clockwise
    - **Speed, distance, breathing** (drifting closer and further away), **height** and **stereo width**
    - **Room:** none, small room, empty room, big empty hall or DJ hall, plus a room-amount slider
    - **Keep bass centred** on or off, and a **live radar** showing where the music is
    - Apply it to the whole song or only to parts marked with **8D this part**. The live preview uses the same engine as the saved file. The engine is tuned to keep the original sound quality: it corrects the head model's tone, keeps the bass in sync, and the audio is only compressed once, at the very end. **Classic 8D** (simple left/right circling) is still available.
  **Everything plays live** while you change it: pitch, speed, effects, reverb, 16D, reversed and repeated parts, fades. *Hear the finished file* (under Export) plays the file exactly as it will be saved.
  - Set fade in/out, undo/redo, zoom (`Ctrl`+scroll) and preview the edit live before saving.
  - **Save as new song** renders it with ffmpeg into your library. The original is kept.

| YouTube | Now playing | Studio |
|---|---|---|
| ![](docs/site/img/yt.jpg) | ![](docs/site/img/np.jpg) | ![](docs/site/img/studio.jpg) |

## Run from source (macOS / Linux / developers)

### Setup (one time)

You need **Python 3.9+** and **ffmpeg**:

| OS | Install ffmpeg |
|---|---|
| macOS | `brew install ffmpeg` |
| Windows | `winget install ffmpeg` |
| Linux | `sudo apt install ffmpeg` |

> Recommended: also install [Deno](https://deno.com) (`brew install deno` / `winget install deno`). yt-dlp uses it to handle YouTube's newer protections.

### Run it

```bash
git clone https://github.com/froodyofficial-maker/MuGo.git
cd MuGo
./run.sh          # macOS / Linux
```

On Windows, double-click **`run.bat`**.

The launcher creates a virtual environment, installs and updates the dependencies, then starts the server and **opens MuGo in your browser** at <http://localhost:7777>. Keep the terminal window open while you use it.

Tip: in Chrome or Edge, use **⋮ → Cast, save and share → Install page as app** to give MuGo its own window and dock icon.

#### Options

| | |
|---|---|
| `./run.sh --port 8000` | use a different port |
| `./run.sh --no-browser` | don't open a browser tab |
| `MUGO_HOME=/path/to/folder ./run.sh` | store the library somewhere else (default `~/MuGo`) |

## Keyboard shortcuts

| Key | Action |
|---|---|
| `Space` | play / pause (in Studio: preview the edit) |
| `←` `→` | seek 5 s · `Shift` + arrows: previous / next track |
| `↑` `↓` | volume |
| `L` `S` `R` `M` `F` | like · shuffle · repeat · mute · full-screen now playing |
| `X` | aggressive shakes (in full-screen Now Playing) |
| `/` | focus the "add link" bar |
| Studio: `Del` `K` `Esc` `Ctrl+Z` `+`/`−` | cut selection · keep only selection · clear selection · undo · zoom |

## How it works

```
mugo/server.py      Flask server: library (library.json), yt-dlp download queue, ffmpeg editor renders
mugo/static/        the web app (plain HTML/CSS/JS, no build step)
packaging/          Windows build: PyInstaller + Inno Setup (built by .github/workflows/build-windows.yml)
~/MuGo/             your data: audio/, thumbs/, library.json
```

## Troubleshooting

- **A download fails.** YouTube changes often. Quit MuGo from the tray and open it again (it fetches the newest downloader on start), then hit the ↻ retry button on the song. From source, `run.sh`/`run.bat` updates it.
- **Something else is wrong (Windows app).** The log is at `%USERPROFILE%\MuGo\mugo.log`.
- **"ffmpeg not found".** Install it (see Setup) and restart.
- For personal use only. Respect YouTube's Terms of Service and artists' copyrights.
