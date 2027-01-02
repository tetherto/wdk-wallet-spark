// Copyright 2024 Tether Operations Limited
//
// Licensed under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License.
// You may obtain a copy of the License at
//
//     http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software
// distributed under the License is distributed on an "AS IS" BASIS,
// WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
// See the License for the specific language governing permissions and
// limitations under the License.
'use strict'

import { MaximumFeeExceededError, UnsupportedOperationError, ValueError } from '@tetherto/wdk-wallet'

import WalletAccountReadOnlySpark, { resolveNetwork } from './wallet-account-read-only-spark.js'

import { SparkWallet, Network, SparkError, ValidationError, decodeSparkAddress, generateTransferId } from '#libs/spark-sdk'

import Bip44SparkSigner from './bip-44/spark-signer.js'

import { BIP_44_LBTC_DERIVATION_PATH_PREFIX } from './bip-44/hd-keys-generator.js'

import {
  InstantStaticDepositNotClaimableError,
  LightningPaymentError,
  NoFulfillmentPlanError,
  SspSanityError,
  StaticDepositFeeExceededError
} from './errors.js'

/** @typedef {import('@buildonspark/spark-sdk/types').WalletLeaf} WalletLeaf */
/** @typedef {import('@buildonspark/spark-sdk/types').CoopExitRequest} CoopExitRequest */
/** @typedef {import('@buildonspark/spark-sdk/types').LightningReceiveRequest} LightningReceiveRequest */
/** @typedef {import('@buildonspark/spark-sdk/types').LightningSendRequest} LightningSendRequest */
/** @typedef {import('@buildonspark/spark-sdk/types').CoopExitFeeQuote} CoopExitFeeQuote */
/** @typedef {import('@buildonspark/spark-sdk/types').LightningSendFeeEstimateInput} LightningSendFeeEstimateInput */
/** @typedef {import('@buildonspark/spark-sdk').WithdrawParams} WithdrawParams */
/** @typedef {import('@buildonspark/spark-sdk').CreateLightningInvoiceParams} CreateLightningInvoiceParams */
/** @typedef {import('@buildonspark/spark-sdk').PayLightningInvoiceParams} PayLightningInvoiceParams */
/** @typedef {import('@buildonspark/spark-sdk').SparkAddressFormat} SparkAddressFormat */
/** @typedef {import('@buildonspark/spark-sdk').FulfillSparkInvoiceResponse} FulfillSparkInvoiceResponse */
/** @typedef {import('@buildonspark/spark-sdk').SparkValidationError} SparkValidationError */

/** @typedef {import('@tetherto/wdk-wallet').IWalletAccount} IWalletAccount */

/** @typedef {import('@tetherto/wdk-wallet').KeyPair} KeyPair */
/** @typedef {import('@tetherto/wdk-wallet').TransactionResult} TransactionResult */
/** @typedef {import('@tetherto/wdk-wallet').TransferOptions} TransferOptions */
/** @typedef {import('@tetherto/wdk-wallet').TransferResult} TransferResult */

/** @typedef {import('./wallet-account-read-only-spark.js').SparkTransaction} SparkTransaction */
/** @typedef {import('./wallet-account-read-only-spark.js').SparkWalletConfig} SparkWalletConfig */

/** @typedef {Omit<WithdrawParams, 'feeQuote'>} WithdrawOptions */

/**
 * @typedef {Object} SparkBalanceDetails
 * @property {bigint} available - The balance immediately available to spend.
 * @property {bigint} owned - The total owned balance, including leaves locked or pending in outgoing transfers and in optimization swaps.
 * @property {bigint} incoming - Inbound transfers the SDK hasn't claimed yet, plus single-use deposits still waiting to confirm. Neither is spendable until the SDK picks it up off the event stream.
 * @property {boolean} optimizing - Whether the Spark wallet is currently optimizing its bitcoin leaves.
 */

/** @typedef {import('@buildonspark/spark-sdk/types').ClaimStaticDepositOutput} ClaimStaticDepositResult */
/** @typedef {import('@buildonspark/spark-sdk/types').StaticDepositQuoteOutput} StaticDepositQuoteOutput */
/** @typedef {import('@buildonspark/spark-sdk/types').InstantStaticDepositPlan} InstantStaticDepositPlan */

/**
 * @typedef {Object} ClaimStaticDepositQuoteOptions
 * @property {string} txId - The transaction ID of the deposit.
 * @property {number} depositAmountSats - The caller-provided amount of the Bitcoin deposit output.
 * @property {number} [outputIndex] - The output index of the deposit. The Spark SDK detects it when omitted.
 */

/**
 * @typedef {Pick<StaticDepositQuoteOutput, 'transactionId' | 'outputIndex' | 'creditAmountSats'> & {
 *     depositAmountSats: number,
 *     claimFeeSats: number
 *   }} ClaimStaticDepositQuote
 */

/**
 * @typedef {Object} ClaimStaticDepositOptions
 * @property {number} [maxFeeSats] - The maximum claim fee approved by the caller.
 */

/**
 * @typedef {Object} InstantStaticDepositQuoteOptions
 * @property {string} txId - The transaction ID of the deposit.
 * @property {number} [outputIndex] - The output index of the deposit. The Spark SDK detects it when omitted.
 */

/**
 * @typedef {Object} InstantStaticDepositQuote
 * @property {string} transactionId - The transaction ID of the deposit.
 * @property {number} outputIndex - The output index of the deposit.
 * @property {number} depositAmountSats - The SSP-reported amount of the Bitcoin deposit output, in satoshis.
 * @property {number} creditAmountSats - The SSP-quoted credit amount, in satoshis.
 * @property {number} claimFeeSats - The claim fee (deposit minus credit), in satoshis.
 * @property {InstantStaticDepositPlan[]} fulfillmentPlans - The SSP's fulfillment plans; each one states the confirmations it waits for.
 */

/**
 * @typedef {Object} ClaimInstantStaticDepositOptions
 * @property {number} [outputIndex] - The output index of the deposit. The Spark SDK detects it when omitted.
 * @property {number} [maxFeeSats] - The maximum claim fee approved by the caller.
 */

/**
 * @typedef {Object} ClaimInstantStaticDepositResult
 * @property {string} claimId - The SSP claim ID.
 * @property {string} transactionId - The transaction ID of the deposit.
 * @property {number} outputIndex - The output index of the deposit.
 * @property {number} creditAmountSats - The SSP-quoted credit amount, in satoshis.
 * @property {number} claimFeeSats - The claim fee (deposit minus credit), in satoshis.
 */

