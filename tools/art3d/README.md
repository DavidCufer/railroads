# 3D art: app icon (crest) and intro clip

Owner (2026-11-04): the app icon is the crest (brass shield, 3D engine with plough, "IRON & STEAM" banner); the intro
plays a short 3D clip of the engine arriving at night and fades into the crest. These are the only pre-rendered pictures
in the app (an owner-approved exception to "all graphics procedural"; see SPEC deviations).

The engine is a real 3D model (three.js primitives: boiler, smokebox, wheels, buffers, plough, lamp, steam sprites),
rendered in headless Chromium. three.js is NOT a project dependency; install it here only when re-rendering:

    cd tools/art3d && npm i --no-save --no-package-lock three@0.170.0

## Files
- `scene.js` + `index.html`: the scene. Query parameters: `size` or `w`/`h` (pixels), `cam`, `look`, `fov`, `exp`
  (exposure), `bg=crest` (transparent background, no bloom: the engine for the shield), `plough=0`, `t=<seconds>`
  (animation time: the engine runs in from 55 m and stops at 3.6 s; steam is born at the chimney and left behind).
- `shoot.mjs "<query>" out.png`: renders one picture (serves this folder to the page itself).
- `film.js`: the intro film (Phase 105, 7.2 s in three shots: viaduct over the lake, trackside pass, station). `scene.js`
  loads it with `film=1`; it adds the sets, the coaches and the moving rods, and gives `shoot(frame)`.
- `film-textures.js`: the film's painted textures (sky, weathered paint and lettering, coach sides, brick, trees, steam).
- `shoot-film.mjs <outdir> <from-to|a,b,c> [w] [h] [samples]`: renders its frames in one browser. Frames that exist are
  skipped, so a stopped run goes on where it was. `samples` is the number of moments averaged per frame (motion blur);
  0 = as designed.
- `crest.html` + `shoot-crest.mjs`: composes the crest (SVG shield, banner and text around `art/icon/crest-engine-1024.png`).

## Commands used

The icon (2026-12-24; frame 3000 = `PORTRAIT` in `film.js`: the film's engine and evening sky, lit for small sizes):

    node shoot-film.mjs out 3000 1024 1024 14 && cp out/f3000.png ../../art/icon/crest-engine-1024.png
    node shoot-crest.mjs "$PWD/crest.html?bg=1" ../../art/icon/crest-1024.png
    node shoot-crest.mjs "$PWD/crest.html?bg=0" ../../art/icon/crest-foreground-1024.png
    node shoot-crest.mjs "$PWD/crest.html?bg=frame" ../../art/icon/crest-frame-1024.png    # copy to public/intro/crest-frame.png
    node ../icon/generate.mjs && node ../icon/check.mjs                                     # launcher PNGs, store icon, mask sheet

The intro film (2026-12-24):

    for k in 0 1 2; do node shoot-film.mjs frames 0-215/3+$k & done; wait
    for p in 1 2; do ffmpeg -y -framerate 30 -i frames/f%04d.png -vf "scale=out_color_matrix=bt709:out_range=tv,format=yuv420p" \
      -colorspace bt709 -color_primaries bt709 -color_trc bt709 -color_range tv -c:v libvpx-vp9 -b:v 0 -crf 40 -row-mt 1 \
      -cpu-used 2 -force_key_frames 3.9 -auto-alt-ref 1 -lag-in-frames 25 -pass $p -an ../../art/intro/arrival.webm; done
    ffmpeg -i ../../art/intro/arrival.webm -vf "select=eq(n\,215),scale=in_color_matrix=bt709:in_range=tv,format=rgb24" -frames:v 1 last.png
    ffmpeg -i last.png -q:v 2 ../../art/intro/arrival-last.jpg      # from the packed clip, so nothing jumps; copy both to public/intro/

`-force_key_frames 3.9`: the arrival shot starts there (`CUT_2`), and `index.html` jumps to it for players who know the film.
The last frame must keep the engine where it is (`CLIP_ANCHOR` in `src/ui/intro.ts`): the crest closes in on it.

## Masters (`art/`)
- `art/icon/crest-1024.png`: the full icon (green square), source for the legacy mipmaps and the 512 store icon.
- `art/icon/crest-foreground-1024.png`: shield + banner on transparent, source for the adaptive-icon foreground and
  the intro's crest.
- `art/icon/crest-engine-1024.png`: the engine's portrait, used inside the crest.
- `art/intro/viaduct-still.jpg`: frame 12 of the film (for the store feature graphic, `tools/store/feature.mjs`).
- `art/intro/arrival.webm`: the intro film, 1280x720, 30 fps, VP9, no sound.
- `art/intro/arrival-last.jpg`: the clip's last frame (frame 215), for the intro's still fallback (Phase 88).
- `art/icon/crest-frame-1024.png`: the brass rim + banner with the shield's field cut out (`crest.html?bg=frame`): the
  intro's frame that settles on the shield-shaped window (Phase 88). The field's outline in the 512 box is
  `M256 62 L410 112 Q416 292 256 414 Q96 292 102 112z`.
