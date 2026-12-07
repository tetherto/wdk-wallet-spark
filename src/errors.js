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

import { MaximumFeeExceededError, WdkError } from '@tetherto/wdk-wallet'

/** @typedef {import('uuidv7').UUID} UUID */

/**
 * @typedef {Object} LightningPaymentErrorOptions
 * @property {UUID} transferId - The Spark transfer id the failed payment was sent with.
 */

/**
 * A Lightning payment that did not complete, carrying the Spark transfer id it was sent with.
 *
 * It extends {@link WdkError}, so it is also part of the `WdkError` taxonomy.
 */
export class LightningPaymentError extends WdkError {
  /**
   * Create a new Lightning payment error.
   *
   * @param {string} message - The error message.
   * @param {LightningPaymentErrorOptions & ErrorOptions} options - The error's options.
   */
  constructor (message, options) {
    super(message, { cause: options.cause })

    this.name = 'LightningPaymentError'

    /**
     * The Spark transfer id the failed payment was sent with. Paying again with the same
     * id lets the operator settle the payment once instead of sending a second one.
     *
     * @type {UUID}
     */
    this.transferId = options.transferId
  }
}

/**
 * @typedef {Object} StaticDepositFeeExceededErrorOptions
 * @property {number} claimFeeSats - The exact fee quoted by the Spark SDK.
 * @property {number} maxFeeSats - The maximum fee approved by the caller.
 */

/**
 * A static-deposit claim whose exact fee exceeds the caller's approved maximum.
 */
export class StaticDepositFeeExceededError extends MaximumFeeExceededError {
  /**
   * Creates a new static-deposit fee exceeded error.
   *
   * @param {string} message - The error's message.
   * @param {StaticDepositFeeExceededErrorOptions & ErrorOptions} options - The error's options.
   */
  constructor (message, options) {
    super(message, { cause: options.cause })

    this.name = 'StaticDepositFeeExceededError'

    /** @type {'STATIC_DEPOSIT_FEE_EXCEEDED'} */
    this.code = 'STATIC_DEPOSIT_FEE_EXCEEDED'

    /** @type {number} */
    this.claimFeeSats = options.claimFeeSats

    /** @type {number} */
    this.maxFeeSats = options.maxFeeSats
  }
}

/**
 * An instant static-deposit claim refused because the SSP offers a plan that waits for
 * no confirmation.
 */
export class InstantStaticDepositNotClaimableError extends WdkError {
  /**
   * Creates a new instant static-deposit not claimable error.
   *
   * @param {string} message - The error's message.
   */
  constructor (message) {
    super(message)

    this.name = 'InstantStaticDepositNotClaimableError'

    /** @type {'INSTANT_STATIC_DEPOSIT_NOT_CLAIMABLE'} */
    this.code = 'INSTANT_STATIC_DEPOSIT_NOT_CLAIMABLE'
  }
}

/**
 * Thrown when the spark service provider returns a broken response.
 */
export class SspSanityError extends WdkError {
  /**
   * Creates a new SSP sanity error.
   *
   * @param {string} message - The error's message.
   */
  constructor (message) {
    super(message)

    this.name = 'SspSanityError'
  }
}

/**
 * Thrown when the spark service provider quotes no fulfillment plans for a static deposit.
 */
export class NoFulfillmentPlanError extends WdkError {
  /**
   * Creates a new no fulfillment plan error.
   *
   * @param {string} message - The error's message.
   */
  constructor (message) {
    super(message)

    this.name = 'NoFulfillmentPlanError'
  }
}
