package app.geochat.nativeapp.data

data class PrivacySettings(
    val discoverableByPhone: Boolean = true,
    val showLastSeen: String = "everyone",
    val showProfilePhoto: String = "everyone",
    val showAbout: String = "everyone",
    val showStatus: String = "everyone",
    val readReceipts: Boolean = true,
    val e2eeEnabled: Boolean = true
)

data class UserDTO(
    val id: String,
    val fullName: String,
    val username: String,
    val phoneNumber: String,
    val countryCode: String,
    val profilePicture: String? = null,
    val about: String = "",
    val isVerified: Boolean = true,
    val e2eePublicKey: String? = null,
    val privacySettings: PrivacySettings = PrivacySettings(),
    val lastSeen: String? = null,
    val isOnline: Boolean? = false,
    val createdAt: String = ""
)

data class PublicUserDTO(
    val id: String,
    val fullName: String,
    val username: String,
    val phoneNumber: String? = null,
    val profilePicture: String? = null,
    val about: String = "",
    val e2eePublicKey: String? = null,
    val lastSeen: String? = null,
    val isOnline: Boolean? = false
)

data class ContactDTO(
    val id: String,
    val ownerId: String,
    val contactUserId: String,
    val customName: String,
    val isBlocked: Boolean = false,
    val user: PublicUserDTO,
    val createdAt: String = ""
)

data class AttachmentDTO(
    val id: String,
    val url: String,
    val name: String,
    val mimeType: String,
    val size: Long,
    val kind: String
)

data class EncryptionMetaDTO(
    val iv: String,
    val senderPublicKey: String,
    val recipientPublicKey: String? = null,
    val version: String = "ecdh-p256-aes256gcm"
)

data class MessageReplyPreviewDTO(
    val id: String,
    val senderId: String,
    val senderName: String,
    val content: String,
    val messageType: String
)

data class MessageDTO(
    val id: String,
    val conversationId: String,
    val senderId: String,
    val sender: PublicUserDTO? = null,
    val messageType: String = "text",
    val content: String = "",
    val isEncrypted: Boolean = false,
    val encryptionMeta: EncryptionMetaDTO? = null,
    val attachments: List<AttachmentDTO> = emptyList(),
    val replyTo: MessageReplyPreviewDTO? = null,
    val deliveryStatus: String = "sent",
    val deliveredTo: List<String> = emptyList(),
    val readBy: List<String> = emptyList(),
    val isDeleted: Boolean = false,
    val createdAt: String = ""
)

data class ConversationDTO(
    val id: String,
    val type: String = "private",
    val participants: List<PublicUserDTO> = emptyList(),
    val groupId: String? = null,
    val groupName: String? = null,
    val groupImage: String? = null,
    val groupDescription: String? = null,
    val admins: List<String>? = null,
    val lastMessage: MessageDTO? = null,
    val unreadCount: Int = 0,
    val updatedAt: String = "",
    val createdAt: String = ""
)

data class CallDTO(
    val id: String,
    val callerId: String,
    val caller: PublicUserDTO? = null,
    val participants: List<PublicUserDTO> = emptyList(),
    val conversationId: String? = null,
    val callType: String = "audio",
    val callMode: String = "private",
    val roomId: String = "",
    val startedAt: String = "",
    val answeredAt: String? = null,
    val endedAt: String? = null,
    val duration: Int = 0,
    val status: String = "ended"
)

data class StatusViewerDTO(
    val user: PublicUserDTO,
    val viewedAt: String
)

data class StatusItemDTO(
    val id: String,
    val userId: String,
    val type: String = "text",
    val content: String = "",
    val mediaUrl: String? = null,
    val backgroundColor: String = "#075E54",
    val isEncrypted: Boolean = true,
    val viewers: List<StatusViewerDTO> = emptyList(),
    val viewCount: Int = 0,
    val viewedByMe: Boolean = false,
    val expiresAt: String = "",
    val createdAt: String = ""
)

data class ContactStatusGroupDTO(
    val user: PublicUserDTO,
    val statuses: List<StatusItemDTO> = emptyList(),
    val hasUnviewed: Boolean = false,
    val latestAt: String = ""
)

data class IceServerConfig(
    val urls: List<String> = emptyList(),
    val username: String? = null,
    val credential: String? = null
)

data class AuthVerifyResult(
    val status: String,
    val user: UserDTO? = null,
    val accessToken: String? = null,
    val registrationToken: String? = null,
    val phoneNumber: String? = null,
    val countryCode: String? = null
)
