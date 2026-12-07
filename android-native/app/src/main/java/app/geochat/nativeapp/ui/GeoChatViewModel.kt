package app.geochat.nativeapp.ui

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import app.geochat.nativeapp.crypto.E2EECrypto
import app.geochat.nativeapp.crypto.NativeE2EEKeypair
import app.geochat.nativeapp.data.*
import app.geochat.nativeapp.notifications.NotificationHelper
import app.geochat.nativeapp.rtc.WebRtcCallManager
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import org.webrtc.PeerConnection
import org.webrtc.VideoTrack

enum class AuthStep { PHONE, OTP, PROFILE }
enum class MainTab { CHATS, STATUS, CALLS, CONTACTS, SETTINGS }
enum class CallPhase { IDLE, OUTGOING, INCOMING, CONNECTING, ACTIVE }

data class CallUiState(
    val phase: CallPhase = CallPhase.IDLE,
    val callId: String? = null,
    val callType: String = "audio",
    val peer: PublicUserDTO? = null,
    val audioMuted: Boolean = false,
    val videoMuted: Boolean = false,
    val speakerOn: Boolean = false,
    val durationSec: Int = 0
)

data class GeoChatUiState(
    val checkingSession: Boolean = true,
    val currentUser: UserDTO? = null,
    val authStep: AuthStep = AuthStep.PHONE,
    val pendingPhone: String = "",
    val pendingCountry: String = "IN",
    val pendingRegToken: String = "",
    val authLoading: Boolean = false,
    val authError: String? = null,

    val activeTab: MainTab = MainTab.CHATS,
    val conversations: List<ConversationDTO> = emptyList(),
    val activeConversationId: String? = null,
    val messagesByConv: Map<String, List<MessageDTO>> = emptyMap(),
    val decryptedTexts: Map<String, String> = emptyMap(),
    val typingByConv: Map<String, String> = emptyMap(),

    val contacts: List<ContactDTO> = emptyList(),
    val discoverResults: List<PublicUserDTO> = emptyList(),
    val calls: List<CallDTO> = emptyList(),
    val myStatuses: List<StatusItemDTO> = emptyList(),
    val contactStatuses: List<ContactStatusGroupDTO> = emptyList(),

    val callUi: CallUiState = CallUiState(),
    val localVideoTrack: VideoTrack? = null,
    val remoteVideoTrack: VideoTrack? = null,

    val e2eeFingerprint: String = "",
    val toastMessage: String? = null
)

class GeoChatViewModel(application: Application) : AndroidViewModel(application) {
    val sessionStore = SessionStore(application)
    private val api = GeoChatApi(sessionStore)
    private val signaling = SignalingClient(sessionStore)
    val rtcManager = WebRtcCallManager(application)

    private val _state = MutableStateFlow(GeoChatUiState())
    val state: StateFlow<GeoChatUiState> = _state.asStateFlow()

    private var e2eeKeys: NativeE2EEKeypair? = null
    private var callTimerJob: Job? = null

    init {
        wireRtcCallbacks()
        restoreSession()
    }

    private fun wireRtcCallbacks() {
        rtcManager.onLocalVideoTrack = { track -> _state.update { it.copy(localVideoTrack = track) } }
        rtcManager.onRemoteVideoTrack = { track -> _state.update { it.copy(remoteVideoTrack = track) } }
        rtcManager.onLocalIceCandidate = { cand ->
            val call = _state.value.callUi
            val targetId = call.peer?.id
            val callId = call.callId
            if (callId != null && targetId != null) {
                signaling.sendIceCandidate(callId, targetId, cand.sdp, cand.sdpMid, cand.sdpMLineIndex)
            }
        }
        rtcManager.onConnectionStateChange = { newState ->
            if (newState == PeerConnection.PeerConnectionState.CONNECTED) {
                startCallTimer()
                _state.update { it.copy(callUi = it.callUi.copy(phase = CallPhase.ACTIVE)) }
            }
        }
    }

    fun restoreSession() {
        viewModelScope.launch {
            _state.update { it.copy(checkingSession = true) }
            if (sessionStore.accessToken.isNullOrBlank()) {
                _state.update { it.copy(checkingSession = false, currentUser = null) }
                return@launch
            }
            runCatching { api.getMe() }
                .onSuccess { user -> onSignedIn(user) }
                .onFailure {
                    sessionStore.clearSession()
                    _state.update { it.copy(checkingSession = false, currentUser = null) }
                }
        }
    }

