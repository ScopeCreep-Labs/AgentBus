import test from 'node:test'
import assert from 'node:assert/strict'
import { compareMessages } from './communication.mjs'

const req = { kind: 'request', sender: 'a', recipient: 'b', id: 'one', retry_key: 'leg:0', body: 'sample-value' }
function score(body, retry_key = 'one', planned = req.body) {
  const reply = { kind: 'info', sender: 'b', recipient: 'a', body, retry_key }
  const [result] = compareMessages([req, reply], [planned])
  assert.ok(!JSON.stringify(result).includes('sample-value'))
  return result
}

test('an exact echo of a changed request fails the planned nonce comparison', () => {
  const result = score('received sample-value', 'one', 'different')
  assert.ok(result.exact && !result.requestKey && result.nonceIndex === -1)
})

test('format diagnostics never relax exact matching', () => {
  const format = score('Received  sample-value\n')
  assert.ok(format.normalizedEcho && format.containsBody && !format.exact)
  const changed = score('received different')
  assert.ok(changed.keyed && !changed.normalizedEcho && !changed.containsBody && !changed.exact)
  const wrong = score('received sample-value', 'two')
  assert.ok(wrong.echo && !wrong.keyed && !wrong.exact)
  assert.equal(compareMessages([req], [req.body])[0].exact, false)
})
