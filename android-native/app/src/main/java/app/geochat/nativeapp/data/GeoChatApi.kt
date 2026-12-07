package app.geochat.nativeapp.data

import com.google.gson.Gson
import com.google.gson.reflect.TypeToken
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.MultipartBody
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONObject
import java.io.IOException
import java.net.URLEncoder
import java.util.concurrent.TimeUnit

class GeoChatApi(private val sessionStore: SessionStore) {
    private val gson = Gson()
    private val jsonMedia = "application/json; charset=utf-8".toMediaType()
    private val http = OkHttpClient.Builder()
        .connectTimeout(12, TimeUnit.SECONDS)
        .readTimeout(25, TimeUnit.SECONDS)
        .build()

    private suspend fun requestJson(
        method: String,
        path: String,
        bodyObj: Any? = null,
        extraHeaders: Map<String, String> = emptyMap()
    ): String = withContext(Dispatchers.IO) {
        val url = "${sessionStore.apiBaseUrl}$path"
        val reqBody = when {
            bodyObj is String -> bodyObj.toRequestBody(jsonMedia)
            bodyObj != null -> gson.toJson(bodyObj).toRequestBody(jsonMedia)
            method == "POST" || method == "PATCH" -> "{}".toRequestBody(jsonMedia)
            else -> null
        }
        val builder = Request.Builder()
            .url(url)
            .method(method, reqBody)
            .header("x-client-platform", "android-native")

        sessionStore.accessToken?.let { token ->
            builder.header("Authorization", "Bearer $token")
        }
        extraHeaders.forEach { (k, v) -> builder.header(k, v) }

        http.newCall(builder.build()).execute().use { resp ->
            val raw = resp.body?.string().orEmpty()
            if (!resp.isSuccessful) {
                val errMsg = runCatching { JSONObject(raw).optString("error") }
                    .getOrNull()
                    ?.takeIf { it.isNotBlank() }
                    ?: "Request failed (${resp.code})"
                throw IOException(errMsg)
            }
            raw
        }
    }

    suspend fun requestOtp(phoneNumber: String, countryCode: String): Pair<String, Boolean> {
        val raw = requestJson(
            "POST",
            "/api/auth/request-otp",
            mapOf("phoneNumber" to phoneNumber, "countryCode" to countryCode)
        )
        val obj = JSONObject(raw)
        return obj.getString("phoneNumber") to obj.optBoolean("isExistingUser", false)
    }

    suspend fun verifyOtp(phoneNumber: String, countryCode: String, code: String): AuthVerifyResult {
        val raw = requestJson(
            "POST",
            "/api/auth/verify-otp",
            mapOf("phoneNumber" to phoneNumber, "countryCode" to countryCode, "code" to code)
        )
        return gson.fromJson(raw, AuthVerifyResult::class.java)
    }

    suspend fun register(
        registrationToken: String,
        fullName: String,
        username: String,
        about: String
    ): Pair<UserDTO, String?> {
        val raw = requestJson(
            "POST",
            "/api/auth/register",
            mapOf(
                "registrationToken" to registrationToken,
                "fullName" to fullName,
                "username" to username,
                "about" to about
            )
        )
        val obj = JSONObject(raw)
        val user = gson.fromJson(obj.getJSONObject("user").toString(), UserDTO::class.java)
        val token = if (obj.has("accessToken")) obj.getString("accessToken") else null
        return user to token
    }

    suspend fun getMe(): UserDTO {
        val raw = requestJson("GET", "/api/auth/me")
        val obj = JSONObject(raw)
        return gson.fromJson(obj.getJSONObject("user").toString(), UserDTO::class.java)
    }

    suspend fun fetchSocketToken(): String {
        val raw = requestJson("POST", "/api/auth/me")
        return JSONObject(raw).getString("socketToken")
    }

    suspend fun logout() {
        runCatching { requestJson("POST", "/api/auth/logout") }
        sessionStore.clearSession()
    }

    suspend fun updateMe(payload: Map<String, Any?>): UserDTO {
        val raw = requestJson("PATCH", "/api/users/me", payload)
        val obj = JSONObject(raw)
        return gson.fromJson(obj.getJSONObject("user").toString(), UserDTO::class.java)
    }

    suspend fun getConversations(): List<ConversationDTO> {
        val raw = requestJson("GET", "/api/conversations")
        val arr = JSONObject(raw).getJSONArray("conversations").toString()
        val type = object : TypeToken<List<ConversationDTO>>() {}.type
        return gson.fromJson(arr, type)
    }

    suspend fun createOrGetPrivateConversation(targetUserId: String): ConversationDTO {
        val raw = requestJson("POST", "/api/conversations", mapOf("targetUserId" to targetUserId))
        val obj = JSONObject(raw).getJSONObject("conversation").toString()
        return gson.fromJson(obj, ConversationDTO::class.java)
    }

