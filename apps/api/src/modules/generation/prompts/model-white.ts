import type { ModelWhitePoseId } from '@vertexidea/shared'
import type { WhiteBgDossier } from './white-bg.js'

/**
 * Pose and common segments from the motoutu skill pack (姿势库.json, 2026-11-09).
 * Image roles are named for this pipeline's ref order:
 * 图1 identity, 图2 fullbody, 图3.. shoes, last image optional garment.
 */
const POSE: Record<ModelWhitePoseId, string> = {
  'P1-1':
    'POSE: standing in a light walking stance facing the camera, the front foot planted flat slightly toward the camera and turned about 30 degrees so its outer profile and toe are fully readable, the back foot behind with the heel lifted off the floor and only the toe touching, weight on the back leg, hips slightly angled, arms relaxed and hanging naturally with a small gap from the body.',
  'P1-2':
    'POSE: standing in a three-quarter body angle to the camera, one leg crossed in front of the other with the toe pointed to the floor and the heel raised, the other leg straight and bearing the weight, torso turned slightly while the face and eyes look into the lens, one hand resting lightly at the hip, the crossed foot lifted enough that the shoe\'s side profile and heel shape are fully visible.',
  'P1-3':
    'POSE: standing square to the camera with feet slightly apart and both feet turned about 45 degrees outward, both shoes resting flat and fully visible from a top-front angle that shows the vamp, the bow and the toe shape, hands loosely clasped in front of the waist, shoulders relaxed, calm confident expression.',
  'P1-4':
    'POSE: standing with the body turned about 20 degrees, one foot a half-step forward and the other back, both heels down, so the front shoe shows its inner quarter and the back shoe shows its outer heel and heel height, arms relaxed at the sides, face and eyes looking into the lens.',
  'P2-1':
    'POSE: sitting on a plain matte white cube pedestal placed slightly right of centre, legs crossed at the knee, the front leg extended diagonally toward the lower left of the frame with the foot raised a little above the floor and the toes pointed down so the shoe\'s top and side read clearly, the back foot resting on the floor with the shoe\'s outer profile toward the camera, upper body slightly leaning back, one hand resting on the thigh and the other on the edge of the cube.',
  'P2-2':
    'POSE: sitting sideways on a plain matte white cube pedestal, both legs together and angled to one side with the ankles lightly crossed, both shoes side by side facing the camera in a clean 45-degree profile so both shoes and both heels are readable at once, upper body upright and turned toward the lens, hands resting on the cube.',
  'P2-3':
    'POSE: sitting on the front edge of a plain matte white cube pedestal, one leg extended forward with the heel on the floor and the toe lifted so the front of the shoe faces the camera, the other leg bent with the foot tucked slightly back, one hand on the extended knee, the other hand supporting behind on the cube, upper body leaning slightly forward toward the camera.',
  'P2-4':
    'POSE: sitting upright on a plain matte white cube pedestal, both feet flat on the floor and slightly apart, ankles uncrossed, both shoes facing the camera so both vamps and both toe shapes are readable at once, hands resting on the knees, shoulders relaxed.',
}

const CAMERA =
  'CAMERA: full body head to toe; the model fills about 85% of the frame height with only a small 12-15% margin below the soles, so both shoes sit in the lower quarter of the frame; camera at about knee height and level, the feet being the closest part of the body to the lens while the head is further away, so the shoes read noticeably larger through natural perspective, with no wide-angle distortion on the face and no steep top-down angle; 85mm lens at f/8-f/11 so the whole figure including every detail of the shoes is tack sharp; soft even studio beauty light with a clean catchlight, gentle natural contact shadow under the shoes; true-to-life colour; subtle fine film grain; high-end e-commerce lookbook finish.'

const SKIN =
  'SKIN (clean but real): a woman with naturally clear skin - absolutely no acne, no pimples, no moles, no freckles, no pigment spots, no scars, no marks, no redness patches - while keeping real texture: visible natural pores on nose, cheekbones and forehead, fine dynamic expression lines at the outer eye corners and under the eyes, soft nasolabial creases, natural tone variation (warmer pinker cheeks and nose tip, slightly deeper cooler jaw and neck), a thin natural sebum sheen only on forehead, nose bridge and upper cheekbones.'

