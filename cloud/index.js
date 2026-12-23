import { initializeApp } from 'firebase-admin/app'
import { getAuth } from 'firebase-admin/auth'
import { getFirestore } from 'firebase-admin/firestore'
import { defineSecret } from 'firebase-functions/params'
import { onRequest } from 'firebase-functions/v2/https'
import { createOwnerChat, origin, projectId } from './proxy.js'

const owner = defineSecret('MONGLE_OWNER_EMAIL')
const apiKey = defineSecret('OPENAI_API_KEY')
let app
const backend = () => app ??= initializeApp({ projectId })

export const mongleChat = onRequest({
  region: 'asia-northeast3',
  invoker: 'public', // Allow the browser's preflight. The handler verifies Firebase tokens.
  cors: new RegExp('^' + origin.replaceAll('.', '\\.') + '$'),
  minInstances: 0,
  maxInstances: 1,
  timeoutSeconds: 60,
  secrets: [owner, apiKey],
}, createOwnerChat({
  verifyToken: token => getAuth(backend()).verifyIdToken(token),
  getOwner: () => owner.value(),
  getKey: () => apiKey.value(),
  getDb: () => getFirestore(backend()),
}))