    fun updateServerUrls(apiUrl: String, signalingUrl: String) {
        sessionStore.apiBaseUrl = apiUrl
        sessionStore.signalingBaseUrl = signalingUrl
        showToast("Server endpoints saved")
    }

    fun requestOtp(phone: String, countryCode: String) {
        viewModelScope.launch {
            _state.update { it.copy(authLoading = true, authError = null) }
            runCatching { api.requestOtp(phone, countryCode) }
                .onSuccess { (normalized, _) ->
                    _state.update {
                        it.copy(
                            authLoading = false,
                            authStep = AuthStep.OTP,
                            pendingPhone = normalized,
                            pendingCountry = countryCode
                        )
                    }
                }
                .onFailure { err ->
                    _state.update { it.copy(authLoading = false, authError = err.message) }
                }
        }
    }

    fun verifyOtp(code: String) {
        viewModelScope.launch {
            val st = _state.value
            _state.update { it.copy(authLoading = true, authError = null) }
            runCatching { api.verifyOtp(st.pendingPhone, st.pendingCountry, code) }
                .onSuccess { res ->
                    if (res.status == "authenticated" && res.user != null) {
                        res.accessToken?.let { sessionStore.accessToken = it }
                        onSignedIn(res.user)
                    } else if (!res.registrationToken.isNullOrBlank()) {
                        _state.update {
                            it.copy(
                                authLoading = false,
                                authStep = AuthStep.PROFILE,
                                pendingRegToken = res.registrationToken
                            )
                        }
                    }
                }
                .onFailure { err ->
                    _state.update { it.copy(authLoading = false, authError = err.message) }
                }
        }
    }

    fun completeRegistration(fullName: String, username: String, about: String) {
        viewModelScope.launch {
            _state.update { it.copy(authLoading = true, authError = null) }
            runCatching {
                api.register(_state.value.pendingRegToken, fullName, username, about)
            }.onSuccess { (user, token) ->
                token?.let { sessionStore.accessToken = it }
                onSignedIn(user)
            }.onFailure { err ->
                _state.update { it.copy(authLoading = false, authError = err.message) }
            }
        }
    }

    fun backToPhoneStep() {
        _state.update { it.copy(authStep = AuthStep.PHONE, authError = null) }
    }

    private suspend fun onSignedIn(user: UserDTO) {
        val keys = E2EECrypto.getOrCreateKeys(sessionStore, user.id)
        e2eeKeys = keys

        var latestUser = user
        if (user.e2eePublicKey != keys.publicKeyString) {
            runCatching { api.updateMe(mapOf("e2eePublicKey" to keys.publicKeyString)) }
                .onSuccess { latestUser = it }
        }

        _state.update {
            it.copy(
                checkingSession = false,
                authLoading = false,
                currentUser = latestUser,
                e2eeFingerprint = keys.fingerprint
            )
        }

        refreshAll()
        connectSocket()
    }

