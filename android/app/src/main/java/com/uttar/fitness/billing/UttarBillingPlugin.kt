package com.uttar.fitness.billing

import android.app.Activity
import androidx.activity.result.ActivityResult
import com.android.billingclient.api.AcknowledgePurchaseParams
import com.android.billingclient.api.BillingClient
import com.android.billingclient.api.BillingClientStateListener
import com.android.billingclient.api.BillingFlowParams
import com.android.billingclient.api.BillingResult
import com.android.billingclient.api.PendingPurchasesParams
import com.android.billingclient.api.ProductDetails
import com.android.billingclient.api.Purchase
import com.android.billingclient.api.PurchasesUpdatedListener
import com.android.billingclient.api.QueryProductDetailsParams
import com.android.billingclient.api.QueryPurchasesParams
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import com.getcapacitor.annotation.ActivityCallback

@CapacitorPlugin(name = "UttarBilling")
class UttarBillingPlugin : Plugin(), PurchasesUpdatedListener {

    private var billingClient: BillingClient? = null
    private var pendingPurchaseCall: PluginCall? = null
    private val productDetailsCache = mutableMapOf<String, ProductDetails>()

    private fun ensureClient(): BillingClient {
        val existing = billingClient
        if (existing != null) return existing
        val client = BillingClient.newBuilder(context)
            .setListener(this)
            .enablePendingPurchases(PendingPurchasesParams.newBuilder().enableOneTimeProducts().build())
            .build()
        billingClient = client
        return client
    }

    private fun withReady(call: PluginCall, block: (BillingClient) -> Unit) {
        val client = ensureClient()
        if (client.isReady) {
            block(client)
            return
        }
        client.startConnection(object : BillingClientStateListener {
            override fun onBillingSetupFinished(result: BillingResult) {
                if (result.responseCode == BillingClient.BillingResponseCode.OK) {
                    block(client)
                } else {
                    call.reject("Billing unavailable: ${result.debugMessage}", "${result.responseCode}")
                }
            }
            override fun onBillingServiceDisconnected() {
                // next call will reconnect
            }
        })
    }

    @PluginMethod
    fun getProducts(call: PluginCall) {
        val ids = call.getArray("productIds") ?: JSArray()
        val productList = mutableListOf<QueryProductDetailsParams.Product>()
        for (i in 0 until ids.length()) {
            val id = ids.optString(i) ?: continue
            productList.add(
                QueryProductDetailsParams.Product.newBuilder()
                    .setProductId(id)
                    .setProductType(BillingClient.ProductType.SUBS)
                    .build()
            )
        }
        if (productList.isEmpty()) {
            call.reject("productIds required")
            return
        }
        withReady(call) { client ->
            val params = QueryProductDetailsParams.newBuilder().setProductList(productList).build()
            client.queryProductDetailsAsync(params) { result, productDetailsResult ->
                if (result.responseCode != BillingClient.BillingResponseCode.OK) {
                    call.reject("Failed to load products: ${result.debugMessage}", "${result.responseCode}")
                    return@queryProductDetailsAsync
                }
                val arr = JSArray()
                val detailsList = productDetailsResult.productDetailsList ?: emptyList()
                for (pd in detailsList) {
                    productDetailsCache[pd.productId] = pd
                    val obj = JSObject()
                    obj.put("productId", pd.productId)
                    obj.put("title", pd.title)
                    obj.put("description", pd.description)
                    val offer = pd.subscriptionOfferDetails?.firstOrNull()
                    val phase = offer?.pricingPhases?.pricingPhaseList?.firstOrNull()
                    obj.put("offerToken", offer?.offerToken ?: "")
                    obj.put("formattedPrice", phase?.formattedPrice ?: "")
                    obj.put("priceCurrencyCode", phase?.priceCurrencyCode ?: "")
                    obj.put("priceAmountMicros", phase?.priceAmountMicros ?: 0L)
                    arr.put(obj)
                }
                val ret = JSObject()
                ret.put("products", arr)
                call.resolve(ret)
            }
        }
    }

