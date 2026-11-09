import type { TimelineItem } from '../../../src/group/chat'

const isUserMessage = (entry: TimelineItem) => entry.item.kind === 'message' && entry.item.role === 'user'

export function userText(entry: TimelineItem): string {
  return entry.item.kind === 'message' && entry.item.role === 'user' ? entry.item.parts.map((part) => ('text' in part ? part.text : '')).join(' ') : ''
}

/** Messages Canopy sent between agents. Handoffs and check-ins show as a band; reports, answers, and phase notes do not show. */
export function marker(entry: TimelineItem): 'handoff' | 'hidden' | 'checkin' | undefined {
  const text = userText(entry)
  if (!text) return undefined
  if (text.startsWith('You are ') && text.includes('delegated this by')) return 'handoff'
  if (text.startsWith('Report from ') || text.startsWith('The lead answered') || text.startsWith('The user answered') || /^Phase \d+ of \d+ passed its checks/.test(text)) return 'hidden'
  if (text.startsWith('The background work you started') || text.startsWith('Canopy restarted') || text.startsWith('You said you would hand this off') || text.startsWith('You were stopped by the user')) return 'checkin'
  return undefined
}

/** A phase task as written before Canopy numbered phases itself, without its own "Phase 2:". */
export const phaseTitle = (task: string) => task.replace(/^\s*phase\s*\d+\s*(of\s*\d+\s*)?[:.)\-–—]\s*/i, '')

const LEAD = /^Message from (\S+) \(the lead\): ([\s\S]*)$/

/** A message to a delegate while it works: who sent it, the delegate's first words after it, and whether it got that far. */
export type ThreadMessage = { key: string; from: string; text: string; reply?: string; seen: boolean }

/** A delegate's own work shows in its card; the conversation keeps the user's messages and questions. */
export function inCard(entry: TimelineItem): boolean {
  return Boolean(entry.delegation) && !isUserMessage(entry) && entry.item.kind !== 'question'
}

/** A message the user or the lead sent to a delegate during its task, which belongs in the card's thread. */
export function threadMessage(entry: TimelineItem): boolean {
  return Boolean(entry.delegation) && isUserMessage(entry) && !marker(entry)
}

/** Who sent a message to an agent, the lead or the user, and its words without the sender's marking. */
export function sender(text: string, agent: string): { from: string; text: string; lead: boolean } {
  const lead = LEAD.exec(text)
  return lead ? { from: lead[1], text: lead[2], lead: true } : { from: 'user', text: text.replace(new RegExp(`^@${agent}\\s+`), ''), lead: false }
}

export function threadParts(entry: TimelineItem): { from: string; text: string } {
  return sender(userText(entry), entry.agent)
}

/**
 * Each delegation's own items, the messages sent to it while it worked, and where its card goes: after the message
 * that started or last resumed it, so the newest work is lowest. Messages in its thread never move it.
 */
export function placeCards(items: TimelineItem[]): { own: Map<string, TimelineItem[]>; threads: Map<string, ThreadMessage[]>; anchors: Map<number, string[]> } {
  const own = new Map<string, TimelineItem[]>()
  const threads = new Map<string, ThreadMessage[]>()
  const at = new Map<string, number>()
  items.forEach((entry, index) => {
    const id = entry.delegation
    if (!id) return
    if (threadMessage(entry)) {
      threads.set(id, [...(threads.get(id) ?? []), { key: `${entry.agent}:${entry.item.id}`, ...threadParts(entry), seen: false }])
      if (!at.has(id)) at.set(id, index)
      return
    }
    if (isUserMessage(entry) || !at.has(id)) at.set(id, index)
    if (!inCard(entry)) return
    own.set(id, [...(own.get(id) ?? []), entry])
    // Anything the delegate does after a message means it has it; its first words after it are the reply.
    for (const message of threads.get(id) ?? []) {
      message.seen = true
      if (!message.reply && entry.item.kind === 'message' && entry.item.role === 'assistant' && entry.item.text.trim()) message.reply = entry.item.text.trim().split('\n')[0]
    }
  })
  const anchors = new Map<number, string[]>()
  for (const [id, index] of at) anchors.set(index, [...(anchors.get(index) ?? []), id])
  return { own, threads, anchors }
}
