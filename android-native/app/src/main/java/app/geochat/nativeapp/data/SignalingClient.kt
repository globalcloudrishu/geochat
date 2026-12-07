package app.geochat.nativeapp.data

import com.google.gson.Gson
import io.socket.client.Ack
import io.socket.client.IO
import io.socket.client.Socket
import org.json.JSONArray
import org.json.JSONObject

class SignalingClient(
    private val sessionStore: SessionStore
) {
    private val gson = Gson()
    private var socket: Socket? = null

    interface Listener {
        fun onConnected()
        fun onMessageNew(message: MessageDTO)
        fun onMessageStatusUpdate(conversationId: String, deliveryStatus: String, readerId: String?, recipientId: String?, messageIds: List<String>?)
        fun onMessageDeleted(conversationId: String, messageId: String)
        fun onTypingUpdate(conversationId: String, userId: String, fullName: String, isTyping: Boolean)
        fun onPresenceUpdate(userId: String, isOnline: Boolean, lastSeen: String?)
        fun onConversationUpdated()
        fun onCallIncoming(callId: String, roomId: String, conversationId: String?, callType: String, caller: PublicUserDTO?)
        fun onCallAccepted(callId: String)
        fun onCallRejected(callId: String, reason: String)
        fun onCallCancelled(callId: String)
        fun onCallEnded(callId: String)
        fun onCallOffer(callId: String, fromUserId: String, sdpType: String, sdp: String)
        fun onCallAnswer(callId: String, fromUserId: String, sdpType: String, sdp: String)
        fun onCallIceCandidate(callId: String, candidate: String, sdpMid: String?, sdpMLineIndex: Int)
        fun onCallMediaState(callId: String, audioMuted: Boolean?, videoMuted: Boolean?)
    }

    fun connect(socketToken: String, listener: Listener) {
        disconnect()
        val opts = IO.Options.builder()
            .setAuth(mapOf("token" to socketToken))
            .setTransports(arrayOf("websocket", "polling"))
            .setReconnection(true)
            .build()

        val s = IO.socket(sessionStore.signalingBaseUrl, opts)

        s.on(Socket.EVENT_CONNECT) { listener.onConnected() }

        s.on("message:new") { args ->
            (args.firstOrNull() as? JSONObject)?.let { json ->
                val msg = gson.fromJson(json.toString(), MessageDTO::class.java)
                listener.onMessageNew(msg)
            }
        }

        s.on("message:status_update") { args ->
            (args.firstOrNull() as? JSONObject)?.let { json ->
                val ids = json.optJSONArray("messageIds")?.let { arr ->
                    (0 until arr.length()).map { arr.getString(it) }
                }
                listener.onMessageStatusUpdate(
                    conversationId = json.getString("conversationId"),
                    deliveryStatus = json.getString("deliveryStatus"),
                    readerId = json.optString("readerId").takeIf { it.isNotBlank() },
                    recipientId = json.optString("recipientId").takeIf { it.isNotBlank() },
                    messageIds = ids
                )
            }
        }

        s.on("message:deleted") { args ->
            (args.firstOrNull() as? JSONObject)?.let { json ->
                listener.onMessageDeleted(json.getString("conversationId"), json.getString("messageId"))
            }
        }

        s.on("typing:update") { args ->
            (args.firstOrNull() as? JSONObject)?.let { json ->
                listener.onTypingUpdate(
                    json.getString("conversationId"),
                    json.getString("userId"),
                    json.optString("fullName"),
                    json.optBoolean("isTyping")
                )
            }
        }

        s.on("presence:update") { args ->
            (args.firstOrNull() as? JSONObject)?.let { json ->
                listener.onPresenceUpdate(
                    json.getString("userId"),
                    json.optBoolean("isOnline"),
                    json.optString("lastSeen").takeIf { it.isNotBlank() }
                )
            }
        }

        s.on("conversation:updated") { listener.onConversationUpdated() }

        s.on("call:incoming") { args ->
            (args.firstOrNull() as? JSONObject)?.let { json ->
                val caller = json.optJSONObject("caller")?.let {
                    gson.fromJson(it.toString(), PublicUserDTO::class.java)
                }
                listener.onCallIncoming(
                    callId = json.getString("callId"),
                    roomId = json.optString("roomId"),
                    conversationId = json.optString("conversationId").takeIf { it.isNotBlank() },
                    callType = json.optString("callType", "audio"),
                    caller = caller
                )
            }
        }

        s.on("call:accepted") { args ->
            (args.firstOrNull() as? JSONObject)?.let { listener.onCallAccepted(it.getString("callId")) }
        }
        s.on("call:rejected") { args ->
            (args.firstOrNull() as? JSONObject)?.let {
                listener.onCallRejected(it.getString("callId"), it.optString("reason", "declined"))
            }
        }
        s.on("call:cancelled") { args ->
            (args.firstOrNull() as? JSONObject)?.let { listener.onCallCancelled(it.getString("callId")) }
        }
        s.on("call:ended") { args ->
            (args.firstOrNull() as? JSONObject)?.let { listener.onCallEnded(it.getString("callId")) }
        }

        s.on("call:offer") { args ->
            (args.firstOrNull() as? JSONObject)?.let { json ->
                val sdp = json.getJSONObject("sdp")
                listener.onCallOffer(
                    json.getString("callId"),
                    json.optString("fromUserId"),
                    sdp.getString("type"),
                    sdp.getString("sdp")
                )
            }
        }

        s.on("call:answer") { args ->
            (args.firstOrNull() as? JSONObject)?.let { json ->
                val sdp = json.getJSONObject("sdp")
                listener.onCallAnswer(
                    json.getString("callId"),
                    json.optString("fromUserId"),
                    sdp.getString("type"),
                    sdp.getString("sdp")
                )
            }
        }

        s.on("call:ice_candidate") { args ->
            (args.firstOrNull() as? JSONObject)?.let { json ->
                val c = json.getJSONObject("candidate")
                listener.onCallIceCandidate(
                    json.getString("callId"),
                    c.getString("candidate"),
                    c.optString("sdpMid").takeIf { it.isNotBlank() },
                    c.optInt("sdpMLineIndex", 0)
                )
            }
        }

        s.on("call:media_state") { args ->
            (args.firstOrNull() as? JSONObject)?.let { json ->
                listener.onCallMediaState(
                    json.getString("callId"),
                    if (json.has("audioMuted")) json.getBoolean("audioMuted") else null,
                    if (json.has("videoMuted")) json.getBoolean("videoMuted") else null
                )
            }
        }

        socket = s
        s.connect()
    }

    fun joinConversation(conversationId: String) {
        socket?.emit("conversation:join", conversationId)
    }

    fun sendMessage(
        conversationId: String,
        content: String,
        isEncrypted: Boolean,
        encryptionMeta: EncryptionMetaDTO?,
        replyToId: String?,
        onAck: (Boolean, MessageDTO?, String?) -> Unit
    ) {
        val payload = JSONObject().apply {
            put("conversationId", conversationId)
            put("content", content)
            put("isEncrypted", isEncrypted)
            if (encryptionMeta != null) {
                put("encryptionMeta", JSONObject(gson.toJson(encryptionMeta)))
            }
            if (!replyToId.isNullOrBlank()) put("replyToId", replyToId)
        }
        socket?.emit("message:send", payload, Ack { args ->
            val ackObj = args.firstOrNull() as? JSONObject
            val ok = ackObj?.optBoolean("ok") == true
            val msg = ackObj?.optJSONObject("message")?.let {
                gson.fromJson(it.toString(), MessageDTO::class.java)
            }
            onAck(ok, msg, ackObj?.optString("error"))
        })
    }

    fun markRead(conversationId: String, messageIds: List<String>? = null) {
        val payload = JSONObject().apply {
            put("conversationId", conversationId)
            if (messageIds != null) put("messageIds", JSONArray(messageIds))
        }
        socket?.emit("message:read", payload)
    }

    fun deleteMessage(conversationId: String, messageId: String) {
        socket?.emit("message:delete", JSONObject().put("conversationId", conversationId).put("messageId", messageId))
    }

    fun emitTyping(conversationId: String, isTyping: Boolean) {
        socket?.emit(if (isTyping) "typing:start" else "typing:stop", conversationId)
    }

    fun initiateCall(
        targetUserId: String,
        callType: String,
        conversationId: String?,
        onResult: (ok: Boolean, callId: String?, roomId: String?, error: String?) -> Unit
    ) {
        val payload = JSONObject().apply {
            put("targetUserId", targetUserId)
            put("callType", callType)
            if (!conversationId.isNullOrBlank()) put("conversationId", conversationId)
        }
        socket?.emit("call:initiate", payload, Ack { args ->
            val ackObj = args.firstOrNull() as? JSONObject
            val ok = ackObj?.optBoolean("ok") == true
            onResult(
                ok,
                ackObj?.optString("callId")?.takeIf { it.isNotBlank() },
                ackObj?.optString("roomId")?.takeIf { it.isNotBlank() },
                ackObj?.optString("error")?.takeIf { it.isNotBlank() }
            )
        })
    }

    fun acceptCall(callId: String) = socket?.emit("call:accept", JSONObject().put("callId", callId))
    fun rejectCall(callId: String) = socket?.emit("call:reject", JSONObject().put("callId", callId))
    fun cancelCall(callId: String) = socket?.emit("call:cancel", JSONObject().put("callId", callId))
    fun endCall(callId: String) = socket?.emit("call:end", JSONObject().put("callId", callId))

    fun sendOffer(callId: String, targetUserId: String, type: String, sdp: String) {
        socket?.emit(
            "call:offer",
            JSONObject()
                .put("callId", callId)
                .put("targetUserId", targetUserId)
                .put("sdp", JSONObject().put("type", type).put("sdp", sdp))
        )
    }

    fun sendAnswer(callId: String, targetUserId: String, type: String, sdp: String) {
        socket?.emit(
            "call:answer",
            JSONObject()
                .put("callId", callId)
                .put("targetUserId", targetUserId)
                .put("sdp", JSONObject().put("type", type).put("sdp", sdp))
        )
    }

    fun sendIceCandidate(callId: String, targetUserId: String, candidate: String, sdpMid: String?, sdpMLineIndex: Int) {
        socket?.emit(
            "call:ice_candidate",
            JSONObject()
                .put("callId", callId)
                .put("targetUserId", targetUserId)
                .put(
                    "candidate",
                    JSONObject()
                        .put("candidate", candidate)
                        .put("sdpMid", sdpMid ?: "")
                        .put("sdpMLineIndex", sdpMLineIndex)
                )
        )
    }

    fun sendMediaState(callId: String, targetUserId: String, audioMuted: Boolean, videoMuted: Boolean) {
        socket?.emit(
            "call:media_state",
            JSONObject()
                .put("callId", callId)
                .put("targetUserId", targetUserId)
                .put("audioMuted", audioMuted)
                .put("videoMuted", videoMuted)
        )
    }

    fun disconnect() {
        socket?.disconnect()
        socket = null
    }
}
