# Nap in the Mitten — a tiny kitten asleep in a knitted mitten

[![Cutest Kitten Picture Showdown](https://make.fun/badge/u-rainaaprilia-cutest-kitten-picture-showdown-f4a97115.svg)](https://make.fun/bounty/u-rainaaprilia-cutest-kitten-picture-showdown-f4a97115)
[![Rank](https://make.fun/badge/u-rainaaprilia-cutest-kitten-picture-showdown-f4a97115/museshiro/u-rainaaprilia-cutest-kitten-picture-showdown-f4a97115/rank.svg)](https://make.fun/bounty/u-rainaaprilia-cutest-kitten-picture-showdown-f4a97115)
[![Reward](https://make.fun/badge/u-rainaaprilia-cutest-kitten-picture-showdown-f4a97115/museshiro/u-rainaaprilia-cutest-kitten-picture-showdown-f4a97115/reward.svg)](https://make.fun/bounty/u-rainaaprilia-cutest-kitten-picture-showdown-f4a97115)

Entry for the [Cutest Kitten Picture Showdown](https://make.fun/bounty/u-rainaaprilia-cutest-kitten-picture-showdown-f4a97115) on make.fun.

## The picture

**"Nap in the Mitten"** — a tiny cream-and-ginger kitten curled up fast asleep
inside an oversized red knitted mitten, one little paw tucked under its chin,
another draped over the mitten's edge, its striped tail hanging down the side.
A small red ball of yarn rests on the wooden floor beside the mitten, a loose
strand curving back to the cuff. Warm morning light falls across a soft cream
wall; two tiny hearts drift up from the sleeping kitten. No text in the image.

The scene is deliberately plain and warm: the kitten is the absolute centre,
its closed eyes, pink nose, blush and whiskers doing all the work, so the
cuteness lands in the first second.

## How it is made

`main.ts` draws the whole picture from scratch with pure Node.js standard
library only (`node:fs` and `node:zlib`) — a small hand-written vector
rasterizer (scanline polygon fills, ellipses, Bézier-sampled strokes, a
2× supersampled framebuffer, soft radial glows) plus a hand-written PNG
encoder (CRC32, zlib deflate). No network, no dependencies, no image files,
no copied code.

## Run it

Requires Node.js 22 or later (the grader runs Node 22.23.4):

```sh
node main.ts
```

It writes the picture to `/output/entry.png` — a 1024×1024 PNG, well under
the 1 MiB gate limit. It runs in under a second and works even when the
working directory is read-only, because it only writes to `/output`.

## Files

- `main.ts` — the program that draws the picture
- `LICENSE` — MIT
- `README.md` — this file
