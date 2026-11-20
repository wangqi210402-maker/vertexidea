/** Account snapshot the replica app may show. No secrets, no session id. */
export type ReplicaSession = {
  userId: string
  orgId: string
  projectId: string
  displayName: string
  avatarUrl: string | null
  phoneMasked: string | null
  email: string | null
  planName: string
  pointsBalance: number
}
