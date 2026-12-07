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

/** @typedef {import('@buildonspark/spark-sdk').NetworkType} NetworkType */
/** @typedef {import('@buildonspark/spark-sdk').SparkReadonlyClient} SparkReadonlyClient */
/** @typedef {import('@buildonspark/spark-sdk/proto/spark').Transfer} SparkTransfer */
/** @typedef {import('@buildonspark/spark-sdk/proto/spark').DepositAddressQueryResult} DepositAddressQueryResult */
/** @typedef {import('@buildonspark/spark-sdk/proto/spark').InvoiceResponse} InvoiceResponse */
/** @typedef {import('@buildonspark/spark-sdk').WithdrawParams} WithdrawParams */
/** @typedef {import('@buildonspark/spark-sdk').CreateLightningInvoiceParams} CreateLightningInvoiceParams */
/** @typedef {import('@buildonspark/spark-sdk').PayLightningInvoiceParams} PayLightningInvoiceParams */
/** @typedef {import('@buildonspark/spark-sdk').SparkAddressFormat} SparkAddressFormat */
/** @typedef {import('@buildonspark/spark-sdk').FulfillSparkInvoiceResponse} FulfillSparkInvoiceResponse */
/** @typedef {import('@buildonspark/spark-sdk/types').WalletLeaf} WalletLeaf */
/** @typedef {import('@buildonspark/spark-sdk/types').CoopExitRequest} CoopExitRequest */
/** @typedef {import('@buildonspark/spark-sdk/types').CoopExitFeeQuote} CoopExitFeeQuote */
/** @typedef {import('@buildonspark/spark-sdk/types').LightningReceiveRequest} LightningReceiveRequest */
/** @typedef {import('@buildonspark/spark-sdk/types').LightningSendRequest} LightningSendRequest */
/** @typedef {import('@buildonspark/spark-sdk/types').LightningSendFeeEstimateInput} LightningSendFeeEstimateInput */
/** @typedef {import('@buildonspark/spark-sdk/types').InstantStaticDepositPlan} InstantStaticDepositPlan */

/** @typedef {import('@tetherto/wdk-wallet').FeeRates} FeeRates */
/** @typedef {import('@tetherto/wdk-wallet').KeyPair} KeyPair */
/** @typedef {import('@tetherto/wdk-wallet').TransactionResult} TransactionResult */
/** @typedef {import('@tetherto/wdk-wallet').TransferOptions} TransferOptions */
/** @typedef {import('@tetherto/wdk-wallet').TransferResult} TransferResult */
/** @typedef {import('@tetherto/wdk-wallet').Finality} Finality */
/** @typedef {import('@tetherto/wdk-wallet').TransactionReceipt} TransactionReceipt */
/** @typedef {import('@tetherto/wdk-wallet').WaitForTransactionTarget} WaitForTransactionTarget */
/** @typedef {import('@tetherto/wdk-wallet').WaitForTransactionOptions} WaitForTransactionOptions */

/** @typedef {import('./src/wallet-account-read-only-spark.js').SparkTransaction} SparkTransaction */
/** @typedef {import('./src/wallet-account-read-only-spark.js').SparkTransactionDetails} SparkTransactionDetails */
/** @typedef {import('./src/wallet-account-read-only-spark.js').SparkWalletConfig} SparkWalletConfig */

/** @typedef {import('./src/wallet-account-read-only-spark.js').GetTransfersOptions} GetTransfersOptions */
/** @typedef {import('@buildonspark/spark-sdk').QueryDepositAddressesParams} QueryDepositAddressesParams */
/** @typedef {import('@buildonspark/spark-sdk').GetUtxosParams} GetUtxosParams */
/** @typedef {import('@buildonspark/spark-sdk').QuerySparkInvoicesParams} QuerySparkInvoicesParams */

/** @typedef {import('./src/wallet-account-spark.js').WithdrawOptions} WithdrawOptions */
/** @typedef {import('./src/wallet-account-spark.js').SparkBalanceDetails} SparkBalanceDetails */
/** @typedef {import('./src/wallet-account-spark.js').QuoteWithdrawOptions} QuoteWithdrawOptions */
/** @typedef {import('./src/wallet-account-spark.js').ClaimStaticDepositResult} ClaimStaticDepositResult */
/** @typedef {import('./src/wallet-account-spark.js').ClaimStaticDepositQuoteOptions} ClaimStaticDepositQuoteOptions */
/** @typedef {import('./src/wallet-account-spark.js').ClaimStaticDepositQuote} ClaimStaticDepositQuote */
/** @typedef {import('./src/wallet-account-spark.js').ClaimStaticDepositOptions} ClaimStaticDepositOptions */
/** @typedef {import('./src/wallet-account-spark.js').InstantStaticDepositQuoteOptions} InstantStaticDepositQuoteOptions */
/** @typedef {import('./src/wallet-account-spark.js').InstantStaticDepositQuote} InstantStaticDepositQuote */
/** @typedef {import('./src/wallet-account-spark.js').ClaimInstantStaticDepositOptions} ClaimInstantStaticDepositOptions */
/** @typedef {import('./src/wallet-account-spark.js').ClaimInstantStaticDepositResult} ClaimInstantStaticDepositResult */
/** @typedef {import('./src/wallet-account-spark.js').GetStaticDepositStatusOptions} GetStaticDepositStatusOptions */
/** @typedef {import('./src/wallet-account-spark.js').StaticDepositStatus} StaticDepositStatus */
/** @typedef {import('./src/wallet-account-spark.js').StaticDepositAwaitingConfirmationsStatus} StaticDepositAwaitingConfirmationsStatus */
/** @typedef {import('./src/wallet-account-spark.js').StaticDepositClaimableStatus} StaticDepositClaimableStatus */
/** @typedef {import('./src/wallet-account-spark.js').StaticDepositClaimInProgressStatus} StaticDepositClaimInProgressStatus */
/** @typedef {import('./src/wallet-account-spark.js').StaticDepositClaimedStatus} StaticDepositClaimedStatus */
/** @typedef {import('./src/wallet-account-spark.js').StaticDepositUnknownStatus} StaticDepositUnknownStatus */
/** @typedef {import('./src/wallet-account-spark.js').RefundStaticDepositOptions} RefundStaticDepositOptions */
/** @typedef {import('./src/wallet-account-spark.js').CreateSatsInvoiceOptions} CreateSatsInvoiceOptions */
/** @typedef {import('./src/wallet-account-spark.js').CreateTokensInvoiceOptions} CreateTokensInvoiceOptions */
/** @typedef {import('./src/wallet-account-spark.js').SparkInvoice} SparkInvoice */

/** @typedef {import('./src/errors.js').LightningPaymentErrorOptions} LightningPaymentErrorOptions */

export { default } from './src/wallet-manager-spark.js'

export { default as WalletAccountReadOnlySpark } from './src/wallet-account-read-only-spark.js'

export { default as WalletAccountSpark } from './src/wallet-account-spark.js'

export {
  InstantStaticDepositNotClaimableError,
  LightningPaymentError,
  NoFulfillmentPlanError,
  SspSanityError,
  StaticDepositFeeExceededError
} from './src/errors.js'