/**
 * @typedef {Object} GetStaticDepositStatusOptions
 * @property {string} txId - The transaction ID of the deposit.
 * @property {number} [outputIndex] - The output index of the deposit.
 */

/**
 * @typedef {Object} StaticDepositAwaitingConfirmationsStatus
 * @property {'awaiting-confirmations'} status - The deposit is visible to the coordinator but is not yet confirmed.
 * @property {string} transactionId - The transaction ID of the deposit.
 * @property {number} outputIndex - The output index of the deposit.
 */

/**
 * @typedef {Object} StaticDepositClaimableStatus
 * @property {'claimable'} status - The coordinator reports the confirmed outpoint as unclaimed.
 * @property {string} transactionId - The transaction ID of the deposit.
 * @property {number} outputIndex - The output index of the deposit.
 */

/**
 * @typedef {Object} StaticDepositClaimInProgressStatus
 * @property {'claim-in-progress'} status - The SSP has an active, not-yet-completed claim request for the outpoint.
 * @property {string} transactionId - The transaction ID of the deposit.
 * @property {number} outputIndex - The output index of the deposit.
 * @property {string} requestId - The SSP claim request ID.
 * @property {string} requestStatus - The observed SSP claim request status (e.g. `CREATED`, `TRANSFER_CREATED`, `SPEND_TX_CREATED`, `SPEND_TX_BROADCAST`). Informational only: whether the claim is in progress is decided from its transfer, not this value.
 * @property {number} creditAmountSats - The SSP-quoted credit amount, in satoshis.
 */

/**
 * @typedef {Object} StaticDepositClaimedStatus
 * @property {'claimed'} status - The claim's Spark transfer has completed.
 * @property {string} transactionId - The transaction ID of the deposit.
 * @property {number} outputIndex - The output index of the deposit.
 * @property {string} requestId - The SSP claim request ID.
 * @property {string} transferId - The Spark transfer ID created by the claim.
 * @property {number} creditAmountSats - The SSP-quoted credit amount, in satoshis.
 */

/**
 * @typedef {Object} StaticDepositUnknownStatus
 * @property {'unknown'} status - Available evidence does not prove another state.
 * @property {string} transactionId - The transaction ID of the deposit.
 * @property {number} [outputIndex] - The output index when it can be resolved unambiguously.
 * @property {'NOT_FOUND' | 'AMBIGUOUS_OUTPUT' | 'CONFLICTING_EVIDENCE' | 'INCOMPLETE_EVIDENCE' | 'MALFORMED_CLAIM_RESULT'} reason - Why no authoritative state was returned.
 * @property {string[]} [observedClaimStatuses] - Claim request statuses observed for the outpoint.
 */

/** @typedef {StaticDepositAwaitingConfirmationsStatus | StaticDepositClaimableStatus | StaticDepositClaimInProgressStatus | StaticDepositClaimedStatus | StaticDepositUnknownStatus} StaticDepositStatus */

/**
 * @typedef {Object} QuoteWithdrawOptions
 * @property {string} withdrawalAddress - The Bitcoin address where the funds should be sent.
 * @property {number} amountSats - The amount in satoshis to withdraw.
 */

/**
 * @typedef {Object} RefundStaticDepositOptions
 * @property {string} depositTransactionId - The transaction ID of the original deposit.
 * @property {number} outputIndex - The output index of the deposit.
 * @property {string} destinationAddress - The Bitcoin address to send the refund to.
 * @property {number} satsPerVbyteFee - The fee rate in sats per vbyte for the refund transaction.
 */

/**
 * @typedef {Object} CreateSatsInvoiceOptions
 * @property {number} [amount] - The amount of sats to receive (optional for open invoices).
 * @property {string} [memo] - Optional memo/description for the payment.
 * @property {SparkAddressFormat} [senderSparkAddress] - Optional Spark address of the expected sender.
 * @property {Date} [expiryTime] - Optional expiry time for the invoice.
 */

/**
 * @typedef {Object} CreateTokensInvoiceOptions
 * @property {string} [tokenIdentifier] - The Bech32m token identifier (e.g., `btkn1...`).
 * @property {bigint} [amount] - The amount of tokens to receive.
 * @property {string} [memo] - Optional memo/description for the payment.
 * @property {SparkAddressFormat} [senderSparkAddress] - Optional Spark address of the expected sender.
 * @property {Date} [expiryTime] - Optional expiry time for the invoice.
 */

/**
 * @typedef {Object} SparkInvoice
 * @property {SparkAddressFormat} invoice - The Spark invoice to pay.
 * @property {bigint} [amount] - Amount to pay (required for invoices without encoded amount).
 */

const TRANSFER_LOOKUP_PAGE_SIZE = 20
const TRANSFER_LOOKUP_MAX_PAGES = 5

const STALE_LEAF_ERROR_FRAGMENTS = [
  'not available to transfer',
  'not owned by',
  'leaf is unavailable',
  'leaf is not available'
]

const WALLET_TRANSFER_STATUS_EXPIRED = 'TRANSFER_STATUS_EXPIRED'
const WALLET_TRANSFER_STATUS_RETURNED = 'TRANSFER_STATUS_RETURNED'
const WALLET_TRANSFER_STATUS_COMPLETED = 'TRANSFER_STATUS_COMPLETED'
const STATIC_DEPOSIT_STATUS_PAGE_SIZE = 50
const STATIC_DEPOSIT_STATUS_MAX_PAGES = 100
const SPARK_USER_REQUEST_TYPE_CLAIM_STATIC_DEPOSIT = 'CLAIM_STATIC_DEPOSIT'
const CURRENCY_UNIT_SATOSHI = 'SATOSHI'

const CLAIM_STATIC_DEPOSIT_STATUS = Object.freeze({
  CREATED: 'CREATED',
  TRANSFER_CREATED: 'TRANSFER_CREATED',
  TRANSFER_CREATION_FAILED: 'TRANSFER_CREATION_FAILED',
  REFUND_SIGNING_COMMITMENTS_QUERYING_FAILED: 'REFUND_SIGNING_COMMITMENTS_QUERYING_FAILED',
  REFUND_SIGNING_FAILED: 'REFUND_SIGNING_FAILED',
  UTXO_SWAPPING_FAILED: 'UTXO_SWAPPING_FAILED',
  TRANSFER_COMPLETED: 'TRANSFER_COMPLETED'
})

