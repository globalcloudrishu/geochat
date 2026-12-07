package app.geochat.nativeapp.crypto

import android.util.Base64
import app.geochat.nativeapp.data.SessionStore
import com.google.gson.Gson
import org.json.JSONObject
import java.math.BigInteger
import java.security.AlgorithmParameters
import java.security.KeyFactory
import java.security.KeyPairGenerator
import java.security.MessageDigest
import java.security.PrivateKey
import java.security.PublicKey
import java.security.SecureRandom
import java.security.interfaces.ECPrivateKey
import java.security.interfaces.ECPublicKey
import java.security.spec.ECGenParameterSpec
import java.security.spec.ECParameterSpec
import java.security.spec.ECPoint
import java.security.spec.ECPrivateKeySpec
import java.security.spec.ECPublicKeySpec
import javax.crypto.Cipher
import javax.crypto.KeyAgreement
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec

data class NativeE2EEKeypair(
    val x: String,
    val y: String,
    val d: String,
    val publicKeyString: String,
    val fingerprint: String
)

data class EncryptedPayload(
    val ciphertext: String,
    val iv: String,
    val senderPublicKey: String,
    val recipientPublicKey: String,
    val version: String = "ecdh-p256-aes256gcm"
)

/**
 * WebCrypto-compatible ECDH P-256 + AES-256-GCM implementation.
 * Produces identical JWK formats and derives identical AES keys to client/src/lib/e2ee.ts
 * so Native Android and Web GeoChat users exchange true end-to-end encrypted messages.
 */
object E2EECrypto {
    private val gson = Gson()
    private val secureRandom = SecureRandom()

    private fun ecSpec(): ECParameterSpec {
        val params = AlgorithmParameters.getInstance("EC")
        params.init(ECGenParameterSpec("secp256r1"))
        return params.getParameterSpec(ECParameterSpec::class.java)
    }

    private fun toUnsigned32Bytes(value: BigInteger): ByteArray {
        val raw = value.toByteArray()
        val out = ByteArray(32)
        if (raw.size >= 32) {
            System.arraycopy(raw, raw.size - 32, out, 0, 32)
        } else {
            System.arraycopy(raw, 0, out, 32 - raw.size, raw.size)
        }
        return out
    }

    private fun b64UrlEncode(bytes: ByteArray): String =
        Base64.encodeToString(bytes, Base64.URL_SAFE or Base64.NO_PADDING or Base64.NO_WRAP)

    private fun b64UrlDecode(str: String): ByteArray =
        Base64.decode(str, Base64.URL_SAFE or Base64.NO_PADDING or Base64.NO_WRAP)

    private fun b64StdEncode(bytes: ByteArray): String =
        Base64.encodeToString(bytes, Base64.NO_WRAP)

    private fun b64StdDecode(str: String): ByteArray =
        Base64.decode(str, Base64.NO_WRAP)

    fun computeFingerprint(publicKeyString: String): String {
        val digest = MessageDigest.getInstance("SHA-256")
            .digest(publicKeyString.toByteArray(Charsets.UTF_8))
        val blocks = mutableListOf<String>()
        for (i in 0 until 20 step 2) {
            val num = (((digest[i].toInt() and 0xFF) shl 8) or (digest[i + 1].toInt() and 0xFF)) % 100000
            blocks.add(num.toString().padStart(5, '0'))
        }
        return blocks.joinToString(" ")
    }

    fun computeSafetyNumber(keyA: String?, keyB: String?): List<String> {
        if (keyA.isNullOrBlank() || keyB.isNullOrBlank()) {
            return List(12) { "00000" }
        }
        val sorted = listOf(keyA, keyB).sorted().joinToString("|")
        val sha = MessageDigest.getInstance("SHA-256")
        val first = sha.digest(sorted.toByteArray(Charsets.UTF_8))
        val second = sha.digest(first)
        val combined = first + second

        return (0 until 12).map { i ->
            val idx = i * 4
            val unsignedVal = (
                ((combined[idx].toLong() and 0xFFL) shl 24) or
                    ((combined[idx + 1].toLong() and 0xFFL) shl 16) or
                    ((combined[idx + 2].toLong() and 0xFFL) shl 8) or
                    (combined[idx + 3].toLong() and 0xFFL)
                )
            (unsignedVal % 100000L).toString().padStart(5, '0')
        }
    }