    private fun connectSocket() {
        viewModelScope.launch {
            val socketToken = runCatching { api.fetchSocketToken() }.getOrNull() ?: return@launch
            signaling.connect(socketToken, object : SignalingClient.Listener {
                override fun onConnected() {}

                override fun onMessageNew(message: MessageDTO) {
                    val selfId = _state.value.currentUser?.id
                    val keys = e2eeKeys
                    var decText: String? = null
                    if (message.isEncrypted && !message.isDeleted && message.encryptionMeta != null && keys != null) {
                        val otherPub = if (message.senderId == selfId) {
                            message.encryptionMeta.recipientPublicKey
                        } else {
                            message.encryptionMeta.senderPublicKey
                        }
                        if (!otherPub.isNullOrBlank()) {
                            decText = E2EECrypto.decrypt(message.content, message.encryptionMeta.iv, keys, otherPub)
                        }
                    }

                    _state.update { st ->
                        val existing = st.messagesByConv[message.conversationId].orEmpty()
                        val updatedList = if (existing.any { it.id == message.id }) existing else existing + message
                        val nextDec = if (decText != null) st.decryptedTexts + (message.id to decText) else st.decryptedTexts
                        st.copy(
                            messagesByConv = st.messagesByConv + (message.conversationId to updatedList),
                            decryptedTexts = nextDec
                        )
                    }

                    if (message.senderId != selfId) {
                        if (_state.value.activeConversationId == message.conversationId) {
                            signaling.markRead(message.conversationId, listOf(message.id))
                        } else if (sessionStore.messageNotificationsEnabled) {
                            val senderName = message.sender?.fullName ?: "GeoChat"
                            val body = if (sessionStore.showNotificationPreview) {
                                decText ?: message.content.ifBlank { "Attachment" }
                            } else {
                                "New encrypted message"
                            }
                            NotificationHelper.showMessageNotification(
                                getApplication(),
                                senderName,
                                body,
                                message.conversationId
                            )
                        }
                    }
                    refreshConversationsOnly()
                }

                override fun onMessageStatusUpdate(
                    conversationId: String,
                    deliveryStatus: String,
                    readerId: String?,
                    recipientId: String?,
                    messageIds: List<String>?
                ) {
                    val selfId = _state.value.currentUser?.id ?: return
                    val targets = messageIds?.toSet()
                    _state.update { st ->
                        val list = st.messagesByConv[conversationId] ?: return@update st
                        val updated = list.map { m ->
                            if (targets != null && m.id !in targets) return@map m
                            when {
                                deliveryStatus == "delivered" && recipientId != null ->
                                    m.copy(
                                        deliveryStatus = if (m.deliveryStatus == "read") "read" else "delivered",
                                        deliveredTo = (m.deliveredTo + recipientId).distinct()
                                    )
                                deliveryStatus == "read" && readerId != null && readerId != selfId ->
                                    m.copy(
                                        deliveryStatus = "read",
                                        readBy = (m.readBy + readerId).distinct()
                                    )
                                else -> m
                            }
                        }
                        st.copy(messagesByConv = st.messagesByConv + (conversationId to updated))
                    }
                }

                override fun onMessageDeleted(conversationId: String, messageId: String) {
                    _state.update { st ->
                        val list = st.messagesByConv[conversationId] ?: return@update st
                        val updated = list.map {
                            if (it.id == messageId) it.copy(isDeleted = true, content = "This message was deleted") else it
                        }
                        st.copy(messagesByConv = st.messagesByConv + (conversationId to updated))
                    }
                }

                override fun onTypingUpdate(conversationId: String, userId: String, fullName: String, isTyping: Boolean) {
                    _state.update { st ->
                        val map = st.typingByConv.toMutableMap()
                        if (isTyping) map[conversationId] = "$fullName typing…" else map.remove(conversationId)
                        st.copy(typingByConv = map)
                    }
                }

                override fun onPresenceUpdate(userId: String, isOnline: Boolean, lastSeen: String?) {
                    _state.update { st ->
                        val updatedConvs = st.conversations.map { conv ->
                            conv.copy(participants = conv.participants.map { p ->
                                if (p.id == userId) p.copy(isOnline = isOnline, lastSeen = lastSeen ?: p.lastSeen) else p
                            })
                        }
                        val updatedContacts = st.contacts.map { c ->
                            if (c.contactUserId == userId) {
                                c.copy(user = c.user.copy(isOnline = isOnline, lastSeen = lastSeen ?: c.user.lastSeen))
                            } else c
                        }
                        st.copy(conversations = updatedConvs, contacts = updatedContacts)
                    }
                }

                override fun onConversationUpdated() {
                    refreshConversationsOnly()
                }

                override fun onCallIncoming(callId: String, roomId: String, conversationId: String?, callType: String, caller: PublicUserDTO?) {
                    if (sessionStore.callNotificationsEnabled) {
                        NotificationHelper.showIncomingCallNotification(
                            getApplication(),
                            caller?.fullName ?: "GeoChat Caller",
                            callType,
                            callId
                        )
                    }
                    _state.update {
                        it.copy(
                            callUi = CallUiState(
                                phase = CallPhase.INCOMING,
                                callId = callId,
                                callType = callType,
                                peer = caller,
                                speakerOn = callType == "video"
                            )
                        )
                    }
                }

                override fun onCallAccepted(callId: String) {
                    viewModelScope.launch {
                        val call = _state.value.callUi
                        if (call.callId != callId) return@launch
                        _state.update { it.copy(callUi = it.callUi.copy(phase = CallPhase.CONNECTING)) }
                        val ice = runCatching { api.getIceServers() }.getOrDefault(emptyList())
                        rtcManager.createPeerConnection(ice)
                        rtcManager.createOffer { sdp ->
                            call.peer?.id?.let { pid ->
                                signaling.sendOffer(callId, pid, sdp.type.canonicalForm(), sdp.description)
                            }
                        }
                    }
                }

                override fun onCallRejected(callId: String, reason: String) {
                    cleanupCall("Call declined")
                }

                override fun onCallCancelled(callId: String) {
                    cleanupCall("Call cancelled")
                }

                override fun onCallEnded(callId: String) {
                    cleanupCall(null)
                }

                override fun onCallOffer(callId: String, fromUserId: String, sdpType: String, sdp: String) {
                    viewModelScope.launch {
                        val ice = runCatching { api.getIceServers() }.getOrDefault(emptyList())
                        rtcManager.createPeerConnection(ice)
                        rtcManager.handleRemoteOffer(sdpType, sdp) { answer ->
                            signaling.sendAnswer(callId, fromUserId, answer.type.canonicalForm(), answer.description)
                        }
                    }
                }

                override fun onCallAnswer(callId: String, fromUserId: String, sdpType: String, sdp: String) {
                    rtcManager.handleRemoteAnswer(sdpType, sdp)
                }

                override fun onCallIceCandidate(callId: String, candidate: String, sdpMid: String?, sdpMLineIndex: Int) {
                    rtcManager.addRemoteIceCandidate(candidate, sdpMid, sdpMLineIndex)
                }

                override fun onCallMediaState(callId: String, audioMuted: Boolean?, videoMuted: Boolean?) {}
            })
        }
    }

