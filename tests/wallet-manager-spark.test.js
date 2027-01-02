import { afterEach, beforeEach, describe, expect, jest, test } from '@jest/globals'

import { SparkReadonlyClient, SparkWallet } from '@buildonspark/spark-sdk'

import { UnsupportedOperationError, ValueError } from '@tetherto/wdk-wallet'

import WalletManagerSpark, { WalletAccountSpark } from '../index.js'

const SEED_PHRASE = 'cook voyage document eight skate token alien guide drink uncle term abuse'

describe('WalletManagerSpark', () => {
  let wallet

  beforeEach(async () => {
    wallet = new WalletManagerSpark(SEED_PHRASE, {
      network: 'MAINNET'
    })
  })

  afterEach(() => {
    jest.restoreAllMocks()

    wallet.dispose()
  })

  describe('constructor', () => {
    test('should read from mainnet when the network is omitted', () => {
      const createPublic = jest.spyOn(SparkReadonlyClient, 'createPublic')

      new WalletManagerSpark(SEED_PHRASE) // eslint-disable-line no-new

      expect(createPublic).toHaveBeenCalledWith({ network: 'MAINNET', log: false })
    })

    test.each(['', null, 'regtest', 'testnett'])('should throw if the network is %p', (network) => {
      expect(() => new WalletManagerSpark(SEED_PHRASE, { network })) // eslint-disable-line no-new
        .toThrow(ValueError)
    })

    test('should throw if the network is unknown even when a client is given', () => {
      expect(() => new WalletManagerSpark(SEED_PHRASE, { network: 'regtest', client: {} })) // eslint-disable-line no-new
        .toThrow(ValueError)
    })
  })

  describe('getAccount', () => {
    test('should throw if the account is already open on another network', async () => {
      jest.spyOn(SparkWallet, 'getOrCreateWallet').mockResolvedValue({
        wallet: { config: { signer: {}, getNetworkType: () => 'MAINNET' } }
      })

      const testnetWallet = new WalletManagerSpark(SEED_PHRASE, { network: 'TESTNET' })

      await expect(testnetWallet.getAccount(0)).rejects.toThrow(ValueError)
    })

    test('should return the account at index 0 by default', async () => {
      const account = await wallet.getAccount()

      expect(account).toBeInstanceOf(WalletAccountSpark)

      expect(account.path).toBe("m/44'/998'/0'/0/0")
    })

    test('should return the account at the given index', async () => {
      const account = await wallet.getAccount(3)

      expect(account).toBeInstanceOf(WalletAccountSpark)

      expect(account.path).toBe("m/44'/998'/0'/0/3")
    })

    test('should throw if the index is a negative number', async () => {
      await expect(wallet.getAccount(-1))
        .rejects.toThrow('invalid child index: -1')
    })
  })

  describe('getAccountByPath', () => {
    test('should throw an unsupported operation error', async () => {
      const promise = wallet.getAccountByPath("0'/0/0")

      await expect(promise).rejects.toThrow(UnsupportedOperationError)
      await expect(promise).rejects.toThrow("Method 'getAccountByPath(path)' is not supported.")
    })
  })

  describe('getFeeRates', () => {
    test('should return the correct fee rates', async () => {
      const feeRates = await wallet.getFeeRates()

      expect(feeRates.normal).toBe(0n)

      expect(feeRates.fast).toBe(0n)
    })
  })

  describe('shared client', () => {
    test('should share a single read-only client across all the accounts it creates', async () => {
      const first = await wallet.getAccount(0)
      const second = await wallet.getAccount(1)

      expect(first._client).toBe(wallet._client)
      expect(second._client).toBe(wallet._client)
    })
  })
})
