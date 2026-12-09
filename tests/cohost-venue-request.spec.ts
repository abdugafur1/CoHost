import { randomUUID } from 'node:crypto'
import { initializeTestEnvironment } from '@firebase/rules-unit-testing'
import { expect, test, type Page } from '@playwright/test'
import { collection, doc, getDocs, query, where, writeBatch } from 'firebase/firestore'
import type { EventItem } from '../src/types'

type TestAccount = { localId: string; idToken: string; deleteUrl: string }

async function createClub(page: Page, name: string, accounts: TestAccount[]) {
  await page.goto('/')
  const accountButton = page.getByRole('button', { name: 'Account', exact: true })
  await accountButton.click()
  const signup = page.waitForResponse(response => {
    const url = new URL(response.url())
    return url.origin === 'http://127.0.0.1:9099'
      && url.pathname.endsWith('/accounts:signUp') && response.request().method() === 'POST'
  })
  await page.getByRole('button', { name: 'Continue without email' }).click()
  const response = await signup
  expect(response.ok()).toBe(true)
  const account: TestAccount = {
    ...await response.json(),
    deleteUrl: response.url().replace('/accounts:signUp', '/accounts:delete'),
  }
  accounts.push(account)
  await expect(page.getByText('Your device account is ready and profiles are synced.', { exact: true })).toBeVisible()
  await accountButton.click()
  await page.getByRole('button', { name: 'Create New Profile' }).click()
  const form = page.getByRole('dialog', { name: 'Create a Profile' })
  await form.getByLabel('Profile type').selectOption('organization')
  await form.getByLabel('Organization name').fill(name)
  await form.getByLabel('Profile location').fill('North campus')
  await form.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.getByText(`${name}'s organization profile was created.`, { exact: true })).toBeVisible({ timeout: 15_000 })
  return account
}

