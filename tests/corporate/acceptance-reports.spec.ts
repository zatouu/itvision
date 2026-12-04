import { test, expect, APIRequestContext, request as pwRequest } from '@playwright/test'
import {
  ensureTestUsers,
  ensureCompanyMember,
  setCompanyPermissions,
  getTestCompanyId,
  cleanupTestData,
  createAcceptanceFixtures,
  cleanupAcceptanceFixtures,
} from '../helpers/db'

/**
 * PV de réception au portail entreprise — filet de sécurité :
 * - un PV non publié n'est JAMAIS visible côté client ;
 * - le scoping société est étanche (pas de PV d'une autre société) ;
 * - les champs internes (notes) ne fuient pas ;
 * - l'accusé de réception exige la capacité interventions:ack (viewer ≠ owner).
 */

const baseURL = process.env.PLAYWRIGHT_BASE_URL || 'http://localhost:3000'

test.describe.configure({ mode: 'serial' })

let ownerCtx: APIRequestContext
let viewerCtx: APIRequestContext
let technicalCtx: APIRequestContext
let companyId: string
let publishedId: string
let published2Id: string
let draftId: string
let otherId: string

async function loginCtx(email: string, password: string): Promise<APIRequestContext> {
  const ctx = await pwRequest.newContext({ baseURL })
  const res = await ctx.post('/api/auth/login', { data: { email, password } })
  expect(res.ok(), `login ${email}: ${res.status()}`).toBeTruthy()
  return ctx
}

test.beforeAll(async () => {
  await ensureTestUsers()
  companyId = await getTestCompanyId()
  const owner = await ensureCompanyMember({ email: 'e2e-member-owner@itvision.sn', name: 'E2E Owner', companyRole: 'owner' })
  const viewer = await ensureCompanyMember({ email: 'e2e-member-viewer@itvision.sn', name: 'E2E Viewer', companyRole: 'viewer' })
  const technical = await ensureCompanyMember({ email: 'e2e-member-technical@itvision.sn', name: 'E2E Technique', companyRole: 'technical' })
  ownerCtx = await loginCtx(owner.email, owner.password)
  viewerCtx = await loginCtx(viewer.email, viewer.password)
  technicalCtx = await loginCtx(technical.email, technical.password)
  const ids = await createAcceptanceFixtures(companyId)
  publishedId = ids.publishedId
  published2Id = ids.published2Id
  draftId = ids.draftId
  otherId = ids.otherId
})

test.afterAll(async () => {
  await setCompanyPermissions({ canAccessPortal: true, canViewReports: true, canRequestMaintenance: true })
  await cleanupAcceptanceFixtures()
  await cleanupTestData()
  await ownerCtx?.dispose()
  await viewerCtx?.dispose()
  await technicalCtx?.dispose()
})

test.describe('PV de réception — visibilité portail', () => {
  test('un anonyme est refusé', async () => {
    const ctx = await pwRequest.newContext({ baseURL })
    const res = await ctx.get('/api/client-enterprise/acceptance-reports')
    expect([401, 403]).toContain(res.status())
    await ctx.dispose()
  })

  test('la liste ne contient que les PV publiés de la société', async () => {
    const res = await ownerCtx.get('/api/client-enterprise/acceptance-reports')
    expect(res.status()).toBe(200)
    const body = await res.json()
    const reports = body.reports || body.acceptanceReports || []
    const numeros = reports.map((r: any) => r.numero)
    expect(numeros).toContain('PVR-E2E-PUB')
    expect(numeros).not.toContain('PVR-E2E-DRAFT')
    expect(numeros).not.toContain('PVR-E2E-OTHER')
  })

  test('le détail d\u2019un PV non publié est introuvable (404)', async () => {
    const res = await ownerCtx.get(`/api/client-enterprise/acceptance-reports/${draftId}`)
    expect(res.status()).toBe(404)
  })

  test('le détail publié d’une autre société est introuvable (404)', async () => {
    const res = await ownerCtx.get(`/api/client-enterprise/acceptance-reports/${otherId}`)
    expect(res.status()).toBe(404)
  })

  test('le détail publié expose les réserves mais pas les notes internes', async () => {
    const res = await ownerCtx.get(`/api/client-enterprise/acceptance-reports/${publishedId}`)
    expect(res.status()).toBe(200)
    const body = await res.json()
    const report = body.report || body
    expect(report.numero).toBe('PVR-E2E-PUB')
    expect(Array.isArray(report.reserves)).toBeTruthy()
    expect(report.reserves.length).toBe(2)
    expect(report.reserves[0].position).toBeDefined()
    expect(report.notes).toBeUndefined()
    expect(report.createdBy).toBeUndefined()
    expect(JSON.stringify(report)).not.toContain('NOTE INTERNE E2E')
  })
})

test.describe('PV de réception — accusé de réception', () => {
  test('le viewer ne peut pas accuser réception (403)', async () => {
    const res = await viewerCtx.post(`/api/client-enterprise/acceptance-reports/${publishedId}/ack`, {
      data: { action: 'acknowledge' },
    })
    expect(res.status()).toBe(403)
  })

  test('le owner accuse réception', async () => {
    const res = await ownerCtx.post(`/api/client-enterprise/acceptance-reports/${publishedId}/ack`, {
      data: { action: 'acknowledge' },
    })
    expect(res.status()).toBe(200)
    const check = await ownerCtx.get(`/api/client-enterprise/acceptance-reports/${publishedId}`)
    const body = await check.json()
    const report = body.report || body
    expect(report.clientAcknowledgement?.status).toBe('acknowledged')
  })

  test('une seconde accusation identique est idempotente (200)', async () => {
    const res = await ownerCtx.post(`/api/client-enterprise/acceptance-reports/${publishedId}/ack`, {
      data: { action: 'acknowledge' },
    })
    expect(res.status()).toBe(200)
    const body = await res.json()
    expect(body.acknowledgement?.status).toBe('acknowledged')
  })

  test('une contestation différente après la première réponse est refusée (409)', async () => {
    const res = await technicalCtx.post(`/api/client-enterprise/acceptance-reports/${publishedId}/ack`, {
      data: { action: 'contest', comment: 'Réserve caméra sous-sol non levée malgré l’engagement' },
    })
    expect(res.status()).toBe(409)
  })

  test('le rôle technique peut contester un PV sans première réponse', async () => {
    const res = await technicalCtx.post(`/api/client-enterprise/acceptance-reports/${published2Id}/ack`, {
      data: { action: 'contest', comment: 'Réserve caméra sous-sol non levée malgré l’engagement' },
    })
    expect(res.status()).toBe(200)
    const check = await technicalCtx.get(`/api/client-enterprise/acceptance-reports/${published2Id}`)
    const body = await check.json()
    const report = body.report || body
    expect(report.clientAcknowledgement?.status).toBe('contested')
  })

  test('une action inconnue est refusée (400)', async () => {
    const res = await ownerCtx.post(`/api/client-enterprise/acceptance-reports/${publishedId}/ack`, {
      data: { action: 'signe-papier' },
    })
    expect(res.status()).toBe(400)
  })
})

test.describe('PV de réception — interrupteurs admin', () => {
  test('canViewReports=false coupe la lecture pour un viewer', async () => {
    await setCompanyPermissions({ canAccessPortal: true, canViewReports: false, canRequestMaintenance: true })
    const res = await viewerCtx.get('/api/client-enterprise/acceptance-reports')
    expect(res.status()).toBe(403)
    await setCompanyPermissions({ canAccessPortal: true, canViewReports: true, canRequestMaintenance: true })
  })
})