const CLAIM_STATIC_DEPOSIT_TERMINAL_FAILURE_STATUSES = new Set([
  CLAIM_STATIC_DEPOSIT_STATUS.TRANSFER_CREATION_FAILED,
  CLAIM_STATIC_DEPOSIT_STATUS.REFUND_SIGNING_COMMITMENTS_QUERYING_FAILED,
  CLAIM_STATIC_DEPOSIT_STATUS.REFUND_SIGNING_FAILED,
  CLAIM_STATIC_DEPOSIT_STATUS.UTXO_SWAPPING_FAILED
])

function isExpiredOrReturnedStatus (status) {
  return (
    status === WALLET_TRANSFER_STATUS_EXPIRED ||
    status === WALLET_TRANSFER_STATUS_RETURNED
  )
}

function isCreditAmountInSats (amount) {
  return Number.isSafeInteger(amount) && amount > 0
}

/**
 * Returns the value of an SSP-quoted amount, refusing anything but plain satoshis.
 *
 * @param {import('@buildonspark/spark-sdk/types').CurrencyAmount} amount - The SSP-quoted amount.
 * @returns {number} The amount, in satoshis.
 * @throws {SspSanityError} If the amount is not a safe positive integer number of satoshis.
 */
function getAmountInSats (amount) {
  if (amount?.originalUnit !== CURRENCY_UNIT_SATOSHI || !isCreditAmountInSats(amount.originalValue)) {
    throw new SspSanityError('The SSP quoted an amount that is not a safe positive integer number of satoshis.')
  }

  return amount.originalValue
}

function isOutputIndex (outputIndex) {
  return Number.isSafeInteger(outputIndex) && outputIndex >= 0
}

function getFeeChargedFromError (error) {
  if (!(error instanceof ValidationError)) {
    return undefined
  }

  const context = error.getContext()

  if (context.field !== 'feeCharged') {
    return undefined
  }

  return context.value
}

async function getAllStaticDepositUtxos (wallet) {
  const utxos = []
  const seenCursors = new Set()
  let cursor = ''

  for (let page = 0; page < STATIC_DEPOSIT_STATUS_MAX_PAGES; page++) {
    const response = await wallet.getUtxosForIdentity({
      pageSize: STATIC_DEPOSIT_STATUS_PAGE_SIZE,
      cursor,
      direction: 'NEXT',
      excludeClaimed: true,
      includePending: true
    })

    utxos.push(...response.utxos)

    if (!response.pageResponse.hasNextPage) {
      return utxos
    }

    const nextCursor = response.pageResponse.nextCursor

    if (!nextCursor || seenCursors.has(nextCursor)) {
      throw new Error('Incomplete static deposit UTXO pagination.')
    }

    seenCursors.add(nextCursor)
    cursor = nextCursor
  }

  throw new Error('Static deposit UTXO pagination exceeded its safety limit.')
}

async function getAllStaticDepositClaimRequests (wallet) {
  const requests = []
  const seenCursors = new Set()
  let after

  for (let page = 0; page < STATIC_DEPOSIT_STATUS_MAX_PAGES; page++) {
    const response = await wallet.getUserRequests({
      first: STATIC_DEPOSIT_STATUS_PAGE_SIZE,
      after,
      types: [SPARK_USER_REQUEST_TYPE_CLAIM_STATIC_DEPOSIT]
    })

    if (!response) {
      if (after !== undefined) {
        throw new Error('Incomplete static deposit claim request pagination.')
      }

      return requests
    }

    requests.push(...response.entities.filter(request => request.typename === 'ClaimStaticDeposit'))

    if (!response.pageInfo.hasNextPage) {
      return requests
    }

    const nextCursor = response.pageInfo.endCursor

    if (!nextCursor || seenCursors.has(nextCursor)) {
      throw new Error('Incomplete static deposit claim request pagination.')
    }

    seenCursors.add(nextCursor)
    after = nextCursor
  }

  throw new Error('Static deposit claim request pagination exceeded its safety limit.')
}

function isSameTransactionId (first, second) {
  return typeof first === 'string' && first.toLowerCase() === second.toLowerCase()
}

function getStaticDepositOutputIndexes (txId, utxos, requests) {
  return new Set([
    ...utxos
      .filter(utxo => isSameTransactionId(utxo.txid, txId))
      .map(utxo => utxo.vout),
    ...requests
      .filter(request => isSameTransactionId(request.transactionId, txId))
      .map(request => request.outputIndex)
  ].filter(isOutputIndex))
}

function getObservedClaimStatuses (requests) {
  return [...new Set(requests.map(request => request.status))]
}

function getRequestCreditAmountSats (request) {
  return request.creditAmount?.originalValue
}

function getWithdrawalFeeSats (feeQuote, exitSpeed) {
  switch (exitSpeed) {
    case 'FAST':
      return (feeQuote?.l1BroadcastFeeFast?.originalValue || 0) + (feeQuote?.userFeeFast?.originalValue || 0)
    case 'MEDIUM':
      return (feeQuote?.l1BroadcastFeeMedium?.originalValue || 0) + (feeQuote?.userFeeMedium?.originalValue || 0)
    case 'SLOW':
      return (feeQuote?.l1BroadcastFeeSlow?.originalValue || 0) + (feeQuote?.userFeeSlow?.originalValue || 0)
    default:
      throw new ValueError('Invalid exit speed.')
  }
}

/** @implements {IWalletAccount} */
export default class WalletAccountSpark extends WalletAccountReadOnlySpark {
  /**
   * Creates a new WalletAccountSpark instance.
   *
   * @param {SparkWallet} wallet - The underlying Spark wallet instance.
   * @param {SparkWalletConfig} [config] - The configuration object.
   * @throws {ValueError} If the configured network is unknown.
   */
  constructor (wallet, config = {}) {
    super(undefined, config)

    /** @private */
    this._wallet = wallet

    /** @private */
    this._signer = wallet.config.signer
  }

  /**
   * Creates a new spark wallet account.
   *
   * @param {string | Uint8Array} seed - A [BIP-39](https://github.com/bitcoin/bips/blob/master/bip-0039.mediawiki) mnemonic seed phrase, or a raw BIP-32 master seed (16-64 bytes).
   * @param {number} index - The index of the account.
   * @param {SparkWalletConfig} [config] - The configuration object.
   * @returns {Promise<WalletAccountSpark>} The wallet account.
   * @throws {ValueError} If the configured network is unknown, or if the account is already open on another network.
   */
  static async at (seed, index, config = {}) {
    const network = resolveNetwork(config.network)
    const options = {
      signer: new Bip44SparkSigner(index),
      mnemonicOrSeed: seed,
      options: {
        network,
        log: config.enableLogging || false
      }
    }
    const { wallet } = await SparkWallet.getOrCreateWallet(options)

    // The Spark SDK reuses any open wallet with the same identity key, whatever its network.
    const openNetwork = wallet.config.getNetworkType()

    if (openNetwork !== network) {
      throw new ValueError(`Cannot open the account on ${network}: it is already open on ${openNetwork}.`)
    }

    const account = new WalletAccountSpark(wallet, config)

    return account
  }

