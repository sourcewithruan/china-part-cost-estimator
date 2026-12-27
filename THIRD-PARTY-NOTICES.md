# Third-party notices

The code of this repository is under the MIT License, see `LICENSE`. The text of the skill `check-china-factory-order` is under CC BY 4.0, see `licenses/CC-BY-4.0.txt`. The name Ruan and the Ruan logo (`src/ruan.svg`) are not covered by either license. The parts below keep their own licenses. The full texts are in `licenses/`.

## Open CASCADE Technology (STEP reader)

This software uses Open CASCADE Technology. The library and its use are covered by the GNU Lesser General Public License, version 2.1, with the Open CASCADE exception 1.0.

| Item | Value |
|---|---|
| Files | `src/vendor/opencascade.wasm.gz`, `src/vendor/opencascade.js`, `skills/*/scripts/opencascade.wasm.gz`; also stored inside `ruan.mjs`, `ruan-mcp.mjs` and `part-cost-estimate.html` |
| Build | npm package `replicad-opencascadejs` 1.2.1, file `dist/replicad_single.wasm`, LGPL-2.1-only |
| SHA-256 of the unpacked wasm | `a9335919fa64bfeaee3e241d3139ad134022682429c6688e20d8ca12093d33d9` |
| SHA-256 of `opencascade.js` | `465b68c209b416396857fad30a6e33e7f5407907373cfe240c194af6d80c4a1d` |
| Library source | https://github.com/Open-Cascade-SAS/OCCT, tag V8_0_1, commit `b8f597c677811d1f9f4d8a97f5ae2825c0353a42` |
| Changes to the library and build system | https://github.com/taucad/opencascade.js, tag v3.1.0, commit `341fa789f49ce73db76a0209d89ae518cc64a52d`, folder `src/patches` |
| Link configuration and wrapper code | https://github.com/sgenoud/replicad, commit `5e4ad9bb5a35bb9ae0571e91c25fa1897ba0570c`, folder `packages/replicad-opencascadejs` |
| License texts | `licenses/opencascade-LGPL-2.1.txt`, `licenses/opencascade-exception-1.0.txt` |

The library in this build is a changed version of Open CASCADE Technology: the build system applies its patches before it compiles. This repository changes nothing further.

Complete corresponding source: the [release page](https://github.com/sourcewithruan/china-part-cost-estimator/releases) that offers the programs also offers the three source trees at the commits above, as `opencascade-source-OCCT.tar.gz`, `opencascade-source-opencascade.js.tar.gz` and `opencascade-source-replicad.tar.gz`.

Replacing the library: `ruan.mjs` and `ruan-mcp.mjs` load a file `opencascade.wasm.gz` from their own folder in place of the stored copy. In the skill packages this file is in `scripts/`. In the cost page the library is the base64 text of the element `<script id="kernel">`. `npm run build` builds all programs with a changed library from `src/vendor/`. Changing the programs for own use, and reverse engineering to debug such changes, is allowed.

The compiled library contains runtime code of Emscripten 6.0.5 (MIT or NCSA), musl (MIT), LLVM libc++, libc++abi and compiler-rt (Apache-2.0 with LLVM exceptions) and the memory allocator mimalloc (MIT, Copyright (c) 2018-2025 Microsoft Corporation, Daan Leijen): `licenses/emscripten-LICENSE.txt`, `licenses/musl-COPYRIGHT.txt`, `licenses/llvm-libcxx-LICENSE.txt`, `licenses/mimalloc-MIT.txt`.

## JavaScript packages inside `ruan-mcp.mjs`

| Package | Version | License | Text |
|---|---|---|---|
| @modelcontextprotocol/server, @modelcontextprotocol/core | 2.6.0 | Apache-2.0, older parts MIT | `licenses/mcp-sdk-LICENSE.txt` |
| @opentelemetry/api | 1.9.1 | Apache-2.0 | `licenses/opentelemetry-api-Apache-2.0.txt` |
| zod | 4.6.7 | MIT | `licenses/zod-MIT.txt` |
| ajv | 8.18.0 | MIT | `licenses/ajv-MIT.txt` |
| ajv-formats | 3.0.1 | MIT | `licenses/ajv-formats-MIT.txt` |
| fast-deep-equal | 3.1.3 | MIT | `licenses/fast-deep-equal-MIT.txt` |
| json-schema-traverse | 1.0.0 | MIT | `licenses/json-schema-traverse-MIT.txt` |
| content-type | 1.0.5 | MIT | `licenses/content-type-MIT.txt` |
| fast-uri | 3.1.9 | BSD-3-Clause | `licenses/fast-uri-BSD-3-Clause.txt` |

The packages are bundled and minified.

## Geist (typeface of the three pages)

Geist 1.800, variable weight, subset of 288 glyphs in WOFF2 format. Copyright 2024 The Geist Project Authors (https://github.com/vercel/geist-font). SIL Open Font License 1.1, `licenses/geist-OFL-1.1.txt`.

## Published numbers

Rates, durations and holidays come from public pages. A value that was taken from a page names the page and the date on which it was read. Guesses are marked as guesses. There are 13 factors for the spread of published prices: 12 were calculated here from those prices, and the 13th, for vacuum casting by an online platform, is partly a guess. 27 densities are common material values without a source. The licenses of this repository do not cover the linked pages. UK bank holidays: contains public sector information licensed under the Open Government Licence v3.0.
