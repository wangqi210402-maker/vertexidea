/** Static login backdrop. Files live in `public/login-wall` and ship with the SPA. */
export const loginWallItems = Array.from({ length: 16 }, (_, index) => ({
  image: `/login-wall/${String(index + 1).padStart(2, '0')}.webp`,
}))
