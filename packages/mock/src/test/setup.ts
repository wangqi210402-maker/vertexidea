import { afterAll, afterEach, beforeAll } from 'vitest'
import {
  resetMockAuthority,
  startMockServer,
  stopMockServer,
} from '../node.js'

beforeAll(() => {
  startMockServer()
})

afterEach(() => {
  resetMockAuthority()
})

afterAll(() => {
  stopMockServer()
})
