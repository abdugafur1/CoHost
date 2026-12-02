import { act, fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { closeRecruitmentPost, publishRecruitmentPost, subscribeRecruitmentPosts } from '../services/recruitment'
import type { RecruitmentPost, UserProfile } from '../types'
import { RecruitingPage } from './RecruitingPage'

vi.mock('../services/recruitment', () => ({
  subscribeRecruitmentPosts: vi.fn(),
  publishRecruitmentPost: vi.fn(),
  closeRecruitmentPost: vi.fn(),
}))

const organizer: UserProfile = {
  id: 'robotics',
  ownerId: 'robotics-owner',
  name: 'Robotics Collective',
  profileType: 'organization',
  focus: 'Technology',
  location: 'North campus',
  description: 'Builds robots.',
  createdAt: '2026-01-01T00:00:00Z',
}
const post: RecruitmentPost = {
  profileId: organizer.id,
  clubName: organizer.name,
  description: 'Beginners welcome on our design team.',
  deadline: '',
  joinUrl: 'https://example.com/join',
}

describe('Recruiting page', () => {
  beforeEach(() => vi.resetAllMocks())

  it('lets public visitors search open posts and follow the club’s join link', () => {
    vi.mocked(subscribeRecruitmentPosts).mockImplementation((onPosts) => {
      onPosts([post, { ...post, profileId: 'former', clubName: 'Former Club', deadline: '2000-01-01' }])
      return vi.fn()
    })

    render(<RecruitingPage organizer={null} />)

    expect(screen.getByRole('link', { name: /how to join robotics collective/i })).toHaveAttribute('href', post.joinUrl)
    expect(screen.queryByText('Former Club')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /create recruiting post/i })).not.toBeInTheDocument()
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'design' } })
    expect(screen.getByRole('heading', { name: organizer.name })).toBeVisible()
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'orchestra' } })
    expect(screen.getByText(/no recruiting clubs match/i)).toBeVisible()
  })

  it('lets an organizer publish, edit and close their club’s post', async () => {
    let emitPosts: (posts: RecruitmentPost[]) => void = () => {}
    vi.mocked(subscribeRecruitmentPosts).mockImplementation((onPosts) => {
      emitPosts = onPosts
      onPosts([])
      return vi.fn()
    })
    vi.mocked(publishRecruitmentPost).mockResolvedValue(undefined)
    vi.mocked(closeRecruitmentPost).mockResolvedValue(undefined)

    render(<RecruitingPage organizer={organizer} />)
    fireEvent.click(screen.getByRole('button', { name: /create recruiting post/i }))
    const description = screen.getByRole('textbox', { name: /who are you looking for/i })
    const joinLink = screen.getByRole('textbox', { name: /join, application, or contact link/i })
    fireEvent.change(description, { target: { value: post.description } })
    fireEvent.change(joinLink, { target: { value: 'http://example.com/join' } })
    fireEvent.click(screen.getByRole('button', { name: /publish recruiting post/i }))
    expect(screen.getByRole('alert')).toHaveTextContent(/valid HTTPS link/i)
    expect(publishRecruitmentPost).not.toHaveBeenCalled()
    fireEvent.change(joinLink, { target: { value: post.joinUrl } })
    fireEvent.click(screen.getByRole('button', { name: /publish recruiting post/i }))
    expect(await screen.findByText(/your recruiting post is live/i)).toBeVisible()
    expect(publishRecruitmentPost).toHaveBeenCalledWith(organizer, {
      description: post.description,
      joinUrl: post.joinUrl,
      deadline: '',
    })

    act(() => emitPosts([post]))
    fireEvent.click(screen.getByRole('button', { name: /edit recruiting post/i }))
    expect(screen.getByRole('textbox', { name: /who are you looking for/i })).toHaveValue(post.description)
    fireEvent.click(screen.getByRole('button', { name: /cancel/i }))
    fireEvent.click(screen.getByRole('button', { name: /close post/i }))
    expect(await screen.findByText(/your recruiting post has been closed/i)).toBeVisible()
    expect(closeRecruitmentPost).toHaveBeenCalledWith(organizer)
    act(() => emitPosts([]))
    expect(screen.queryByRole('link', { name: /how to join/i })).not.toBeInTheDocument()
  })
})