    fun selectTab(tab: MainTab) {
        _state.update { it.copy(activeTab = tab) }
        if (tab == MainTab.STATUS) refreshStatuses()
        if (tab == MainTab.CALLS) refreshCalls()
    }

    fun refreshAll() {
        refreshConversationsOnly()
        refreshContacts()
        refreshCalls()
        refreshStatuses()
    }

    private fun refreshConversationsOnly() {
        viewModelScope.launch {
            runCatching { api.getConversations() }.onSuccess { list ->
                val dec = decryptList(list.mapNotNull { it.lastMessage })
                _state.update { it.copy(conversations = list, decryptedTexts = it.decryptedTexts + dec) }
            }
        }
    }

    fun refreshContacts() {
        viewModelScope.launch {
            runCatching { api.getContacts(true) }.onSuccess { list ->
                _state.update { it.copy(contacts = list) }
            }
        }
    }

    fun refreshCalls() {
        viewModelScope.launch {
            runCatching { api.getCalls() }.onSuccess { list ->
                _state.update { it.copy(calls = list) }
            }
        }
    }

    fun refreshStatuses() {
        viewModelScope.launch {
            runCatching { api.getStatuses() }.onSuccess { (mine, contacts) ->
                _state.update { it.copy(myStatuses = mine, contactStatuses = contacts) }
            }
        }
    }

    fun openConversation(conversationId: String) {
        _state.update {
            it.copy(
                activeConversationId = conversationId,
                conversations = it.conversations.map { c -> if (c.id == conversationId) c.copy(unreadCount = 0) else c }
            )
        }
        signaling.joinConversation(conversationId)
        signaling.markRead(conversationId)

        viewModelScope.launch {
            runCatching { api.getMessages(conversationId) }.onSuccess { msgs ->
                val dec = decryptList(msgs)
                _state.update {
                    it.copy(
                        messagesByConv = it.messagesByConv + (conversationId to msgs),
                        decryptedTexts = it.decryptedTexts + dec
                    )
                }
            }
        }
    }

    fun closeConversation() {
        _state.update { it.copy(activeConversationId = null) }
    }

    private fun decryptList(messages: List<MessageDTO>): Map<String, String> {
        val keys = e2eeKeys ?: return emptyMap()
        val selfId = _state.value.currentUser?.id ?: return emptyMap()
        val out = mutableMapOf<String, String>()
        for (m in messages) {
            if (m.isEncrypted && !m.isDeleted && m.encryptionMeta != null) {
                val otherPub = if (m.senderId == selfId) m.encryptionMeta.recipientPublicKey else m.encryptionMeta.senderPublicKey
                if (!otherPub.isNullOrBlank()) {
                    out[m.id] = E2EECrypto.decrypt(m.content, m.encryptionMeta.iv, keys, otherPub)
                }
            }
        }
        return out
    }