  /**
   * The derivation path of this account (see [BIP-44](https://github.com/bitcoin/bips/blob/master/bip-0044.mediawiki)).
   *
   * @type {string}
   */
  get path () {
    const networkId = Network[this._wallet.config.config.network]

    return `${BIP_44_LBTC_DERIVATION_PATH_PREFIX}/${networkId}'/0/${this._signer.index}`
  }

  /**
   * The account's key pair.
   *
   * The uint8 arrays are bound to the wallet account, so any external change will reflect to the internal representation. For this reason,
   * it's strongly recommended to treat the key pair as a read-only view of the keys. While it's still technically possible to alter their
   * content, client code should never do so.
   *
   * @type {KeyPair}
   */
  get keyPair () {
    return {
      publicKey: this._signer.identityKey.publicKey,
      privateKey: this._signer.identityKey.privateKey ?? null
    }
  }

  /**
   * Returns the account's Spark address.
   *
   * @returns {Promise<SparkAddressFormat>} The account's Spark address.
   */
  async getAddress () {
    return await this._wallet.getSparkAddress()
  }

  /**
   * Returns the account's total (available + locked in outgoing transfer) bitcoin balance.
   *
   * @returns {Promise<bigint>} The bitcoin balance (in satoshis).
   * @throws {ProviderError} If a sparkscan client is configured and sparkscan responds with an error status.
   */
  async getBalance () {
    if (this._sparkscan) {
      const info = await this._sparkscan.getAddressInfo(await this.getAddress())
      return BigInt(info.balance.btcSoftBalanceSats)
    }
    const { satsBalance: { owned } } = await this._wallet.getBalance()

    return owned
  }

  /**
   * Returns the account's Spark SDK balance breakdown.
   *
   * Refreshes the wallet's balance from the coordinator and then reads it back from the
   * in-memory cache, so `available` reflects what the leaf manager can actually send rather
   * than the coordinator's own available figure, which still counts leaves the leaf manager
   * has locked for an in-flight send or an optimization swap.
   *
   * @returns {Promise<SparkBalanceDetails>} The available, owned and incoming balances in satoshis, and whether leaf optimization is in progress.
   */
  async getBalanceDetails () {
    await this._wallet.getBalance()

    const {
      satsBalance: { available, owned, incoming }
    } = await this._wallet.getCachedBalance()

    const optimizing = await this._wallet.isOptimizationInProgress()

    return { available, owned, incoming, optimizing }
  }

  /**
   * Returns whether the Spark wallet is currently optimizing its bitcoin leaves.
   *
   * @returns {Promise<boolean>} Whether bitcoin leaf optimization is in progress.
   */
  async isOptimizationInProgress () {
    return await this._wallet.isOptimizationInProgress()
  }

  /**
   * Signs a message.
   *
   * @param {string} message - The message to sign.
   * @returns {Promise<string>} The message's signature.
   */
  async sign (message) {
    return await this._wallet.signMessageWithIdentityKey(message)
  }

  /**
   * Signs a transaction.
   *
   * Not supported on spark: transfers are signed collaboratively with the spark operators
   * via a FROST / Statechain protocol, so a signed payload cannot be produced locally and
   * broadcast independently. Use `sendTransaction` instead.
   *
   * @param {SparkTransaction} tx - The transaction.
   * @returns {Promise<never>} Never resolves; always throws.
   * @throws {UnsupportedOperationError} Always — spark transfers cannot be signed locally.
   */
  async signTransaction (tx) {
    throw new UnsupportedOperationError('signTransaction(tx)')
  }

  /**
   * Sends a transaction.
   *
   * When `syncAndRetry` is true, the transaction is submitted at most once: if the send
   * fails, the account reconciles against transfer history and returns the transfer that
   * reached the network, so a lost response is never paid twice. Concurrent identical
   * sends (same amount and recipient) from one wallet cannot be told apart, so callers
   * should not run those payments in parallel.
   *
   * @param {SparkTransaction} tx - The transaction.
   * @returns {Promise<TransactionResult>} The transaction's result.
   * @throws {SparkValidationError} When `syncAndRetry` is true and the recipient address is not valid for the wallet's network.
   * @throws {SparkError} When `syncAndRetry` is true and the transfer history cannot be read. The transaction is not submitted.
   * @throws {SparkError} If the send fails and no matching transfer appears in history.
   */
  async sendTransaction ({ to, value }) {
    const params = { receiverSparkAddress: to, amountSats: Number(value) }

    if (!this._config.syncAndRetry) {
      const { id } = await this._wallet.transfer(params)
      return { hash: id, fee: 0n }
    }

    const priorIds = new Set(
      (await this._listMatchingOutgoingTransfers(params)).map(transfer => transfer.id)
    )

    try {
      const { id } = await this._wallet.transfer(params)
      return { hash: id, fee: 0n }
    } catch (error) {
      await this.syncWalletBalance()

      let existing
      try {
        existing = await this._findOutgoingTransfer(params, priorIds)
      } catch (lookupError) {
        if (!(lookupError instanceof SparkError)) throw lookupError
        throw error
      }

      if (existing) {
        return { hash: existing.id, fee: 0n }
      }

      throw error
    }
  }

  /**
   * Transfers a token to another address.
   *
   * @param {TransferOptions} options - The transfer's options.
   * @returns {Promise<TransferResult>} The transfer's result.
   */
  async transfer (options) {
    const txId = await this._wallet.transferTokens({
      tokenIdentifier: options.token,
      tokenAmount: BigInt(options.amount),
      receiverSparkAddress: options.recipient
    })

    return { hash: txId, fee: 0n }
  }

  /**
   * Generates a single-use deposit address for bitcoin deposits from layer 1.
   * Once you deposit funds to this address, it cannot be used again.
   *
   * @returns {Promise<string>} The single-use deposit address.
   */
  async getSingleUseDepositAddress () {
    return await this._wallet.getSingleUseDepositAddress()
  }

  /**
   * Returns a static deposit address for Bitcoin deposits from layer 1,
   * generating one if it does not already exist. The address is reusable.
   *
   * @returns {Promise<string>} The static deposit address.
   */
  async getStaticDepositAddress () {
    return await this._wallet.getStaticDepositAddress()
  }

