import { collection, deleteDoc, doc, onSnapshot, setDoc } from 'firebase/firestore'
import type { RecruitmentDetails, RecruitmentPost, UserProfile } from '../types'
import { auth, db } from './firebase'

export const subscribeRecruitmentPosts = (
  onPosts: (posts: RecruitmentPost[]) => void,
  onError: (error: Error) => void,
) =>
  onSnapshot(
    collection(db, 'recruitmentPosts'),
    (snapshot) => {
      onPosts(snapshot.docs.map((entry) => ({
        ...(entry.data() as Omit<RecruitmentPost, 'profileId'>),
        profileId: entry.id,
      })))
    },
    onError,
  )

const ownedRecruitmentRef = (profile: UserProfile) => {
  if (profile.profileType !== 'organization' || profile.ownerId !== auth.currentUser?.uid) {
    throw new Error('Sign in as the club owner to manage recruitment.')
  }
  return doc(db, 'recruitmentPosts', profile.id)
}

export const publishRecruitmentPost = (profile: UserProfile, details: RecruitmentDetails) =>
  setDoc(ownedRecruitmentRef(profile), {
    description: details.description,
    joinUrl: details.joinUrl,
    deadline: details.deadline,
    clubName: profile.name,
  } satisfies Omit<RecruitmentPost, 'profileId'>)

export const closeRecruitmentPost = (profile: UserProfile) =>
  deleteDoc(ownedRecruitmentRef(profile))
