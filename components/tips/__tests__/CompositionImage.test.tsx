import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { CompositionImage, guideLines } from '../CompositionImage'

describe('guideLines', () => {
  it('thirds sit at 1/3 and 2/3', () => {
    expect(guideLines('thirds')).toEqual([[33.33, 0, 33.33, 100], [66.67, 0, 66.67, 100], [0, 33.33, 100, 33.33], [0, 66.67, 100, 66.67]])
  })
  it('golden ratio sits at 38.2% and 61.8%', () => {
    expect(guideLines('golden')[0]).toEqual([38.2, 0, 38.2, 100])
    expect(guideLines('golden')[1]).toEqual([61.8, 0, 61.8, 100])
  })
})

describe('CompositionImage', () => {
  it('shows the overlay only when a guide is chosen', async () => {
    const { container } = render(<CompositionImage src="/a.jpg" alt="x" />)
    expect(container.querySelectorAll('line')).toHaveLength(0)
    await userEvent.selectOptions(screen.getByLabelText('Composition guide'), 'thirds')
    expect(container.querySelectorAll('line')).toHaveLength(4)
    await userEvent.selectOptions(screen.getByLabelText('Composition guide'), '')
    expect(container.querySelectorAll('line')).toHaveLength(0)
  })
})