  /**
   * Reconciles a static deposit using only positive coordinator and SSP evidence.
   *
   * This method never infers that a deposit is unclaimed from missing history or
   * credit. `claimable` is a read-only snapshot and is not authorization to
   * refund. `unknown` is inconclusive rather than terminal, so callers may poll
   * again. Spark currently exposes no authoritative refunded/spent status.
   *
   * A claim is decided from its Spark transfer rather than the SSP request's own status:
   * the SSP's `SPEND_TX_*` statuses track its on-chain sweep of the deposit and are not
   * all known to every SDK version, so a request can settle successfully while reporting
   * a status this method doesn't recognize.
   *
   * @param {GetStaticDepositStatusOptions} options - The static deposit outpoint.
   * @returns {Promise<StaticDepositStatus>} The conservatively reconciled status.
   * @throws {ValueError} If the transaction ID or output index is invalid.
   * @throws {Error} If the coordinator or SSP evidence cannot be fetched.
   */
  async getStaticDepositStatus (options) {
    const [status] = await this.getStaticDepositStatuses([options])
    return status
  }

  /**
   * Reconciles several static deposits from a single coordinator/SSP scan.
   *
   * Equivalent to calling `getStaticDepositStatus` once per outpoint, but pages through
   * the unclaimed UTXOs and SSP claim requests only once, which matters for a caller
   * polling the status of many pending deposits at once.
   *
   * @param {GetStaticDepositStatusOptions[]} optionsList - The static deposit outpoints.
   * @returns {Promise<StaticDepositStatus[]>} The conservatively reconciled status for each outpoint, in the given order.
   * @throws {ValueError} If any transaction ID or output index is invalid.
   * @throws {Error} If the coordinator or SSP evidence cannot be fetched.
   */
  async getStaticDepositStatuses (optionsList) {
    optionsList.forEach(options => this._validateStaticDepositStatusOptions(options))

    const [utxos, requests] = await Promise.all([
      getAllStaticDepositUtxos(this._wallet),
      getAllStaticDepositClaimRequests(this._wallet)
    ])

    return await Promise.all(
      optionsList.map(options => this._resolveStaticDepositStatus(options, utxos, requests))
    )
  }

  /**
   * Claims a deposit to the wallet.
   *
   * @param {string} txId - The transaction id of the deposit.
   * @returns {Promise<WalletLeaf[] | undefined>} The nodes resulting from the deposit.
   */
  async claimDeposit (txId) {
    return await this._wallet.claimDeposit(txId)
  }

  /**
   * Gets the SSP credit quote for a static deposit and calculates its fee from
   * the caller-provided Bitcoin output amount.
   *
   * The deposit amount is not verified by this method. Callers must use the
   * amount of the exact Bitcoin output identified by `txId` and `outputIndex`.
   *
   * @param {ClaimStaticDepositQuoteOptions} options - The quote options.
   * @returns {Promise<ClaimStaticDepositQuote>} The static-deposit claim quote.
   */
  async getClaimStaticDepositQuote (options) {
    const quote = await this._wallet.getClaimStaticDepositQuote(options.txId, options.outputIndex)
    const claimFeeSats = options.depositAmountSats - quote.creditAmountSats

    return {
      transactionId: quote.transactionId,
      outputIndex: quote.outputIndex,
      depositAmountSats: options.depositAmountSats,
      creditAmountSats: quote.creditAmountSats,
      claimFeeSats
    }
  }

  /**
   * Claims a static deposit to the wallet.
   *
   * The SSP quotes the credit and this account signs it, so a quote that is not a plain
   * amount in satoshis is refused: claiming hands over the deposit's secret key and cannot
   * be undone. The amount is not bounded — nothing here knows the deposit's on-chain value.
   * When `maxFeeSats` is provided, the Spark SDK calculates the actual fee
   * (deposit minus credit) from the quote and only proceeds with the claim if
   * it does not exceed the provided maximum.
   *
   * @param {string} txId - The transaction id of the deposit.
   * @param {ClaimStaticDepositOptions} [options] - Optional claim constraints.
   * @returns {Promise<ClaimStaticDepositResult>} The Spark transfer created by the claim.
   * @throws {ValueError} If the SSP quotes a credit that is not a safe positive integer number of satoshis, which every credit below Bitcoin's total supply is.
   * @throws {StaticDepositFeeExceededError} If the exact claim fee exceeds the approved maximum.
   */
  async claimStaticDeposit (txId, options = {}) {
    if (options.maxFeeSats !== undefined) {
      try {
        return await this._wallet.claimStaticDepositWithMaxFee({
          transactionId: txId,
          maxFee: options.maxFeeSats
        })
      } catch (error) {
        const claimFeeSats = getFeeChargedFromError(error)

        if (claimFeeSats !== undefined) {
          throw new StaticDepositFeeExceededError(
            'The static deposit claim fee exceeds the approved maximum.',
            {
              claimFeeSats,
              maxFeeSats: options.maxFeeSats,
              cause: error
            }
          )
        }

        throw error
      }
    }

    const quote = await this._wallet.getClaimStaticDepositQuote(txId)

    if (!isCreditAmountInSats(quote.creditAmountSats)) {
      throw new ValueError('The SSP quoted a credit that is not a safe positive integer number of satoshis.')
    }

    return await this._wallet.claimStaticDeposit({
      transactionId: txId,
      creditAmountSats: quote.creditAmountSats,
      sspSignature: quote.signature
    })
  }

  /**
   * Gets the SSP's instant quote for a static deposit.
   *
   * Unlike `getClaimStaticDepositQuote`, the quote carries the deposit amount, so the
   * claim fee needs no caller-provided amount, and fulfillment plans that tell how many
   * confirmations the SSP waits for before crediting the deposit.
   *
   * @param {InstantStaticDepositQuoteOptions} options - The quote options.
   * @returns {Promise<InstantStaticDepositQuote>} The instant static-deposit quote.
   * @throws {ValueError} If the transaction ID or output index is invalid.
   * @throws {SspSanityError} If the SSP's quote is for another outpoint or malformed.
   */
  async getInstantStaticDepositQuote (options) {
    const { quote } = await this._getInstantStaticDepositQuote(options)

    return quote
  }