    suspend fun getMessages(conversationId: String): List<MessageDTO> {
        val raw = requestJson("GET", "/api/conversations/$conversationId/messages")
        val arr = JSONObject(raw).getJSONArray("messages").toString()
        val type = object : TypeToken<List<MessageDTO>>() {}.type
        return gson.fromJson(arr, type)
    }

    suspend fun getContacts(includeBlocked: Boolean = true): List<ContactDTO> {
        val raw = requestJson("GET", "/api/contacts?includeBlocked=$includeBlocked")
        val arr = JSONObject(raw).getJSONArray("contacts").toString()
        val type = object : TypeToken<List<ContactDTO>>() {}.type
        return gson.fromJson(arr, type)
    }

    suspend fun discoverUsers(query: String): List<PublicUserDTO> {
        val q = URLEncoder.encode(query, "UTF-8")
        val raw = requestJson("GET", "/api/users/discover?q=$q")
        val arr = JSONObject(raw).getJSONArray("users").toString()
        val type = object : TypeToken<List<PublicUserDTO>>() {}.type
        return gson.fromJson(arr, type)
    }

    suspend fun addContact(contactUserId: String, customName: String): ContactDTO {
        val raw = requestJson(
            "POST",
            "/api/contacts",
            mapOf("contactUserId" to contactUserId, "customName" to customName)
        )
        val obj = JSONObject(raw).getJSONObject("contact").toString()
        return gson.fromJson(obj, ContactDTO::class.java)
    }

    suspend fun setContactBlocked(contactId: String, blocked: Boolean) {
        requestJson("PATCH", "/api/contacts/$contactId", mapOf("isBlocked" to blocked))
    }

    suspend fun removeContact(contactId: String) {
        requestJson("DELETE", "/api/contacts/$contactId")
    }

    suspend fun getCalls(): List<CallDTO> {
        val raw = requestJson("GET", "/api/calls")
        val arr = JSONObject(raw).getJSONArray("calls").toString()
        val type = object : TypeToken<List<CallDTO>>() {}.type
        return gson.fromJson(arr, type)
    }

    suspend fun getIceServers(): List<IceServerConfig> {
        val raw = requestJson("GET", "/api/ice-config")
        val arr = JSONObject(raw).getJSONArray("iceServers").toString()
        val type = object : TypeToken<List<IceServerConfig>>() {}.type
        return gson.fromJson(arr, type)
    }

    suspend fun getStatuses(): Pair<List<StatusItemDTO>, List<ContactStatusGroupDTO>> {
        val raw = requestJson("GET", "/api/statuses")
        val obj = JSONObject(raw)
        val myType = object : TypeToken<List<StatusItemDTO>>() {}.type
        val contactType = object : TypeToken<List<ContactStatusGroupDTO>>() {}.type
        val myList: List<StatusItemDTO> = gson.fromJson(obj.getJSONArray("myStatuses").toString(), myType)
        val contactList: List<ContactStatusGroupDTO> =
            gson.fromJson(obj.getJSONArray("contactStatuses").toString(), contactType)
        return myList to contactList
    }

    suspend fun postTextStatus(content: String, backgroundColor: String, isEncrypted: Boolean): StatusItemDTO {
        val raw = requestJson(
            "POST",
            "/api/statuses",
            mapOf(
                "type" to "text",
                "content" to content,
                "backgroundColor" to backgroundColor,
                "isEncrypted" to isEncrypted
            )
        )
        return gson.fromJson(JSONObject(raw).getJSONObject("status").toString(), StatusItemDTO::class.java)
    }

    suspend fun markStatusViewed(statusId: String) {
        requestJson("POST", "/api/statuses/$statusId")
    }

    suspend fun deleteStatus(statusId: String) {
        requestJson("DELETE", "/api/statuses/$statusId")
    }

    suspend fun uploadBytes(
        bytes: ByteArray,
        filename: String,
        mimeType: String,
        purpose: String
    ): AttachmentDTO = withContext(Dispatchers.IO) {
        val mpBody = MultipartBody.Builder()
            .setType(MultipartBody.FORM)
            .addFormDataPart("purpose", purpose)
            .addFormDataPart("file", filename, bytes.toRequestBody(mimeType.toMediaType()))
            .build()

        val req = Request.Builder()
            .url("${sessionStore.apiBaseUrl}/api/upload")
            .post(mpBody)
            .apply {
                sessionStore.accessToken?.let { header("Authorization", "Bearer $it") }
            }
            .build()

        http.newCall(req).execute().use { resp ->
            val raw = resp.body?.string().orEmpty()
            if (!resp.isSuccessful) throw IOException("Upload failed (${resp.code})")
            val att = JSONObject(raw).getJSONObject("attachment").toString()
            gson.fromJson(att, AttachmentDTO::class.java)
        }
    }
}
