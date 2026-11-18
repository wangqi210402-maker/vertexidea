/**
 * Random wardrobe, shoes, hair color, and accessories for one model-studio job.
 * Repeats across jobs are allowed. A fresh draw keeps a batch from copying
 * one default outfit.
 */

export type ModelStudioLook = {
  wardrobe: string
  shoes: string
  hair: string
  accessory: string
}

const GARMENTS = [
  'tailored vest over a camisole, with a pleated mini skirt',
  'cropped bouclé jacket and a leather mini skirt',
  'one-shoulder knit and a column skirt ending at mid-calf',
  'wrap blouse in matte crepe and a bias-cut skirt to the knee',
  'shirt dress with contrast piping, belted, hem above the ankle',
  'halter top and tailored shorts ending at mid-thigh',
  'cropped double-breasted blazer and a slit skirt to the knee',
  'off-shoulder bodice and a full skirt ending just below the knee',
  'fine-gauge turtleneck tucked into a high-waisted A-line skirt',
  'structured corset bodice worn separate from a pencil skirt to the knee',
  'cropped capelet over a knee-length slip dress',
  'kimono-sleeve jacket and shorts ending above the knee',
  'sailor-collar blouse and a pleated skirt to the knee',
  'square-neck top and a bubble-hem skirt to the knee',
  'belted cropped trench over a mini skirt',
  'embroidered tunic and cropped trousers ending above the ankle',
  'short cardigan and a matching skirt to mid-calf',
  'knit polo and a satin skirt to the knee',
  'color-block bandeau with a high-waisted skirt',
  'peplum top and a straight skirt to the knee',
  'ruffle-neck blouse and culottes ending above the ankle',
  'tuxedo jacket and tailored shorts',
  'draped cowl top and a fitted skirt to the knee',
  'puff-sleeve smock with a dropped waist and a hem at the knee',
] as const

const COLORS = [
  'ivory',
  'black',
  'navy',
  'camel',
  'rust',
  'chocolate',
  'cobalt',
  'emerald',
  'blush',
  'wine',
  'sand',
  'terracotta',
  'forest green',
  'powder blue',
  'cream',
  'ink blue',
] as const

const SHOES = [
  'black patent pointed pumps',
  'oxblood leather slingback heels',
  'ivory satin pointed pumps',
  'nude leather pointed pumps',
  'emerald suede slingback heels',
  'metallic silver strappy pointed heels',
  'chocolate crocodile-embossed pumps',
  'navy grosgrain slingback heels',
  'burgundy velvet pointed pumps',
  'camel suede pointed heels',
  'scarlet leather pointed pumps',
  'taupe lizard-embossed slingbacks',
] as const

const HAIR_COLORS = [
  'black',
  'dark brown',
  'chestnut',
  'auburn',
  'honey brown',
  'ash brown',
  'espresso',
  'copper',
] as const

const HAIR_LENGTH: Record<string, string> = {
  long: 'long',
  short: 'short',
  medium: 'medium-length',
  curly: 'curly',
  straight: 'straight',
  ponytail: 'a polished ponytail of',
  bun: 'a low bun of',
}

const FREE_HAIR = [
  'long',
  'short',
  'medium-length',
  'curly',
  'a polished ponytail of',
] as const

const ACCESSORIES = [
  'no jewelry',
  'small pearl stud earrings',
  'a thin gold chain necklace',
  'a slim gold hair pin',
  'a tortoiseshell claw clip',
  'a narrow silk scarf at the neck',
  'a single drop earring',
  'a fine silver bracelet and no necklace',
  'a black velvet hair bow',
  'small hoop earrings',
] as const

function pickIndex(length: number, random: () => number): number {
  return Math.floor(random() * length)
}

function hairPhrase(
  hairStyle: string | undefined,
  color: string,
  random: () => number,
): string {
  const locked = hairStyle ? HAIR_LENGTH[hairStyle] : undefined
  const length = locked ?? FREE_HAIR[pickIndex(FREE_HAIR.length, random)]!
  return `${length} ${color} hair`
}

/** One draw per still. Garments differ inside the batch; other axes are independent. */
export function assignModelStudioLooks(
  count: number,
  random: () => number = Math.random,
  hairStyle?: string,
): ModelStudioLook[] {
  if (!Number.isFinite(count) || count < 1) return []
  const garments = [...GARMENTS]
  for (let i = garments.length - 1; i > 0; i--) {
    const j = pickIndex(i + 1, random)
    const current = garments[i]!
    garments[i] = garments[j]!
    garments[j] = current
  }
  const looks: ModelStudioLook[] = []
  for (let i = 0; i < count; i++) {
    const garment = garments[i % garments.length]!
    const color = COLORS[pickIndex(COLORS.length, random)]!
    const shoe = SHOES[pickIndex(SHOES.length, random)]!
    const hairColor = HAIR_COLORS[pickIndex(HAIR_COLORS.length, random)]!
    looks.push({
      wardrobe: `${color} ${garment}`,
      shoes: shoe,
      hair: hairPhrase(hairStyle, hairColor, random),
      accessory: ACCESSORIES[pickIndex(ACCESSORIES.length, random)]!,
    })
  }
  return looks
}

const GARMENT_HINT =
  /裙|裤|衣|衫|外套|西装|吊带|针织|蕾丝|大衣|风衣|背心|短裤|dress|skirt|blouse|jacket|trouser|coat|gown|shorts|vest/i

const ACCESSORY_HINT = /耳环|项链|发夹|发饰|饰品|围巾|手链|earring|necklace|bracelet|scarf/i

export function userNamedGarment(text: string | undefined): boolean {
  return Boolean(text && GARMENT_HINT.test(text))
}

export function userNamedAccessory(text: string | undefined): boolean {
  return Boolean(text && ACCESSORY_HINT.test(text))
}

/** Write the random draw into the image prompt. Omitted parts stay as written. */
export function stampModelStudioLook(
  prompt: string,
  look: ModelStudioLook,
  parts: { hair?: boolean; wardrobe?: boolean; shoes?: boolean; accessory?: boolean } = {
    hair: true,
    wardrobe: true,
    shoes: true,
    accessory: true,
  },
): string {
  let text = prompt
  if (parts.hair && text.includes('HAIR:')) {
    text = text.replace(/HAIR:.*?(?=WARDROBE:)/, `HAIR: ${look.hair}. `)
  }
  if (parts.wardrobe && text.includes('WARDROBE:')) {
    text = text.replace(/WARDROBE:.*?(?=SHOES:)/, `WARDROBE: ${look.wardrobe}. `)
  }
  if (parts.shoes && text.includes('SHOES:')) {
    text = text.replace(/SHOES:.*?(?=ACCESSORY:|POSE:|$)/, `SHOES: ${look.shoes}. `)
  }
  if (parts.accessory) {
    const line = `ACCESSORY: ${look.accessory}.`
    if (text.includes('ACCESSORY:')) {
      text = text.replace(/ACCESSORY:.*?(?=POSE:|$)/, `${line} `)
    } else if (text.includes('POSE:')) {
      text = text.replace('POSE:', `${line} POSE:`)
    } else {
      text = `${text} ${line}`
    }
  }
  if (!text.includes('WARDROBE:') && parts.wardrobe) {
    text = `HAIR: ${look.hair}. WARDROBE: ${look.wardrobe}. SHOES: ${look.shoes}. ACCESSORY: ${look.accessory}. ${text}`
  }
  return text
}