  /**
   * Claims a static deposit through the SSP's instant flow. It uses the same static
   * deposit address as `claimStaticDeposit`.
   *
   * The SSP chooses which of the quote's fulfillment plans it runs, so the claim is
   * refused while any of them waits for no confirmation: the deposit could still be
   * replaced on chain.
   *
   * Claiming hands over the deposit's secret key and cannot be undone, so a quote that
   * is for another outpoint, or whose amounts are not plain satoshis, is refused.
   *
   * @param {string} txId - The transaction id of the deposit.
   * @param {ClaimInstantStaticDepositOptions} [options] - Optional claim constraints.
   * @returns {Promise<ClaimInstantStaticDepositResult>} The claim created by the SSP.
   * @throws {ValueError} If the transaction ID, output index or maximum fee is invalid.
   * @throws {SspSanityError} If the SSP's quote is for another outpoint or malformed.
   * @throws {NoFulfillmentPlanError} If the SSP quotes no fulfillment plan.
   * @throws {InstantStaticDepositNotClaimableError} If the SSP offers a plan that waits for no confirmation.
   * @throws {StaticDepositFeeExceededError} If the claim fee exceeds the approved maximum.
   */
  async claimInstantStaticDeposit (txId, options) {
    const { outputIndex, maxFeeSats } = options ?? {}

    if (maxFeeSats !== undefined && !(Number.isSafeInteger(maxFeeSats) && maxFeeSats >= 0)) {
      throw new ValueError('The maximum static deposit claim fee must be a safe non-negative integer.')
    }

    const { quote, sspQuote } = await this._getInstantStaticDepositQuote({ txId, outputIndex })

    if (quote.fulfillmentPlans.length === 0) {
      throw new NoFulfillmentPlanError('The SSP quoted no fulfillment plan for the static deposit.')
    }

    if (!quote.fulfillmentPlans.every(plan => plan.confirmations >= 1)) {
      throw new InstantStaticDepositNotClaimableError(
        'The SSP offers an instant static deposit plan that waits for no confirmation.'
      )
    }

    if (maxFeeSats !== undefined && quote.claimFeeSats > maxFeeSats) {
      throw new StaticDepositFeeExceededError(
        'The static deposit claim fee exceeds the approved maximum.',
        {
          claimFeeSats: quote.claimFeeSats,
          maxFeeSats
        }
      )
    }

    const { claimId } = await this._wallet.claimInstantStaticDeposit({
      quote: sspQuote,
      plan: quote.fulfillmentPlans[0],
      transactionId: quote.transactionId,
      outputIndex: quote.outputIndex
    })

    return {
      claimId,
      transactionId: quote.transactionId,
      outputIndex: quote.outputIndex,
      creditAmountSats: quote.creditAmountSats,
      claimFeeSats: quote.claimFeeSats
    }
  }

  /**
   * Refunds a deposit made to a static deposit address back to a specified Bitcoin address.
   * The fee rate must be less than 150 sats per vbyte, and the resulting transaction fee
   * must be at least 194 satoshis.
   *
   * @param {RefundStaticDepositOptions} options - The refund options.
   * @returns {Promise<string>} The refund transaction as a hex string that needs to be broadcast.
   */
  async refundStaticDeposit (options) {
    return await this._wallet.refundStaticDeposit(options)
  }

  /**
   * Gets a fee quote for withdrawing funds from Spark cooperatively to an on-chain Bitcoin address.
   *
   * @param {QuoteWithdrawOptions} options - The withdrawal's options.
   * @returns {Promise<CoopExitFeeQuote>} The withdrawal fee quote.
   */
  async quoteWithdraw (options) {
    return await this._wallet.getWithdrawalFeeQuote(options)
  }

  /**
   * Initiates a withdrawal to move funds from the Spark network to an on-chain Bitcoin address.
   *
   * By default, the fee is deducted from `amountSats`, so the address receives `amountSats` minus the fee.
   * Set `deductFeeFromWithdrawalAmount` to `false` to send the full `amountSats` and pay the fee from the
   * rest of the wallet's balance. In that case, `amountSats` is required.
   *
   * @param {WithdrawOptions} options - The withdrawal's options.
   * @returns {Promise<CoopExitRequest | null | undefined>} The withdrawal request details, or null/undefined if the request cannot be completed.
   * @throws {ValueError} If the withdraw max. fee option is set and the exit speed is not "FAST", "MEDIUM" or "SLOW".
   * @throws {MaximumFeeExceededError} If the quoted fee for the chosen exit speed surpasses the withdraw max. fee option.
   */
  async withdraw (options) {
    options.exitSpeed = options.exitSpeed || 'MEDIUM'
    const feeQuote = await this.quoteWithdraw({
      withdrawalAddress: options.onchainAddress,
      amountSats: options.amountSats
    })

    if (this._config.withdrawMaxFee !== undefined && getWithdrawalFeeSats(feeQuote, options.exitSpeed) > this._config.withdrawMaxFee) {
      throw new MaximumFeeExceededError('Exceeded maximum fee cost for withdraw operation.')
    }

    return await this._wallet.withdraw({
      ...options,
      feeQuote
    })
  }

  /**
   * Creates a Lightning invoice for receiving payments.
   *
   * @param {CreateLightningInvoiceParams} options - The invoice options.
   * @returns {Promise<LightningReceiveRequest>} BOLT11 encoded invoice.
   */
  async createLightningInvoice (options) {
    return await this._wallet.createLightningInvoice(options)
  }

  /**
   * Gets a Lightning receive request by id.
   *
   * @param {string} invoiceId - The id of the Lightning receive request.
   * @returns {Promise<LightningReceiveRequest | null>} The Lightning receive request.
   */
  async getLightningReceiveRequest (invoiceId) {
    return await this._wallet.getLightningReceiveRequest(invoiceId)
  }

  /**
   * Gets a Lightning send request by id.
   *
   * @param {string} requestId - The id of the Lightning send request.
   * @returns {Promise<LightningSendRequest | null>} The Lightning send request.
   */
  async getLightningSendRequest (requestId) {
    return await this._wallet.getLightningSendRequest(requestId)
  }