// Romir Mohan — acceptance scenario 1 from the team's CoHost Acceptance test search document.
test('Taekwondo Club receives Tennis Club’s co-host request offering a venue', async ({ page, browser, baseURL }) => {
  test.setTimeout(60_000)
  const runId = randomUUID()
  const eventId = `taekwondo-workshop-${runId}`
  const eventTitle = `Taekwondo Workshop ${runId}`
  const contribution = 'We can provide our indoor tennis facility for the taekwondo workshop.'
  const message = 'Our club officers can coordinate access and setup.'
  const accounts: TestAccount[] = []
  const environment = await initializeTestEnvironment({
    projectId: 'demo-cohost',
    firestore: { host: '127.0.0.1', port: 8080 },
  })
  const tennisContext = await browser.newContext({ baseURL })

  try {
    // Given Taekwondo Club has a workshop accepting venue contributions.
    const host = await createClub(page, 'Taekwondo Club', accounts)
    const tennisPage = await tennisContext.newPage()
    const tennis = await createClub(tennisPage, 'Tennis Club', accounts)
    let hostProfileId = ''
    let tennisProfileId = ''
    await environment.withSecurityRulesDisabled(async context => {
      const db = context.firestore()
      const hostProfiles = await getDocs(query(collection(db, 'userProfiles'), where('ownerId', '==', host.localId)))
      const tennisProfiles = await getDocs(query(collection(db, 'userProfiles'), where('ownerId', '==', tennis.localId)))
      expect(hostProfiles.size).toBe(1)
      expect(tennisProfiles.size).toBe(1)
      hostProfileId = hostProfiles.docs[0].id
      tennisProfileId = tennisProfiles.docs[0].id
      const event: EventItem = {
        id: eventId, hostId: hostProfileId, hostOwnerId: host.localId,
        hostName: 'Taekwondo Club', hostProfileType: 'organization',
        title: eventTitle, location: 'Venue needed', description: 'A beginner-friendly taekwondo workshop.',
        audience: 'organizations', dateOptions: [new Date(Date.now() + 14 * 86_400_000).toISOString().slice(0, 10)],
        capacity: 30, attendees: 0, createdAt: new Date().toISOString(),
        resourcesNeeded: ['Venue'], needDescription: 'An indoor venue suitable for a taekwondo workshop.',
        publicationStatus: 'pending_collaboration', collaborationRequirementsCompleted: false,
      }
      const batch = writeBatch(db)
      batch.set(doc(db, 'events', eventId), event)
      await batch.commit()
    })

    // When Tennis Club sends a co-hosting request with its venue and a message.
    await tennisPage.getByRole('navigation', { name: 'Main navigation' }).getByRole('button', { name: 'events', exact: true }).click()
    const workshop = tennisPage.getByRole('article').filter({ has: tennisPage.getByRole('heading', { name: eventTitle, exact: true }) })
    await workshop.getByRole('button', { name: /request to co-host/i }).click()
    const requestForm = tennisPage.getByRole('dialog', { name: /request to co-host/i })
    await requestForm.getByRole('checkbox', { name: /provide venue/i }).check()
    await requestForm.getByRole('textbox', { name: /contribution details/i }).fill(contribution)
    await requestForm.getByRole('textbox', { name: /co-hosting message/i }).fill(message)
    await requestForm.getByRole('button', { name: /submit request/i }).click()
    await expect(tennisPage.getByText(`Your co-hosting request for ${eventTitle} has been sent.`, { exact: true })).toBeVisible()

    // Then the host receives the pending request with the correct contributor and venue details.
    await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('button', { name: 'requests', exact: true }).click()
    const incoming = page.getByRole('tabpanel', { name: 'Incoming Requests' }).getByRole('article')
      .filter({ has: page.getByText(eventTitle, { exact: true }) })
    await expect(incoming.getByText('Tennis Club sent a request', { exact: true })).toBeVisible()
    await expect(incoming.getByText('pending', { exact: true })).toBeVisible()
    await incoming.getByRole('button', { name: 'View Details' }).click()
    const details = page.getByRole('dialog', { name: 'Co-Hosting Request', exact: true })
    await expect(details.getByText(eventTitle, { exact: true })).toBeVisible()
    await expect(details.getByText('Tennis Club', { exact: true })).toBeVisible()
    const provided = details.getByRole('region', { name: 'They Provide', exact: true })
    await expect(provided.getByText('Venue', { exact: true })).toBeVisible()
    await expect(provided.getByText(contribution, { exact: true })).toBeVisible()
    await expect(details.getByText(`Co-hosting request: ${message}`, { exact: true })).toBeVisible()

    // The real emulator record links both organizations to this workshop.
    await environment.withSecurityRulesDisabled(async context => {
      const records = await getDocs(query(collection(context.firestore(), 'cohostRequests'), where('eventId', '==', eventId)))
      expect(records.docs.map(entry => entry.data())).toEqual([expect.objectContaining({
        eventId, hostOwnerId: host.localId, hostProfileId,
        requesterOwnerId: tennis.localId, requesterProfileId: tennisProfileId,
        requesterName: 'Tennis Club', resourcesProvided: ['Venue'],
        contributionDescription: contribution, status: 'pending',
        message: `Co-hosting request: ${message}`,
      })])
    })
  } finally {
    await tennisContext.close()
    try {
      await environment.withSecurityRulesDisabled(async context => {
        const db = context.firestore()
        const batch = writeBatch(db)
        batch.delete(doc(db, 'events', eventId))
        const requests = await getDocs(query(collection(db, 'cohostRequests'), where('eventId', '==', eventId)))
        requests.forEach(request => batch.delete(request.ref))
        for (const account of accounts) {
          const profiles = await getDocs(query(collection(db, 'userProfiles'), where('ownerId', '==', account.localId)))
          profiles.forEach(profile => {
            batch.delete(profile.ref)
            batch.delete(doc(db, 'publicOrganizations', profile.id))
          })
          batch.delete(doc(db, 'organizationAccounts', account.localId))
        }
        await batch.commit()
      })
    } finally {
      await environment.cleanup()
      for (const account of accounts) {
        const response = await fetch(account.deleteUrl, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ idToken: account.idToken }), signal: AbortSignal.timeout(5_000),
        })
        expect(response.ok).toBe(true)
      }
    }
  }
})