    @PluginMethod
    fun purchase(call: PluginCall) {
        val productId = call.getString("productId") ?: run { call.reject("productId required"); return }
        val offerToken = call.getString("offerToken")
        val obfuscatedAccountId = call.getString("obfuscatedAccountId")
        val obfuscatedProfileId = call.getString("obfuscatedProfileId")

        withReady(call) { client ->
            val pd = productDetailsCache[productId]
            fun launch(details: ProductDetails) {
                val resolvedOfferToken = offerToken ?: details.subscriptionOfferDetails?.firstOrNull()?.offerToken
                if (resolvedOfferToken.isNullOrBlank()) {
                    call.reject("No offer available")
                    return
                }
                val productParamsBuilder = BillingFlowParams.ProductDetailsParams.newBuilder()
                    .setProductDetails(details)
                    .setOfferToken(resolvedOfferToken)
                val flowBuilder = BillingFlowParams.newBuilder()
                    .setProductDetailsParamsList(listOf(productParamsBuilder.build()))
                if (!obfuscatedAccountId.isNullOrBlank()) {
                    flowBuilder.setObfuscatedAccountId(obfuscatedAccountId)
                }
                if (!obfuscatedProfileId.isNullOrBlank()) {
                    flowBuilder.setObfuscatedProfileId(obfuscatedProfileId)
                }
                pendingPurchaseCall = call
                val result = client.launchBillingFlow(activity, flowBuilder.build())
                if (result.responseCode != BillingClient.BillingResponseCode.OK) {
                    pendingPurchaseCall = null
                    call.reject("Could not start purchase: ${result.debugMessage}", "${result.responseCode}")
                }
            }

            if (pd != null) {
                launch(pd)
            } else {
                val params = QueryProductDetailsParams.newBuilder().setProductList(
                    listOf(QueryProductDetailsParams.Product.newBuilder().setProductId(productId).setProductType(BillingClient.ProductType.SUBS).build())
                ).build()
                client.queryProductDetailsAsync(params) { result, productDetailsResult ->
                    val details = productDetailsResult.productDetailsList?.firstOrNull()
                    if (result.responseCode != BillingClient.BillingResponseCode.OK || details == null) {
                        call.reject("Product not found: ${result.debugMessage}", "${result.responseCode}")
                        return@queryProductDetailsAsync
                    }
                    productDetailsCache[productId] = details
                    launch(details)
                }
            }
        }
    }

    override fun onPurchasesUpdated(result: BillingResult, purchases: MutableList<Purchase>?) {
        val call = pendingPurchaseCall ?: return
        pendingPurchaseCall = null
        when (result.responseCode) {
            BillingClient.BillingResponseCode.OK -> {
                val arr = JSArray()
                purchases?.forEach { p ->
                    val obj = JSObject()
                    obj.put("purchaseToken", p.purchaseToken)
                    obj.put("orderId", p.orderId ?: "")
                    obj.put("packageName", p.packageName)
                    obj.put("purchaseState", p.purchaseState)
                    obj.put("isAcknowledged", p.isAcknowledged)
                    obj.put("isAutoRenewing", p.isAutoRenewing)
                    val products = JSArray()
                    p.products.forEach { products.put(it) }
                    obj.put("products", products)
                    arr.put(obj)
                }
                val ret = JSObject()
                ret.put("purchases", arr)
                call.resolve(ret)
            }
            BillingClient.BillingResponseCode.USER_CANCELED -> {
                val ret = JSObject()
                ret.put("purchases", JSArray())
                ret.put("cancelled", true)
                call.resolve(ret)
            }
            else -> call.reject("Purchase failed: ${result.debugMessage}", "${result.responseCode}")
        }
    }

    @PluginMethod
    fun getPurchases(call: PluginCall) {
        withReady(call) { client ->
            val params = QueryPurchasesParams.newBuilder().setProductType(BillingClient.ProductType.SUBS).build()
            client.queryPurchasesAsync(params) { result, purchases ->
                if (result.responseCode != BillingClient.BillingResponseCode.OK) {
                    call.reject("Failed to query purchases: ${result.debugMessage}", "${result.responseCode}")
                    return@queryPurchasesAsync
                }
                val arr = JSArray()
                for (p in purchases) {
                    val obj = JSObject()
                    obj.put("purchaseToken", p.purchaseToken)
                    obj.put("orderId", p.orderId ?: "")
                    obj.put("packageName", p.packageName)
                    obj.put("purchaseState", p.purchaseState)
                    obj.put("isAcknowledged", p.isAcknowledged)
                    obj.put("isAutoRenewing", p.isAutoRenewing)
                    val products = JSArray()
                    p.products.forEach { products.put(it) }
                    obj.put("products", products)
                    arr.put(obj)
                }
                val ret = JSObject()
                ret.put("purchases", arr)
                call.resolve(ret)
            }
        }
    }

    @PluginMethod
    fun openManageSubscriptions(call: PluginCall) {
        val productId = call.getString("productId") ?: "uttar_pro_monthly"
        try {
            val intent = android.content.Intent(android.content.Intent.ACTION_VIEW).apply {
                data = android.net.Uri.parse("https://play.google.com/store/account/subscriptions?sku=$productId&package=${context.packageName}")
            }
            activity.startActivity(intent)
            call.resolve()
        } catch (e: Exception) {
            call.reject("Could not open subscriptions: ${e.message}")
        }
    }
}
