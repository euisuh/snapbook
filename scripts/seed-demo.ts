import { copyFile, mkdir } from 'node:fs/promises'
import path from 'node:path'

async function main() {
  const destination = process.argv[2]
  if (!destination) throw new Error('Usage: npm run demo:seed -- <new-directory>')
  const root = path.resolve(destination)
  // Require a new directory so the seed never updates an existing installation.
  await mkdir(root)
  process.env.DATA_DIR = root
  process.env.DATABASE_URL = path.join(root, 'db.sqlite')
  process.env.MEDIA_DIR = path.join(root, 'media')
  process.env.THUMBS_DIR = path.join(root, 'thumbs')

  const { generateThumbnail } = await import('../lib/media/thumbnail')
  const { db } = await import('../lib/db')
  const { categories, tips, tipCategories } = await import('../lib/db/schema')
  const examples = [
    ['lighthouse', 'Rule of thirds', 'Place the lighthouse off center and leave space for the waves.', 'Composition'],
    ['dunes', 'Side light', 'Low light across the dunes reveals texture through long shadows.', 'Lighting'],
    ['jetty', 'Leading lines', 'Use the parallel edges of the pier to guide the eye into the fog.', 'Composition'],
    ['fern', 'Subject separation', 'Expose for the lit fern and let the forest behind it fall into shadow.', 'Exposure'],
    ['color', 'Complementary color', 'Pair blue with orange to give a small splash of color more impact.', 'Color'],
    ['stairs', 'Symmetry', 'Center the camera on the staircase so both railings converge evenly.', 'Composition'],
    ['mountains', 'Atmospheric perspective', 'Notice how the ridge lines lose contrast as they recede.', 'Color'],
    ['flower', 'Shallow depth of field', 'Focus on the nearest petals and let the background fall out of focus.', 'Focus'],
    ['sailboat', 'Negative space', 'Leave empty water and sky around a small subject to emphasize scale.', 'Composition'],
  ]
  await mkdir(process.env.MEDIA_DIR)
  for (const [id] of examples) {
    const image = path.join(process.env.MEDIA_DIR, `${id}.jpg`)
    await copyFile(path.join('docs/img/demo', `${id}.jpg`), image)
    await generateThumbnail(image, id)
  }

  const categoryIds = new Map(db.select().from(categories).all().map(({ name, id }) => [name, id]))
  db.transaction((tx) => {
    examples.forEach(([id, title, notes, category], index) => {
      tx.insert(tips).values({
        id, title, notes, mediaType: 'screenshot', mediaPath: `/data/media/${id}.jpg`,
        thumbPath: `/data/thumbs/${id}.jpg`, createdAt: Date.UTC(2026, 0, 1) - index * 1000,
      }).run()
      const categoryId = categoryIds.get(category)
      if (!categoryId) throw new Error(`Missing preset category ${category}`)
      tx.insert(tipCategories).values({ tipId: id, categoryId }).run()
    })
  })
  console.log(`Seeded ${examples.length} tips. Run with DATA_DIR=${root}`)
}

main().catch((error: Error) => {
  console.error(error.message)
  process.exitCode = 1
})
