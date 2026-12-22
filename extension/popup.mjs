/* global chrome */
import { clipTarget } from './clip.mjs'

const form = document.querySelector('form')
const origin = document.querySelector('#origin')
const button = document.querySelector('button')
const status = document.querySelector('[role="status"]')

button.disabled = true
try {
  const saved = await chrome.storage.local.get('origin')
  if (saved.origin) origin.value = saved.origin
} catch {
  status.textContent = 'Could not load saved address.'
} finally {
  button.disabled = false
}

form.addEventListener('submit', async (event) => {
  event.preventDefault()
  button.disabled = true
  status.textContent = ''
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
    const target = clipTarget(origin.value, tab?.url ?? '', 0)
    const [{ result }] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: () => ({ url: location.href, seconds: document.querySelector('video')?.currentTime }),
    })
    if (result.url !== tab.url) throw new Error('The video page changed. Open the clipper again.')
    await chrome.storage.local.set({ origin: target.origin })
    await chrome.tabs.create({ url: clipTarget(target.origin, result.url, result.seconds).href })
    window.close()
  } catch (error) {
    status.textContent = error.message
  } finally {
    button.disabled = false
  }
})
