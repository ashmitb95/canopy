import { describe, expect, it } from 'vitest'
import type { TimelineItem } from '../../src/group/chat'
import { phaseTitle, placeCards } from '../../webview/app/group/cards'

let next = 0
const user = (agent: string, text: string, delegation?: string): TimelineItem => ({ agent, item: { kind: 'message', id: `u${next++}`, role: 'user', parts: [{ type: 'text', text }] }, ...(delegation ? { delegation } : {}) }) as TimelineItem
const said = (agent: string, text: string, delegation?: string): TimelineItem => ({ agent, item: { kind: 'message', id: `a${next++}`, role: 'assistant', text, streaming: false }, ...(delegation ? { delegation } : {}) })
const handoff = (agent: string, delegation: string) => user(agent, `You are ${agent}, delegated this by claude in a group chat run by Canopy.`, delegation)
const ids = (entries: TimelineItem[] | undefined) => entries?.map((entry) => (entry.item.kind === 'message' && entry.item.role === 'assistant' ? entry.item.text : entry.item.id))

describe('placeCards', () => {
  it('gives each phase only its own items, and puts each card after the message that started it', () => {
    const items = [user('claude', 'ask'), said('claude', 'plan'), handoff('grok', 'p1'), said('grok', 'work-1', 'p1'), handoff('grok', 'p2'), said('grok', 'work-2', 'p2'), handoff('codex', 'r'), said('codex', 'review', 'r')]
    const { own, anchors } = placeCards(items)
    expect(ids(own.get('p1'))).toEqual(['work-1'])
    expect(ids(own.get('p2'))).toEqual(['work-2'])
    expect([...anchors]).toEqual([[2, ['p1']], [4, ['p2']], [6, ['r']]])
  })

  it('moves a card down when Canopy resumes it, and leaves direct chat with the agent in the conversation', () => {
    const items = [handoff('grok', 'd'), said('grok', 'asks', 'd'), said('claude', 'answers'), user('grok', 'The lead answered your question: yes', 'd'), said('grok', 'finishes', 'd'), user('grok', 'thanks'), said('grok', 'welcome')]
    const { own, anchors } = placeCards(items)
    expect(ids(own.get('d'))).toEqual(['asks', 'finishes'])
    expect([...anchors]).toEqual([[3, ['d']]])
  })

  it('threads messages to a working delegate on its card without moving it, with who sent them, its reply, and whether it saw them', () => {
    const items = [handoff('grok', 'd'), said('grok', 'Reading the helper.', 'd'), user('grok', '@grok read the ps1 files too', 'd'), said('grok', 'On it: adding the .ps1 hooks.\nmore', 'd'), user('grok', 'Message from claude (the lead): skip the tests', 'd')]
    const { threads, anchors } = placeCards(items)
    expect([...anchors]).toEqual([[0, ['d']]])
    expect(threads.get('d')?.map(({ from, text, reply, seen }) => ({ from, text, reply, seen }))).toEqual([
      { from: 'user', text: 'read the ps1 files too', reply: 'On it: adding the .ps1 hooks.', seen: true },
      { from: 'claude', text: 'skip the tests', reply: undefined, seen: false }
    ])
  })
})

describe('phaseTitle', () => {
  it('drops a phase number the lead wrote into the task', () => {
    expect(phaseTitle('Phase 1: Read the helper')).toBe('Read the helper')
    expect(phaseTitle('phase 2 of 3 - Check tests')).toBe('Check tests')
    expect(phaseTitle('Check tests')).toBe('Check tests')
  })
})
