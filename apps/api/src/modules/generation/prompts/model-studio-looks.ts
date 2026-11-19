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
  'tailored wool vest over a fine knit, with a pleated skirt to the knee',
  'cropped bouclé jacket and a leather pencil skirt to the knee',
  'matte crepe wrap blouse and a bias-cut skirt to the knee',
  'crisp cotton shirt dress, belted, hem above the ankle',
  'fine-gauge turtleneck tucked into a high-waisted A-line skirt',
  'cropped double-breasted blazer and a slit skirt to the knee',
  'ivory poplin shirt and a structured skirt just below the knee',
  'soft cashmere crewneck and a tailored skirt to the knee',
  'short cardigan over a camisole and a matching skirt to mid-calf',
  'navy knit polo tucked into a straight skirt to the knee',
  'belted cropped trench over a knee-length skirt',
  'collarless wool jacket and a knee-length skirt',
  'linen shirt with the sleeves rolled once and a tailored skirt to the knee',
  'black merino turtleneck and a charcoal pencil skirt to the knee',
  'tailored waistcoat and a midi skirt with a front slit',
  'peplum blouse and a straight skirt to the knee',
  'draped cowl blouse and a fitted skirt to the knee',
  'embroidered cotton tunic and cropped trousers ending above the ankle',
  'square-neck knit and a straight skirt to the knee',
  'soft cardigan and a column skirt ending at mid-calf',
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
  'thin gold-rimmed eyeglasses',
  'small pearl stud earrings',
  'a thin gold chain necklace',
  'a slim gold hair pin',
  'a tortoiseshell hair pin',
  'a narrow silk scarf at the neck',
  'a single small drop earring',
  'a fine silver bracelet and no necklace',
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
