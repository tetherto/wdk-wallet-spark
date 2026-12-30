import { afterEach, describe, expect, jest, test } from '@jest/globals'

import { HDKey } from '@scure/bip32'

import Bip44HDKeysGenerator from '../src/bip-44/hd-keys-generator.js'

describe('Bip44HDKeysGenerator', () => {
  afterEach(() => {
    jest.restoreAllMocks()
  })

  test('should not expose the seed in derivation errors', async () => {
    const seed = Uint8Array.from({ length: 32 }, (_, index) => index + 1)
    const seedHex = Buffer.from(seed).toString('hex')

    jest.spyOn(HDKey, 'fromMasterSeed').mockReturnValue({
      privateKey: null,
      publicKey: null
    })

    const error = await new Bip44HDKeysGenerator().deriveKeysFromSeed(seed, 0)
      .catch(error => error)

    expect(error.getContext()).not.toHaveProperty('value')
    expect(error.message).not.toContain(seedHex)
    expect(JSON.stringify(error.toJSON())).not.toContain(seedHex)
  })

  describe('key material', () => {
    const SEED = Uint8Array.from({ length: 32 }, (_, index) => index + 1)
    const ZERO = new Uint8Array(32)

    // The buffers are captured at creation, because wiping a node drops its reference to the key.
    function recordNodes () {
      const nodes = []

      const record = (target, method) => {
        const original = target[method]

        jest.spyOn(target, method).mockImplementation(function (...args) {
          const node = original.apply(this, args)
          nodes.push({ privateKey: node.privateKey, chainCode: node.chainCode })
          return node
        })
      }

      record(HDKey, 'fromMasterSeed')
      record(HDKey.prototype, 'deriveChild')

      return nodes
    }

    test('should derive the same keys as a plain derivation from the master node', async () => {
      const master = HDKey.fromMasterSeed(SEED)
      const root = "m/44'/998'/1'/0/2"

      const keys = await new Bip44HDKeysGenerator(2).deriveKeysFromSeed(SEED, 1)

      const expected = {
        identityKey: root,
        signingHDKey: `${root}/0'`,
        depositKey: `${root}/1'`,
        staticDepositHDKey: `${root}/2'`,
        HTLCPreimageHDKey: `${root}/3'`
      }

      for (const [name, path] of Object.entries(expected)) {
        const { privateKey, publicKey, chainCode } = master.derive(path)

        expect(keys[name].privateKey).toEqual(privateKey)
        expect(keys[name].publicKey).toEqual(publicKey)
        if (keys[name].hdKey) {
          expect(keys[name].hdKey.privateKey).toEqual(privateKey)
          expect(keys[name].hdKey.chainCode).toEqual(chainCode)
        }
      }
    })

    test('should wipe the master and intermediate nodes', async () => {
      const nodes = recordNodes()

      const keys = await new Bip44HDKeysGenerator().deriveKeysFromSeed(SEED, 0)

      expect(nodes).toHaveLength(10)

      const [identity, signing, deposit, staticDeposit, htlcPreimage] = nodes.slice(5)

      for (const { privateKey, chainCode } of nodes.slice(0, 5)) {
        expect(privateKey).toEqual(ZERO)
        expect(chainCode).toEqual(ZERO)
      }

      expect(keys.identityKey.privateKey).toBe(identity.privateKey)
      expect(keys.signingHDKey.privateKey).toBe(signing.privateKey)
      expect(keys.depositKey.privateKey).toBe(deposit.privateKey)
      expect(keys.staticDepositHDKey.privateKey).toBe(staticDeposit.privateKey)
      expect(keys.HTLCPreimageHDKey.privateKey).toBe(htlcPreimage.privateKey)

      expect(identity.chainCode).toEqual(ZERO)
      expect(deposit.chainCode).toEqual(ZERO)
    })

    test('should wipe every node when a derivation step throws', async () => {
      const nodes = recordNodes()

      await expect(new Bip44HDKeysGenerator('x').deriveKeysFromSeed(SEED, 0))
        .rejects.toThrow('invalid child index: x')

      expect(nodes).toHaveLength(5)
      for (const { privateKey, chainCode } of nodes) {
        expect(privateKey).toEqual(ZERO)
        expect(chainCode).toEqual(ZERO)
      }
    })

    test('should not touch the given seed', async () => {
      const seed = Uint8Array.from(SEED)

      await new Bip44HDKeysGenerator().deriveKeysFromSeed(seed, 0)

      expect(seed).toEqual(SEED)
    })
  })
})
