# Avatar do assistente

O Tom usa a geometria e a pelúcia da [bloub](https://github.com/NorbertBodziony/bloub) (MIT), a mesma base do avatar do OpenBot.

- **Plano**: o contorno da forma numa cor sólida, com os olhos recortados.
- **Pelúcia**: o corpo é uma foto de feltro em cinza (`public/aglabs/plush/<forma>.webp`, 384 px, ~16 KB), tingida uma vez por cor num canvas (`src/aglabs/assistant/plush.ts`). Os olhos são um patim de feltro (`pad-x.webp`, `pad-y.webp`) montado em fatias sobre cada olho, sem esticar.
- Parado por padrão. Os olhos piscam no hover (depois de 1 s), olham em volta enquanto o Tom pensa e piscam de vez em quando enquanto ele trabalha. Nada se move com "reduzir movimento".

Só o corpo da forma escolhida é baixado. A licença da bloub está em `public/aglabs/plush/LICENSE-bloub.txt`.

## Gerar de novo

`src/aglabs/assistant/avatar-data.ts` é gerado; não edite à mão.

1. Clone a bloub, salve o script abaixo como `tools/aglabs/export.ts` e rode `MIX=1 npx jiti tools/aglabs/export.ts > bloub.json` (`MIX=1` centraliza o olhar, como no OpenBot).
2. `python3 scripts/aglabs/avatar/avatar_data.py bloub.json src/aglabs/assistant/avatar-data.ts`.
3. Imagens: `magick src/plush/assets/forme-<forma>.webp -resize 384x384 -quality 82 public/aglabs/plush/<forma>.webp`; patins com `-resize 33%`.

```ts
import { BotEngine } from '../../src/bot/engine.js'
import { SHAPES } from '../../src/bot/skins.js'
import { EXPRESSIONS } from '../../src/bot/expressions.js'
import { matrice } from '../peluche/geometrie.js'
import { GENERIC_PAD } from '../../src/plush/catalogue.js'

const R = 100
const r2 = (n: number) => Math.round(n * 100) / 100
const r3 = (n: number) => Math.round(n * 1000) / 1000
function still(radii: number[], expr: any) {
  const e = new BotEngine(R, 'idle', radii, expr)
  // no drift, no blink: the face exactly as designed
  e.setLook({ yaw: Number(process.env.YAW ?? 0), pitch: Number(process.env.PITCH ?? 0), mix: Number(process.env.MIX ?? 0), spin: 0, wander: 0, blink: 0 }, 0, 0)
  return e.sample(3)
}
const shapes: Record<string, string> = {}
for (const s of SHAPES) shapes[s.id] = still(s.radii, null).bodyPath.replace(/(\d+\.\d{2})\d+/g, '$1')
const faces: Record<string, Record<string, unknown>> = {}
for (const s of SHAPES) {
  faces[s.id] = {}
  for (const x of EXPRESSIONS) {
    const f = still(s.radii, x)
    faces[s.id][x.id] = f.eyes.map((e) => {
      const m = matrice(e.matrix).map((v, i) => (i < 4 ? r3(v) : r2(v)))
      return { w: r2(e.w), h: r2(e.h), m, open: r3(e.open), rest: r3((e as any).rest ?? 1) }
    })
  }
}
console.log(JSON.stringify({ shapes, faces, pad: { kw: GENERIC_PAD.kw, kh: GENERIC_PAD.kh } }))
```
