import test from 'node:test'
import assert from 'node:assert/strict'

import {
  createId,
  verifyId,
  DEFAULT_ID_LENGTH,
  MAX_ID_LENGTH,
} from './dist/index.js'

const LENGTHS = [3, 4, 5, 6, 10, 16, 20, 32, MAX_ID_LENGTH]

test('default ID length is 16', () => {
  assert.equal(DEFAULT_ID_LENGTH, 16)
})

test('creates and verifies IDs at supported lengths', async () => {
  for (const approximateLength of LENGTHS) {
    for (let i = 0; i < 5; i++) {
      const id = await createId({ approximateLength })
      assert.equal(await verifyId(id, { approximateLength }), true, id)
    }
  }
})

test('creates and verifies IDs across supported steps', async () => {
  for (let step = 2; step <= 10; step++) {
    for (let i = 0; i < 3; i++) {
      const id = await createId({ approximateLength: 32, step })
      assert.equal(
        await verifyId(id, { approximateLength: 32, step }),
        true,
        `${id} (step ${step})`
      )
    }
  }
})

test('default options round-trip', async () => {
  const id = await createId()

  assert.ok([DEFAULT_ID_LENGTH - 1, DEFAULT_ID_LENGTH].includes(id.length))
  assert.equal(await verifyId(id), true)
})

test('custom salt round-trips and is required for verification', async () => {
  const id = await createId({ salt: 'custom:' })

  assert.equal(await verifyId(id, { salt: 'custom:' }), true)
  assert.equal(await verifyId(id), false)
  assert.equal(await verifyId(id, { salt: 'other:' }), false)
})

test('wrong step is rejected', async () => {
  const id = await createId({ approximateLength: 32, step: 3 })

  assert.equal(await verifyId(id, { approximateLength: 32, step: 2 }), false)
})

test('rejects IDs generated with a different length', async () => {
  const shortId = await createId({ approximateLength: 10 })

  assert.equal(await verifyId(shortId), false)
  assert.equal(await verifyId(shortId, { approximateLength: 10 }), true)
})

test('rejects short and padded IDs', async () => {
  const invalidIds = [
    '',
    'a',
    'api',
    'app',
    'aax',
    'oII',
    'aaaaaapi',
    'a'.repeat(51) + 'api',
    'invalid@#$',
    'a'.repeat(MAX_ID_LENGTH + 1),
    null,
    undefined,
    42,
  ]

  for (const id of invalidIds) {
    assert.equal(await verifyId(id), false, String(id))
  }

  const id = await createId()
  assert.equal(await verifyId('a' + id), false)
  assert.equal(await verifyId('a'.repeat(10) + id), false)
})

test('rejects tampered IDs', async () => {
  const alphabet =
    'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'

  for (let i = 0; i < 20; i++) {
    const id = await createId()
    const position = 1 + Math.floor(Math.random() * (id.length - 1))
    const replacement = alphabet.at(
      (alphabet.indexOf(id[position]) + 1 + i) % alphabet.length
    )
    const tampered =
      id.slice(0, position) + replacement + id.slice(position + 1)

    assert.notEqual(tampered, id)
    assert.equal(await verifyId(tampered), false, tampered)
  }
})

test('rejects invalid creation options', async () => {
  const invalidOptions = [
    10,
    null,
    [],
    { approximateLength: NaN },
    { approximateLength: Infinity },
    { approximateLength: 2 },
    { approximateLength: 55 },
    { approximateLength: 2.5 },
    { approximateLength: 10.7 },
    { approximateLength: '10' },
    { step: 1 },
    { step: 2.5 },
    { step: Infinity },
    { step: '2' },
    { step: 4, approximateLength: 3 },
    { salt: 42 },
  ]

  for (const options of invalidOptions) {
    await assert.rejects(
      () => createId(options),
      Error,
      JSON.stringify(options)
    )
  }
})

test('rejects invalid verification options', async () => {
  const invalidOptions = [
    null,
    [],
    { approximateLength: NaN },
    { approximateLength: 2 },
    { step: 1 },
    { step: 2.5 },
    { step: 4, approximateLength: 3 },
    { salt: 42 },
  ]

  for (const options of invalidOptions) {
    await assert.rejects(
      () => verifyId('whatever', options),
      Error,
      JSON.stringify(options)
    )
  }
})

test('verification returns a boolean, never throws, for bad IDs', async () => {
  assert.equal(await verifyId(''), false)
  assert.equal(await verifyId('not a valid id!'), false)
})