    fun sendMessage(conversationId: String, text: String, replyToId: String? = null) {
        val trimmed = text.trim()
        if (trimmed.isBlank()) return
        val self = _state.value.currentUser ?: return
        val conv = _state.value.conversations.firstOrNull { it.id == conversationId }
        val peer = if (conv?.type == "private") conv.participants.firstOrNull { it.id != self.id } else null
        val keys = e2eeKeys

        var wireContent = trimmed
        var isEncrypted = false
        var meta: EncryptionMetaDTO? = null

        if (conv?.type == "private" && self.privacySettings.e2eeEnabled && keys != null && !peer?.e2eePublicKey.isNullOrBlank()) {
            val enc = E2EECrypto.encrypt(trimmed, keys, peer!!.e2eePublicKey!!)
            wireContent = enc.ciphertext
            isEncrypted = true
            meta = EncryptionMetaDTO(
                iv = enc.iv,
                senderPublicKey = enc.senderPublicKey,
                recipientPublicKey = enc.recipientPublicKey,
                version = enc.version
            )
        }

        signaling.sendMessage(conversationId, wireContent, isEncrypted, meta, replyToId) { ok, msg, err ->
            if (ok && msg != null) {
                _state.update { st ->
                    val existing = st.messagesByConv[conversationId].orEmpty()
                    val nextMsgs = if (existing.any { it.id == msg.id }) existing else existing + msg
                    val nextDec = if (isEncrypted) st.decryptedTexts + (msg.id to trimmed) else st.decryptedTexts
                    st.copy(
                        messagesByConv = st.messagesByConv + (conversationId to nextMsgs),
                        decryptedTexts = nextDec
                    )
                }
                refreshConversationsOnly()
            } else if (!err.isNullOrBlank()) {
                showToast(err)
            }
        }
    }

    fun startChatWithUser(userId: String) {
        viewModelScope.launch {
            runCatching { api.createOrGetPrivateConversation(userId) }.onSuccess { conv ->
                refreshConversationsOnly()
                _state.update { it.copy(activeTab = MainTab.CHATS) }
                openConversation(conv.id)
            }
        }
    }

    fun discoverUsers(query: String) {
        viewModelScope.launch {
            if (query.trim().length < 3) {
                _state.update { it.copy(discoverResults = emptyList()) }
                return@launch
            }
            runCatching { api.discoverUsers(query.trim()) }.onSuccess { users ->
                _state.update { it.copy(discoverResults = users) }
            }
        }
    }

    fun addContact(user: PublicUserDTO, customName: String) {
        viewModelScope.launch {
            runCatching { api.addContact(user.id, customName.ifBlank { user.fullName }) }
                .onSuccess {
                    refreshContacts()
                    _state.update { it.copy(discoverResults = emptyList()) }
                    showToast("Contact saved")
                }
                .onFailure { showToast(it.message ?: "Failed to save contact") }
        }
    }

    fun toggleBlockContact(contact: ContactDTO) {
        viewModelScope.launch {
            runCatching { api.setContactBlocked(contact.id, !contact.isBlocked) }.onSuccess {
                refreshContacts()
            }
        }
    }

    fun removeContact(contactId: String) {
        viewModelScope.launch {
            runCatching { api.removeContact(contactId) }.onSuccess { refreshContacts() }
        }
    }

    fun postTextStatus(text: String, bgHex: String) {
        viewModelScope.launch {
            val e2ee = _state.value.currentUser?.privacySettings?.e2eeEnabled ?: true
            runCatching { api.postTextStatus(text.trim(), bgHex, e2ee) }
                .onSuccess {
                    refreshStatuses()
                    showToast("Status posted")
                }
                .onFailure { showToast(it.message ?: "Failed to post status") }
        }
    }

    fun markStatusViewed(statusId: String) {
        viewModelScope.launch { runCatching { api.markStatusViewed(statusId) } }
    }

    fun deleteStatus(statusId: String) {
        viewModelScope.launch {
            runCatching { api.deleteStatus(statusId) }.onSuccess { refreshStatuses() }
        }
    }

    fun startPrivateCall(peer: PublicUserDTO, callType: String, conversationId: String? = null) {
        rtcManager.startLocalMedia(enableVideo = callType == "video")
        _state.update {
            it.copy(
                callUi = CallUiState(
                    phase = CallPhase.OUTGOING,
                    callType = callType,
                    peer = peer,
                    speakerOn = callType == "video"
                )
            )
        }
        signaling.initiateCall(peer.id, callType, conversationId) { ok, callId, _, error ->
            if (!ok || callId == null) {
                cleanupCall(error ?: "Unable to place call")
            } else {
                _state.update { it.copy(callUi = it.callUi.copy(callId = callId)) }
            }
        }
    }

