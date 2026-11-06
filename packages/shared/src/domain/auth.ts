import type { Me } from './me.js'

/** Login credentials — never store plaintext on the client beyond the submit body. */
export type LoginRequest = {
  email: string
  password: string
}

export type LoginResponse = {
  token: string
  user: Me
}

export type LogoutResponse = {
  ok: true
}