    fun getOrCreateKeys(
        sessionStore: SessionStore,
        userId: String,
        forceRegenerate: Boolean = false
    ): NativeE2EEKeypair {
        if (!forceRegenerate) {
            sessionStore.getE2EEKeypairJson(userId)?.let { json ->
                runCatching { gson.fromJson(json, NativeE2EEKeypair::class.java) }
                    .getOrNull()
                    ?.let { if (it.x.isNotBlank() && it.d.isNotBlank()) return it }
            }
        }

        val kpg = KeyPairGenerator.getInstance("EC")
        kpg.initialize(ECGenParameterSpec("secp256r1"), secureRandom)
        val kp = kpg.generateKeyPair()
        val pub = kp.public as ECPublicKey
        val priv = kp.private as ECPrivateKey

        val x = b64UrlEncode(toUnsigned32Bytes(pub.w.affineX))
        val y = b64UrlEncode(toUnsigned32Bytes(pub.w.affineY))
        val d = b64UrlEncode(toUnsigned32Bytes(priv.s))
        // Match WebCrypto JSON property order: {"kty":"EC","crv":"P-256","x":"...","y":"..."}
        val publicKeyString = JSONObject()
            .put("kty", "EC")
            .put("crv", "P-256")
            .put("x", x)
            .put("y", y)
            .toString()

        val created = NativeE2EEKeypair(
            x = x,
            y = y,
            d = d,
            publicKeyString = publicKeyString,
            fingerprint = computeFingerprint(publicKeyString)
        )
        sessionStore.saveE2EEKeypairJson(userId, gson.toJson(created))
        return created
    }

    private fun importPublicKey(publicKeyString: String): PublicKey {
        val obj = JSONObject(publicKeyString)
        val x = BigInteger(1, b64UrlDecode(obj.getString("x")))
        val y = BigInteger(1, b64UrlDecode(obj.getString("y")))
        val spec = ECPublicKeySpec(ECPoint(x, y), ecSpec())
        return KeyFactory.getInstance("EC").generatePublic(spec)
    }

    private fun importPrivateKey(d: String): PrivateKey {
        val s = BigInteger(1, b64UrlDecode(d))
        val spec = ECPrivateKeySpec(s, ecSpec())
        return KeyFactory.getInstance("EC").generatePrivate(spec)
    }

    private fun deriveAesKey(selfKeys: NativeE2EEKeypair, otherPublicKeyString: String): SecretKeySpec {
        val ka = KeyAgreement.getInstance("ECDH")
        ka.init(importPrivateKey(selfKeys.d))
        ka.doPhase(importPublicKey(otherPublicKeyString), true)
        val secret = ka.generateSecret()
        val keyBytes = if (secret.size >= 32) secret.copyOfRange(0, 32) else toUnsigned32Bytes(BigInteger(1, secret))
        return SecretKeySpec(keyBytes, "AES")
    }

    fun encrypt(
        plaintext: String,
        selfKeys: NativeE2EEKeypair,
        recipientPublicKeyString: String
    ): EncryptedPayload {
        val key = deriveAesKey(selfKeys, recipientPublicKeyString)
        val iv = ByteArray(12).also { secureRandom.nextBytes(it) }
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.ENCRYPT_MODE, key, GCMParameterSpec(128, iv))
        val encrypted = cipher.doFinal(plaintext.toByteArray(Charsets.UTF_8))

        return EncryptedPayload(
            ciphertext = b64StdEncode(encrypted),
            iv = b64StdEncode(iv),
            senderPublicKey = selfKeys.publicKeyString,
            recipientPublicKey = recipientPublicKeyString
        )
    }

    fun decrypt(
        ciphertextB64: String,
        ivB64: String,
        selfKeys: NativeE2EEKeypair,
        otherPartyPublicKeyString: String
    ): String {
        return runCatching {
            val key = deriveAesKey(selfKeys, otherPartyPublicKeyString)
            val cipher = Cipher.getInstance("AES/GCM/NoPadding")
            cipher.init(Cipher.DECRYPT_MODE, key, GCMParameterSpec(128, b64StdDecode(ivB64)))
            val plain = cipher.doFinal(b64StdDecode(ciphertextB64))
            String(plain, Charsets.UTF_8)
        }.getOrElse {
            "Encrypted message (different device key)"
        }
    }
}
