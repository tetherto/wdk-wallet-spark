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

import { HDKey } from '@scure/bip32'

import { ValidationError } from '#libs/spark-sdk'

export const BIP_44_LBTC_DERIVATION_PATH_PREFIX = "m/44'/998'"

/**
 * Derives an HD node along the given path, wiping every node it leaves behind, including the
 * starting one, also when a step throws.
 *
 * @param {HDKey} node - The master node.
 * @param {string} path - The absolute derivation path (e.g. "m/44'/998'/0'/0/0").
 * @returns {HDKey} The HD node at the end of the path.
 */
function deriveAndScrub (node, path) {
  for (const segment of path.split('/').slice(1)) {
    let child

    try {
      child = node.derive(`m/${segment}`)
    } finally {
      node.wipePrivateData()
      node.chainCode.fill(0)
    }

    node = child
  }

  return node
}

/** @internal */
export default class Bip44HDKeysGenerator {
  constructor (index = 0) {
    this._index = index
  }

  get index () {
    return this._index
  }

  async deriveKeysFromSeed (seed, accountNumber) {
    const hdkey = HDKey.fromMasterSeed(seed)

    if (!hdkey.privateKey || !hdkey.publicKey) {
      throw new ValidationError('Failed to derive keys from seed', {
        field: 'hdkey'
      })
    }

    const root = `${BIP_44_LBTC_DERIVATION_PATH_PREFIX}/${accountNumber}'/0/${this.index}`

    const rootKey = deriveAndScrub(hdkey, root)

    const deriveAndValidate = (path) => {
      const key = rootKey.derive(path)
      if (!key.privateKey || !key.publicKey) {
        throw new ValidationError('Failed to derive all required keys from seed', {
          field: 'derivedKeys'
        })
      }
      return key
    }

    const identityKey = deriveAndValidate('m')
    const signingKey = deriveAndValidate("m/0'")
    const depositKey = deriveAndValidate("m/1'")
    const staticDepositKey = deriveAndValidate("m/2'")
    const htlcPreimageKey = deriveAndValidate("m/3'")

    // Only the raw keys of these two nodes are returned.
    identityKey.chainCode.fill(0)
    depositKey.chainCode.fill(0)

    return {
      identityKey: {
        privateKey: identityKey.privateKey,
        publicKey: identityKey.publicKey
      },
      signingHDKey: {
        hdKey: signingKey,
        privateKey: signingKey.privateKey,
        publicKey: signingKey.publicKey
      },
      depositKey: {
        privateKey: depositKey.privateKey,
        publicKey: depositKey.publicKey
      },
      staticDepositHDKey: {
        hdKey: staticDepositKey,
        privateKey: staticDepositKey.privateKey,
        publicKey: staticDepositKey.publicKey
      },
      HTLCPreimageHDKey: {
        hdKey: htlcPreimageKey,
        privateKey: htlcPreimageKey.privateKey,
        publicKey: htlcPreimageKey.publicKey
      }
    }
  }
}