  /**
   * Pays a Lightning invoice.
   *
   * When `syncAndRetry` is true, the payment carries a Spark transfer id that is reused if
   * the payment is retried, so the retry settles once instead of paying twice. The id is
   * available on the thrown error as `transferId`.
   *
   * @param {PayLightningInvoiceParams} options - The payment options.
   * @returns {Promise<LightningSendRequest>} The Lightning payment request details.
   * @throws {LightningPaymentError} When `syncAndRetry` is true and the payment fails with an error that is not retried. Its `transferId` is the id the payment was sent with.
   * @throws {LightningPaymentError} When `syncAndRetry` is true and the stale-leaf retry also fails. Its `transferId` is the id both attempts were sent with.
   */
  async payLightningInvoice (options) {
    if (!this._config.syncAndRetry) {
      return await this._wallet.payLightningInvoice(options)
    }

    const params = {
      ...options,
      transferId: options.transferId ?? generateTransferId()
    }

    try {
      return await this._wallet.payLightningInvoice(params)
    } catch (error) {
      await this.syncWalletBalance()

      if (!this._isStaleLeafError(error)) {
        throw new LightningPaymentError('The Lightning payment failed.', {
          transferId: params.transferId,
          cause: error
        })
      }

      try {
        return await this._wallet.payLightningInvoice(params)
      } catch (retryError) {
        throw new LightningPaymentError('The Lightning payment failed after retrying a stale-leaf error.', {
          transferId: params.transferId,
          cause: retryError
        })
      }
    }
  }

  /**
   * Gets fee estimate for sending Lightning payments.
   *
   * @param {LightningSendFeeEstimateInput} options - The fee estimation options.
   * @returns {Promise<bigint>} Fee estimate for sending Lightning payments.
   */
  async quotePayLightningInvoice (options) {
    const fee = await this._wallet.getLightningSendFeeEstimate(options)
    return BigInt(fee)
  }

  /**
   * Creates a Spark invoice for receiving a sats payment.
   *
   * @param {CreateSatsInvoiceOptions} options - The invoice options.
   * @returns {Promise<SparkAddressFormat>} A Spark invoice that can be paid by another Spark wallet.
   */
  async createSparkSatsInvoice (options) {
    return await this._wallet.createSatsInvoice(options)
  }

  /**
   * Creates a Spark invoice for receiving a token payment.
   *
   * @param {CreateTokensInvoiceOptions} options - The invoice options.
   * @returns {Promise<SparkAddressFormat>} A Spark invoice that can be paid by another Spark wallet.
   */
  async createSparkTokensInvoice (options) {
    return await this._wallet.createTokensInvoice(options)
  }

  /**
   * Fulfills one or more Spark invoices by paying them.
   *
   * @param {SparkInvoice[]} invoices - Array of invoices to fulfill.
   * @returns {Promise<FulfillSparkInvoiceResponse>} Response containing transaction results and errors.
   */
  async paySparkInvoice (invoices) {
    return await this._wallet.fulfillSparkInvoice(invoices)
  }

  /**
   * Reconciles the wallet's internal state with the server and waits
   * for any triggered optimisation to complete.
   *
   * @returns {Promise<void>}
   */
  async syncWalletBalance () {
    await this._wallet.experimental_syncWallet()

    const deadline = Date.now() + 10_000
    while (await this._wallet.isOptimizationInProgress()) {
      if (Date.now() > deadline) break
      await new Promise(resolve => setTimeout(resolve, 200))
    }
  }

  /**
   * Returns a read-only copy of the account.
   *
   * @returns {Promise<WalletAccountReadOnlySpark>} The read-only account.
   */
  async toReadOnlyAccount () {
    if (!this._sparkReadOnlyAccount) {
      const address = await this.getAddress()
      this._sparkReadOnlyAccount = new WalletAccountReadOnlySpark(address, this._config)
    }

    return this._sparkReadOnlyAccount
  }

  /**
   * Cleans up and closes the connections with the spark blockchain.
   *
   * @returns {Promise<void>}
   */
  async cleanupConnections () {
    await this._wallet.cleanup()
  }

  /**
   * Disposes the wallet account, erasing its private keys from the memory.
   *
   * The private key bytes held by the account's signer are zeroed. Other copies made while deriving the keys,
   * including the master key derived from the seed and the bigint form of each key, are not zeroed and are
   * left to the garbage collector.
   *
   * @returns {void}
   */
  dispose () {
    this.cleanupConnections().catch(console.error)

    this._signer.dispose()
  }

  /**
   * Tells whether an error reports leaves the wallet still believes it can spend, but
   * which the operators have already locked or reassigned.
   *
   * The operators report this condition as message text on a gRPC error. The SDK exposes
   * no error class or code that distinguishes it, and matches the same fragments in its
   * own leaf manager. Override this if a future SDK version identifies it properly.
   *
   * @protected
   * @param {Error} error - An error thrown by the Spark SDK.
   * @returns {boolean} Whether the error reports stale leaves.
   */
  _isStaleLeafError (error) {
    const message = error.message.toLowerCase()
    return STALE_LEAF_ERROR_FRAGMENTS.some(fragment => message.includes(fragment))
  }

  /** @private */
  _validateStaticDepositStatusOptions (options) {
    if (!options || typeof options.txId !== 'string' || options.txId.trim().length === 0) {
      throw new ValueError('The static deposit transaction ID must be a non-empty string.')
    }

    if (options.outputIndex !== undefined && !isOutputIndex(options.outputIndex)) {
      throw new ValueError('The static deposit output index must be a safe non-negative integer.')
    }
  }

  /**
   * Gets the SSP's instant quote for a static deposit and checks it is for the requested
   * outpoint, with amounts in plain satoshis.
   *
   * @private
   * @param {InstantStaticDepositQuoteOptions} options - The quote options.
   * @returns {Promise<{ sspQuote: import('@buildonspark/spark-sdk/types').StaticDepositQuote, quote: InstantStaticDepositQuote }>} The SSP's own quote, to claim with, and its checked summary.
   * @throws {ValueError} If the transaction ID or output index is invalid.
   * @throws {SspSanityError} If the SSP's quote is for another outpoint or malformed.
   */
  async _getInstantStaticDepositQuote (options) {
    this._validateStaticDepositStatusOptions(options)

    const { quote: sspQuote, fulfillmentPlans } =
      await this._wallet.getInstantStaticDepositQuote(options.txId, options.outputIndex)

    const isRequestedOutpoint = isSameTransactionId(sspQuote.transactionId, options.txId) &&
      (options.outputIndex === undefined || sspQuote.outputIndex === options.outputIndex)

    if (!isRequestedOutpoint) {
      throw new SspSanityError('The SSP quoted a static deposit other than the requested one.')
    }

    const depositAmountSats = getAmountInSats(sspQuote.depositAmount)
    const creditAmountSats = getAmountInSats(sspQuote.creditAmount)

    if (creditAmountSats > depositAmountSats) {
      throw new SspSanityError('The SSP quoted a credit larger than the static deposit.')
    }

    return {
      sspQuote,
      quote: {
        transactionId: sspQuote.transactionId,
        outputIndex: sspQuote.outputIndex,
        depositAmountSats,
        creditAmountSats,
        claimFeeSats: depositAmountSats - creditAmountSats,
        fulfillmentPlans
      }
    }
  }

