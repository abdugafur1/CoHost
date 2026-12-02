import { type FormEvent, useEffect, useState } from 'react'
import { closeRecruitmentPost, publishRecruitmentPost, subscribeRecruitmentPosts } from '../services/recruitment'
import type { RecruitmentPost, UserProfile } from '../types'
import { formatDateLabel } from './eventManagement'

const descriptionLimit = 1000

const localDateKey = (date = new Date()) =>
  [date.getFullYear(), date.getMonth() + 1, date.getDate()]
    .map((part, index) => String(part).padStart(index === 0 ? 4 : 2, '0'))
    .join('-')

const isOpen = (post: RecruitmentPost, date: string) => !post.deadline || post.deadline >= date

const httpsJoinUrl = (value: string) => {
  try {
    const url = new URL(value)
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : null
  } catch {
    return null
  }
}

const RecruitmentEditor = ({ profile, post, today }: {
  profile: UserProfile
  post: RecruitmentPost | undefined
  today: string
}) => {
  const [editing, setEditing] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (busy) return
    const fields = new FormData(event.currentTarget)
    const description = String(fields.get('description')).trim()
    const joinUrl = httpsJoinUrl(String(fields.get('joinUrl')).trim())
    const deadline = String(fields.get('deadline'))
    if (!description || description.length > descriptionLimit) {
      setError('Describe who your club is looking for in 1 to 1,000 characters.')
      return
    }
    if (!joinUrl || joinUrl.length > 2048) {
      setError('Enter a valid HTTPS link students can use to join, apply, or contact your club.')
      return
    }
    if (deadline && (!/^\d{4}-\d{2}-\d{2}$/.test(deadline) || deadline < localDateKey())) {
      setError('Choose a deadline of today or later.')
      return
    }
    setBusy(true)
    setError('')
    setMessage('')
    try {
      await publishRecruitmentPost(profile, { description, joinUrl, deadline })
      setMessage('Your recruiting post is live.')
      setEditing(false)
    } catch {
      setError('Could not publish your recruiting post. Try again.')
    } finally {
      setBusy(false)
    }
  }

  const close = async () => {
    if (busy) return
    setBusy(true)
    setError('')
    setMessage('')
    try {
      await closeRecruitmentPost(profile)
      setEditing(false)
      setMessage('Your recruiting post has been closed.')
    } catch {
      setError('Could not close your recruiting post. Try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="panel grid gap-4" aria-labelledby="manage-recruiting-heading">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h3 id="manage-recruiting-heading" className="text-xl">Recruit for {profile.name}</h3>
          <p className="text-sm text-slate-600">
            {post
              ? isOpen(post, today) ? 'Your post is visible to students.' : 'Your recruiting deadline has passed.'
              : 'Publish a public post so students know how to join your club.'}
          </p>
        </div>
        {!editing ? (
          <div className="flex flex-wrap gap-2">
            <button type="button" className="button-primary" disabled={busy} onClick={() => {
              setEditing(true)
              setError('')
              setMessage('')
            }}>
              {post ? 'Edit recruiting post' : 'Create recruiting post'}
            </button>
            {post ? (
              <button type="button" className="button-secondary" disabled={busy} onClick={() => void close()}>
                Close post
              </button>
            ) : null}
          </div>
        ) : null}
      </div>
      {editing ? (
        <form onSubmit={(event) => void submit(event)} className="grid max-w-2xl gap-4">
          <label className="grid gap-2 text-sm font-medium">
            Who are you looking for?
            <textarea
              name="description"
              className="input"
              placeholder="Describe the roles or opportunities and what students can expect."
              defaultValue={post?.description}
              maxLength={descriptionLimit}
              required
              disabled={busy}
            />
          </label>
          <label className="grid gap-2 text-sm font-medium">
            Join, application, or contact link
            <input
              type="url"
              name="joinUrl"
              className="input"
              placeholder="https://"
              defaultValue={post?.joinUrl}
              maxLength={2048}
              required
              disabled={busy}
            />
          </label>
          <label className="grid max-w-xs gap-2 text-sm font-medium">
            Application deadline (optional)
            <input type="date" name="deadline" className="input" min={today} max="9999-12-31"
              defaultValue={post?.deadline} disabled={busy} />
          </label>
          <div className="flex flex-wrap gap-2">
            <button type="submit" className="button-primary" disabled={busy}>
              {busy ? 'Saving…' : post ? 'Save changes' : 'Publish recruiting post'}
            </button>
            <button type="button" className="button-secondary" disabled={busy} onClick={() => {
              setEditing(false)
              setError('')
            }}>Cancel</button>
          </div>
        </form>
      ) : null}
      {error ? <p role="alert" className="error-note">{error}</p> : null}
      {message ? <p role="status" className="text-sm font-medium text-emerald-800">{message}</p> : null}
    </section>
  )
}

export const RecruitingPage = ({ organizer }: { organizer: UserProfile | null }) => {
  const [posts, setPosts] = useState<RecruitmentPost[] | null>(null)
  const [error, setError] = useState(false)
  const [search, setSearch] = useState('')
  const [today, setToday] = useState(localDateKey)

  useEffect(() => subscribeRecruitmentPosts(setPosts, () => setError(true)), [])

  useEffect(() => {
    const now = new Date()
    const nextMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)
    const timer = window.setTimeout(() => setToday(localDateKey()), nextMidnight.getTime() - now.getTime())
    return () => window.clearTimeout(timer)
  }, [today])

  const searchTerm = search.trim().toLowerCase()
  const openPosts = (posts ?? [])
    .filter((post) => isOpen(post, today) && httpsJoinUrl(post.joinUrl))
    .sort((first, second) => first.clubName.localeCompare(second.clubName))
  const matchingPosts = openPosts.filter((post) =>
    [post.clubName, post.description].some((value) => value.toLowerCase().includes(searchTerm)),
  )

  return (
    <section className="club-discovery-page space-y-6" aria-labelledby="recruiting-heading">
      <header>
        <h2 id="recruiting-heading" className="text-3xl font-bold text-slate-900">Clubs Recruiting Now</h2>
        <p className="mt-2 text-slate-600">Find campus clubs looking for new members and see how to join.</p>
      </header>
      {organizer && posts && !error ? (
        <RecruitmentEditor key={organizer.id} profile={organizer}
          post={posts.find((post) => post.profileId === organizer.id)} today={today} />
      ) : null}
      {openPosts.length > 0 && !error ? (
        <label className="grid max-w-md gap-2 text-sm font-medium text-slate-700">
          Search recruiting clubs
          <input type="search" className="input" value={search} placeholder="Search clubs or opportunities"
            onChange={(event) => setSearch(event.target.value)} />
        </label>
      ) : null}
      {error ? (
        <p role="alert" className="panel text-rose-700">Could not load recruiting posts. Try reopening this page.</p>
      ) : !posts ? (
        <p role="status" className="panel text-slate-600">Loading recruiting posts…</p>
      ) : matchingPosts.length === 0 ? (
        <p className="panel text-slate-600">
          {openPosts.length === 0 ? 'No clubs are recruiting right now. Check back soon.' : 'No recruiting clubs match your search.'}
        </p>
      ) : (
        <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
          {matchingPosts.map((post) => (
            <article key={post.profileId} className="panel club-card flex min-w-0 flex-col items-start gap-4">
              <div className="flex items-center gap-3">
                <div className="club-avatar club-avatar-small" aria-hidden="true">
                  {post.clubName.trim().charAt(0).toUpperCase()}
                </div>
                <h3 className="text-xl text-slate-900 [overflow-wrap:anywhere]">{post.clubName}</h3>
              </div>
              <p className="whitespace-pre-wrap text-sm text-slate-700 [overflow-wrap:anywhere]">{post.description}</p>
              {post.deadline ? (
                <p className="text-sm font-medium text-slate-600">
                  Apply by <time dateTime={post.deadline}>{formatDateLabel(post.deadline)}</time>
                </p>
              ) : null}
              <a className="button-primary mt-auto" href={httpsJoinUrl(post.joinUrl) ?? undefined}
                target="_blank" rel="noopener noreferrer" aria-label={`How to join ${post.clubName} (opens in a new tab)`}>
                How to join
              </a>
            </article>
          ))}
        </div>
      )}
    </section>
  )
}
