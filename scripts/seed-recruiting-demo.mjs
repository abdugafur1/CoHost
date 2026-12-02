import { initializeTestEnvironment } from '@firebase/rules-unit-testing'
import { doc, setDoc, writeBatch } from 'firebase/firestore'

const emulatorHost = process.env.FIRESTORE_EMULATOR_HOST ?? ''
if (!/^(127\.0\.0\.1|localhost):\d+$/.test(emulatorHost)) {
  throw new Error('Start the local recruiting demo with npm run demo:recruiting.')
}

const clubs = [
  {
    id: 'demo-nu-club-tennis',
    name: 'NU Club Tennis',
    focus: 'Sports',
    description: 'A Northwestern club for students who want to keep playing tennis and enjoy friendly competition.',
    eventTypes: ['Sports Events'],
    recruitingBlurb: 'Interested in playing tennis with other Northwestern students? Visit the club’s Cats on Campus page to reach its officers and ask about joining.',
    joinUrl: 'https://catsoncampus.northwestern.edu/feeds?tab=about&type=club&type_id=35559',
  },
  {
    id: 'demo-kappa-theta-pi',
    name: 'Kappa Theta Pi',
    focus: 'Technology',
    description: 'Northwestern’s co-ed professional technology fraternity brings students together for workshops, professional development, and social events.',
    eventTypes: ['Workshops', 'Social Events', 'Networking Events'],
    recruitingBlurb: 'Interested in technology, mentorship, and hands-on learning? Visit the Northwestern chapter’s site for rush and application information.',
    joinUrl: 'https://www.ktpnu.com/',
  },
]

const environment = await initializeTestEnvironment({ projectId: 'demo-cohost' })

try {
  for (const club of clubs) {
    const ownerId = `${club.id}-owner`
    const db = environment.authenticatedContext(ownerId).firestore()
    const listing = {
      profileId: club.id,
      name: club.name,
      description: club.description,
      focus: club.focus,
      location: 'Evanston, IL',
      interests: [club.focus],
      eventTypes: club.eventTypes,
      availableResources: [],
      collaborationPreferences: [],
    }
    const { profileId, ...publicFields } = listing
    const batch = writeBatch(db)
    batch.set(doc(db, 'userProfiles', profileId), {
      ...publicFields,
      id: profileId,
      ownerId,
      profileType: 'organization',
      createdAt: new Date().toISOString(),
      directoryVisible: true,
    })
    batch.set(doc(db, 'organizationAccounts', ownerId), { profileId })
    batch.set(doc(db, 'publicOrganizations', profileId), listing)
    await batch.commit()

    await setDoc(doc(db, 'recruitmentPosts', profileId), {
      clubName: club.name,
      description: club.recruitingBlurb,
      joinUrl: club.joinUrl,
      deadline: '',
    })
    console.log(`Created recruiting demo club: ${club.name}`)
  }
} finally {
  await environment.cleanup()
}