  /** @private */
  async _resolveStaticDepositStatus (options, utxos, requests) {
    const outputIndexes = getStaticDepositOutputIndexes(options.txId, utxos, requests)
    let outputIndex = options.outputIndex

    if (outputIndex === undefined) {
      if (outputIndexes.size === 0) {
        return {
          status: 'unknown',
          transactionId: options.txId,
          reason: 'NOT_FOUND'
        }
      }

      if (outputIndexes.size > 1) {
        return {
          status: 'unknown',
          transactionId: options.txId,
          reason: 'AMBIGUOUS_OUTPUT'
        }
      }

      outputIndex = outputIndexes.values().next().value
    }

    const matchingUtxos = utxos.filter(utxo =>
      isSameTransactionId(utxo.txid, options.txId) && utxo.vout === outputIndex
    )
    const matchingRequests = requests.filter(request =>
      isSameTransactionId(request.transactionId, options.txId) &&
      request.outputIndex === outputIndex
    )
    const observedClaimStatuses = getObservedClaimStatuses(matchingRequests)

    if (
      matchingUtxos.length > 1 &&
      matchingUtxos.some(utxo => utxo.isConfirmed !== matchingUtxos[0].isConfirmed)
    ) {
      return {
        status: 'unknown',
        transactionId: options.txId,
        outputIndex,
        reason: 'CONFLICTING_EVIDENCE',
        observedClaimStatuses
      }
    }

    // Terminal failures never produced a transfer, so they carry no claim evidence of their own.
    const activeRequests = matchingRequests.filter(request =>
      !CLAIM_STATIC_DEPOSIT_TERMINAL_FAILURE_STATUSES.has(request.status)
    )
    const requestsWithTransfer = activeRequests.filter(request =>
      typeof request.transferSparkId === 'string' && request.transferSparkId.trim().length > 0
    )

    const transfersByRequestId = new Map(
      await Promise.all(
        requestsWithTransfer.map(async request =>
          [request.id, await this._wallet.getTransfer(request.transferSparkId)]
        )
      )
    )

    if (requestsWithTransfer.some(request => transfersByRequestId.get(request.id) === undefined)) {
      return {
        status: 'unknown',
        transactionId: options.txId,
        outputIndex,
        reason: 'MALFORMED_CLAIM_RESULT',
        observedClaimStatuses
      }
    }

    const completedRequests = requestsWithTransfer.filter(request =>
      transfersByRequestId.get(request.id).status === WALLET_TRANSFER_STATUS_COMPLETED
    )

    if (completedRequests.some(request => getRequestCreditAmountSats(request) === undefined)) {
      return {
        status: 'unknown',
        transactionId: options.txId,
        outputIndex,
        reason: 'MALFORMED_CLAIM_RESULT',
        observedClaimStatuses
      }
    }

    const completedTransferIds = new Set(completedRequests.map(request => request.transferSparkId))

    if (completedTransferIds.size > 1 || (completedRequests.length > 0 && matchingUtxos.length > 0)) {
      return {
        status: 'unknown',
        transactionId: options.txId,
        outputIndex,
        reason: 'CONFLICTING_EVIDENCE',
        observedClaimStatuses
      }
    }

    if (completedRequests.length > 0) {
      return {
        status: 'claimed',
        transactionId: options.txId,
        outputIndex,
        requestId: completedRequests[0].id,
        transferId: completedRequests[0].transferSparkId,
        creditAmountSats: getRequestCreditAmountSats(completedRequests[0])
      }
    }

    const inProgressRequests = activeRequests.filter(request => !completedRequests.includes(request))

    if (inProgressRequests.length > 1) {
      return {
        status: 'unknown',
        transactionId: options.txId,
        outputIndex,
        reason: 'CONFLICTING_EVIDENCE',
        observedClaimStatuses
      }
    }

    if (inProgressRequests.length === 1) {
      const creditAmountSats = getRequestCreditAmountSats(inProgressRequests[0])

      if (creditAmountSats === undefined) {
        return {
          status: 'unknown',
          transactionId: options.txId,
          outputIndex,
          reason: 'MALFORMED_CLAIM_RESULT',
          observedClaimStatuses
        }
      }

      return {
        status: 'claim-in-progress',
        transactionId: options.txId,
        outputIndex,
        requestId: inProgressRequests[0].id,
        requestStatus: inProgressRequests[0].status,
        creditAmountSats
      }
    }

    if (matchingUtxos.length > 0) {
      return {
        status: matchingUtxos[0].isConfirmed ? 'claimable' : 'awaiting-confirmations',
        transactionId: options.txId,
        outputIndex
      }
    }

    if (matchingRequests.length === 0) {
      return {
        status: 'unknown',
        transactionId: options.txId,
        outputIndex,
        reason: 'NOT_FOUND'
      }
    }

    return {
      status: 'unknown',
      transactionId: options.txId,
      outputIndex,
      reason: 'INCOMPLETE_EVIDENCE',
      observedClaimStatuses
    }
  }

  /** @private */
  async _listMatchingOutgoingTransfers (params) {
    const network = this._wallet.config.getNetworkType()
    const { identityPublicKey } = decodeSparkAddress(
      params.receiverSparkAddress,
      network
    )
    const matches = []

    for (let page = 0; page < TRANSFER_LOOKUP_MAX_PAGES; page++) {
      const offset = page * TRANSFER_LOOKUP_PAGE_SIZE
      // Two-argument skip pagination. Do not pass createdAfter.
      const { transfers } = await this._wallet.getTransfers(
        TRANSFER_LOOKUP_PAGE_SIZE,
        offset
      )

      for (const transfer of transfers) {
        if (
          transfer.transferDirection === 'OUTGOING' &&
          (transfer.receivers?.length
            ? transfer.receivers.some(receiver =>
              receiver.identityPublicKey === identityPublicKey &&
              receiver.amountSats === params.amountSats
            )
            : transfer.receiverIdentityPublicKey === identityPublicKey &&
              transfer.totalValue === params.amountSats) &&
          !isExpiredOrReturnedStatus(transfer.status)
        ) {
          matches.push(transfer)
        }
      }

      if (transfers.length < TRANSFER_LOOKUP_PAGE_SIZE) {
        break
      }
    }

    return matches
  }

  /** @private */
  async _findOutgoingTransfer (params, priorIds) {
    const transfers = await this._listMatchingOutgoingTransfers(params)
    return transfers.find(transfer => !priorIds.has(transfer.id))
  }
}