const REALISM =
  'REAL PHOTOGRAPHY, NOT AI: natural facial asymmetry, eyebrows slightly different with one a little higher, eyes not identical, a few stray baby hairs and flyaway wisps at the hairline; believable anatomy with correct knees, ankles and toes; no doll face and no waxy plastic skin.'

const BACKGROUND =
  'BACKGROUND: pure white seamless #FFFFFF, completely empty, no gradient, no grey tint, nothing but the model, clean crisp separation between the subject and the background with no halo and no soft edge.'

const AVOID =
  'STRICTLY AVOID: grey or coloured backdrop, props other than a plain white cube, wrong shoe colour or missing ornaments, different heel shape, cropped feet or shoes, shoes hidden by the hem, extra or deformed toes, plastic or airbrushed skin, CGI, 3D render, soft focus, motion blur, text, watermark, logo.'

/**
 * One still. Image order is identity, fullbody, ordered shoe refs, optional garment.
 * No garment image: wear the outfit already on 图2. Shoes still come from the product.
 */
export function buildModelWhitePosePrompt(args: {
  pose: ModelWhitePoseId
  dossier: WhiteBgDossier
  productCount: number
  hasGarment: boolean
  hemNote?: string
  userPrompt?: string
}): string {
  const shoeEnd = 2 + args.productCount
  const shoeRange = args.productCount === 1 ? '图3' : `图3至图${shoeEnd}`
  const hem = args.hemNote?.trim() ? ` Hem note: ${args.hemNote.trim()}.` : ''
  const model = args.hasGarment
    ? 'MODEL: 图1 is the only face reference - her exact face, bone structure, hair colour and hairstyle, skin tone. 图2 locks body shape and proportions only. Do not use any other face. Completely ignore the clothing and the shoes in 图1 and 图2. Her expression is natural and relaxed with a closed-mouth subtle smile, eyes looking straight into the camera lens with true catchlights.'
    : 'MODEL: 图1 is the only face reference - her exact face, bone structure, hair colour and hairstyle, skin tone. 图2 locks body shape, proportions, and the outfit she is already wearing. Do not use any other face. Keep that outfit. Completely ignore the shoes in 图1 and 图2. Her expression is natural and relaxed with a closed-mouth subtle smile, eyes looking straight into the camera lens with true catchlights.'
  const wardrobe = args.hasGarment
    ? `WARDROBE: 图${shoeEnd + 1} is the garment to wear. Reproduce that garment faithfully (cut, colour, fabric, pattern). Ignore the clothing in 图1 and 图2. The hem stays clear of the shoes.${hem}`
    : 'WARDROBE: wear the clothing visible on 图2, the same outfit in every frame. Reproduce its cut, colour, fabric and pattern. Do not replace it with a different wardrobe. If the hem would hide the shoes, raise it only enough that both shoes stay fully visible, without redesigning the garment.'
  const note = args.userPrompt?.trim()
    ? `USER NOTE (apply only where it does not change the face, the shoe, or this pose): ${args.userPrompt.trim()}`
    : ''
  return [
    'Ultra sharp photorealistic e-commerce lookbook photograph, vertical full-body framing.',
    POSE[args.pose],
    model,
    wardrobe,
    `SHOES = THE HERO PRODUCT, highest priority: both feet wear exactly the shoe in ${shoeRange}. Those images are one pair of ${args.dossier.colorName} shoes (${args.dossier.colorHex}), material ${args.dossier.material}. Identical colour, identical material and surface texture, identical hardware and ornaments (bows, straps, buckles, stitching, logo placement), identical heel shape, height and heel tip colour, correctly built left and right shoe, correct realistic scale on the foot. Only these structures that are actually visible — do not invent seams, hardware, or sole patterns that are not listed: ${args.dossier.structure}. The shoes are rendered with maximum micro-detail and read as large as possible, each shoe about one fifth of the image width, the sharpest element in the frame, fully visible, never hidden by the hem, never cropped by the frame, never blurred.`,
    CAMERA,
    SKIN,
    REALISM,
    BACKGROUND,
    AVOID,
    note,
  ]
    .filter(Boolean)
    .join('\n')
}