    fun acceptIncomingCall() {
        val call = _state.value.callUi
        val callId = call.callId ?: return
        NotificationHelper.cancelCallNotification(getApplication())
        rtcManager.startLocalMedia(enableVideo = call.callType == "video")
        _state.update { it.copy(callUi = it.callUi.copy(phase = CallPhase.CONNECTING)) }
        signaling.acceptCall(callId)
    }

    fun rejectIncomingCall() {
        val callId = _state.value.callUi.callId
        NotificationHelper.cancelCallNotification(getApplication())
        if (callId != null) signaling.rejectCall(callId)
        cleanupCall(null)
    }

    fun endOrCancelCall() {
        val call = _state.value.callUi
        val callId = call.callId
        if (callId != null) {
            if (call.phase == CallPhase.OUTGOING) signaling.cancelCall(callId) else signaling.endCall(callId)
        }
        cleanupCall(null)
    }

    fun toggleMic() {
        val next = !_state.value.callUi.audioMuted
        rtcManager.setMicMuted(next)
        _state.update { it.copy(callUi = it.callUi.copy(audioMuted = next)) }
    }

    fun toggleVideo() {
        val next = !_state.value.callUi.videoMuted
        rtcManager.setVideoMuted(next)
        _state.update { it.copy(callUi = it.callUi.copy(videoMuted = next)) }
    }

    fun toggleSpeaker() {
        val next = !_state.value.callUi.speakerOn
        rtcManager.setSpeakerphone(next)
        _state.update { it.copy(callUi = it.callUi.copy(speakerOn = next)) }
    }

    fun switchCamera() = rtcManager.switchCamera()

    private fun startCallTimer() {
        callTimerJob?.cancel()
        callTimerJob = viewModelScope.launch {
            while (true) {
                delay(1000)
                _state.update { it.copy(callUi = it.callUi.copy(durationSec = it.callUi.durationSec + 1)) }
            }
        }
    }

    private fun cleanupCall(toast: String?) {
        callTimerJob?.cancel()
        callTimerJob = null
        NotificationHelper.cancelCallNotification(getApplication())
        rtcManager.close()
        _state.update {
            it.copy(
                callUi = CallUiState(),
                localVideoTrack = null,
                remoteVideoTrack = null,
                toastMessage = toast ?: it.toastMessage
            )
        }
        refreshCalls()
    }

    fun updateProfile(fullName: String, username: String, about: String) {
        viewModelScope.launch {
            runCatching {
                api.updateMe(
                    mapOf(
                        "fullName" to fullName.trim(),
                        "username" to username.trim().lowercase(),
                        "about" to about.trim()
                    )
                )
            }.onSuccess { updated ->
                _state.update { it.copy(currentUser = updated) }
                showToast("Profile updated")
            }.onFailure { showToast(it.message ?: "Update failed") }
        }
    }

    fun updatePrivacy(privacy: PrivacySettings) {
        viewModelScope.launch {
            runCatching {
                api.updateMe(mapOf("privacySettings" to privacy))
            }.onSuccess { updated ->
                _state.update { it.copy(currentUser = updated) }
                showToast("Privacy settings saved")
            }.onFailure { showToast(it.message ?: "Failed to save privacy") }
        }
    }

    fun rotateE2EEKeys() {
        val uid = _state.value.currentUser?.id ?: return
        viewModelScope.launch {
            val fresh = E2EECrypto.getOrCreateKeys(sessionStore, uid, forceRegenerate = true)
            e2eeKeys = fresh
            runCatching { api.updateMe(mapOf("e2eePublicKey" to fresh.publicKeyString)) }
                .onSuccess { updated ->
                    _state.update { it.copy(currentUser = updated, e2eeFingerprint = fresh.fingerprint) }
                    showToast("New device keys generated")
                }
        }
    }

    fun logout() {
        viewModelScope.launch {
            signaling.disconnect()
            api.logout()
            _state.update { GeoChatUiState(checkingSession = false) }
        }
    }

    fun showToast(msg: String?) {
        _state.update { it.copy(toastMessage = msg) }
    }

    override fun onCleared() {
        super.onCleared()
        signaling.disconnect()
        rtcManager.close()
    }
}
