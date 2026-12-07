package app.geochat.nativeapp.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.automirrored.filled.Send
import androidx.compose.material.icons.filled.Call
import androidx.compose.material.icons.filled.Done
import androidx.compose.material.icons.filled.DoneAll
import androidx.compose.material.icons.filled.Lock
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.Videocam
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import app.geochat.nativeapp.data.ConversationDTO
import app.geochat.nativeapp.data.MessageDTO
import app.geochat.nativeapp.data.PublicUserDTO
import app.geochat.nativeapp.data.UserDTO
import app.geochat.nativeapp.ui.components.SafetyCodeDialog
import app.geochat.nativeapp.ui.components.WhatsAppAvatar
import app.geochat.nativeapp.ui.theme.GeoBlueTick
import app.geochat.nativeapp.ui.theme.GeoBubbleSelf

@Composable
fun ChatsTab(
    selfUser: UserDTO,
    conversations: List<ConversationDTO>,
    decryptedTexts: Map<String, String>,
    apiBaseUrl: String,
    onOpenConversation: (String) -> Unit,
    onGoToContacts: () -> Unit
) {
    var query by remember { mutableStateOf("") }
    val filtered = remember(conversations, query, selfUser.id) {
        if (query.isBlank()) conversations
        else conversations.filter { c ->
            val label = if (c.type == "group") c.groupName.orEmpty()
            else c.participants.firstOrNull { it.id != selfUser.id }?.fullName.orEmpty()
            label.contains(query, ignoreCase = true)
        }
    }

    Column(modifier = Modifier.fillMaxSize()) {
        OutlinedTextField(
            value = query,
            onValueChange = { query = it },
            leadingIcon = { Icon(Icons.Default.Search, contentDescription = null) },
            placeholder = { Text("Search chats…") },
            singleLine = true,
            shape = RoundedCornerShape(14.dp),
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 14.dp, vertical = 10.dp)
        )

        if (filtered.isEmpty()) {
            Box(
                modifier = Modifier.fillMaxSize().padding(24.dp),
                contentAlignment = Alignment.Center
            ) {
                Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Text("No conversations yet", style = MaterialTheme.typography.titleSmall)
                    Text(
                        "Find someone by phone number or @username in Contacts.",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                    Button(onClick = onGoToContacts) { Text("Find Contacts") }
                }
            }
        } else {
            LazyColumn(modifier = Modifier.fillMaxSize()) {
                items(filtered, key = { it.id }) { conv ->
                    val isGroup = conv.type == "group"
                    val peer = if (!isGroup) conv.participants.firstOrNull { it.id != selfUser.id } else null
                    val title = if (isGroup) conv.groupName ?: "Group" else peer?.fullName ?: "Chat"
                    val avatar = if (isGroup) conv.groupImage else peer?.profilePicture
                    val last = conv.lastMessage
                    val preview = when {
                        last == null -> "No messages yet"
                        last.isDeleted -> "Message deleted"
                        last.isEncrypted -> decryptedTexts[last.id] ?: "Encrypted message"
                        else -> last.content.ifBlank { "Attachment" }
                    }

                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clickable { onOpenConversation(conv.id) }
                            .padding(horizontal = 16.dp, vertical = 12.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(12.dp)
                    ) {
                        WhatsAppAvatar(
                            imageUrl = avatar,
                            apiBaseUrl = apiBaseUrl,
                            name = title,
                            size = 48.dp,
                            isOnline = !isGroup && (peer?.isOnline == true)
                        )
                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                text = title,
                                style = MaterialTheme.typography.titleSmall,
                                fontWeight = FontWeight.SemiBold,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis
                            )
                            Spacer(Modifier.height(2.dp))
                            Text(
                                text = preview,
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis
                            )
                        }
                        if (conv.unreadCount > 0) {
                            Box(
                                contentAlignment = Alignment.Center,
                                modifier = Modifier
                                    .defaultMinSize(minWidth = 22.dp, minHeight = 22.dp)
                                    .clip(CircleShape)
                                    .background(MaterialTheme.colorScheme.primary)
                                    .padding(horizontal = 6.dp)
                            ) {
                                Text(
                                    text = conv.unreadCount.toString(),
                                    color = Color.White,
                                    fontSize = 11.sp,
                                    fontWeight = FontWeight.Bold
                                )
                            }
                        }
                    }
                    HorizontalDivider(color = MaterialTheme.colorScheme.outline.copy(alpha = 0.4f))
                }
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ChatThreadScreen(
    selfUser: UserDTO,
    conversation: ConversationDTO,
    messages: List<MessageDTO>,
    decryptedTexts: Map<String, String>,
    typingText: String?,
    apiBaseUrl: String,
    onBack: () -> Unit,
    onSendMessage: (String) -> Unit,
    onStartCall: (PublicUserDTO, String) -> Unit
) {
    var draft by remember { mutableStateOf("") }
    var showSafetyDialog by remember { mutableStateOf(false) }
    val listState = rememberLazyListState()

    val isGroup = conversation.type == "group"
    val peer = if (!isGroup) conversation.participants.firstOrNull { it.id != selfUser.id } else null
    val title = if (isGroup) conversation.groupName ?: "Group" else peer?.fullName ?: "Chat"
    val isE2EE = !isGroup && selfUser.privacySettings.e2eeEnabled && !selfUser.e2eePublicKey.isNullOrBlank() && !peer?.e2eePublicKey.isNullOrBlank()

    LaunchedEffect(messages.size) {
        if (messages.isNotEmpty()) {
            listState.animateScrollToItem(messages.size - 1)
        }
    }

    Scaffold(
        topBar = {
            TopAppBar(
                navigationIcon = {
                    IconButton(onClick = onBack) {
                        Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = "Back")
                    }
                },
                title = {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(10.dp)
                    ) {
                        WhatsAppAvatar(
                            imageUrl = if (isGroup) conversation.groupImage else peer?.profilePicture,
                            apiBaseUrl = apiBaseUrl,
                            name = title,
                            size = 38.dp,
                            isOnline = !isGroup && peer?.isOnline == true
                        )
                        Column(modifier = Modifier.weight(1f, fill = false)) {
                            Text(
                                title,
                                style = MaterialTheme.typography.titleMedium,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis
                            )
                            Text(
                                text = when {
                                    !typingText.isNullOrBlank() -> typingText
                                    isGroup -> "${conversation.participants.size} members"
                                    peer?.isOnline == true -> "Online"
                                    else -> "Offline"
                                },
                                style = MaterialTheme.typography.labelSmall,
                                color = if (!typingText.isNullOrBlank() || peer?.isOnline == true)
                                    MaterialTheme.colorScheme.primary
                                else MaterialTheme.colorScheme.onSurfaceVariant
                            )
                        }
                    }
                },
                actions = {
                    if (peer != null) {
                        IconButton(onClick = { onStartCall(peer, "audio") }) {
                            Icon(Icons.Default.Call, contentDescription = "Voice Call")
                        }
                        IconButton(onClick = { onStartCall(peer, "video") }) {
                            Icon(Icons.Default.Videocam, contentDescription = "Video Call")
                        }
                    }
                }
            )
        },
        bottomBar = {
            Surface(tonalElevation = 2.dp) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .imePadding()
                        .navigationBarsPadding()
                        .padding(horizontal = 12.dp, vertical = 8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    OutlinedTextField(
                        value = draft,
                        onValueChange = { draft = it },
                        placeholder = { Text("Message…") },
                        shape = RoundedCornerShape(24.dp),
                        maxLines = 4,
                        modifier = Modifier.weight(1f)
                    )
                    FilledIconButton(
                        onClick = {
                            if (draft.isNotBlank()) {
                                onSendMessage(draft)
                                draft = ""
                            }
                        },
                        enabled = draft.isNotBlank(),
                        modifier = Modifier.size(46.dp)
                    ) {
                        Icon(Icons.AutoMirrored.Filled.Send, contentDescription = "Send")
                    }
                }
            }
        }
    ) { padding ->
        LazyColumn(
            state = listState,
            modifier = Modifier
                .fillMaxSize()
                .padding(padding)
                .padding(horizontal = 12.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp),
            contentPadding = PaddingValues(vertical = 12.dp)
        ) {
            item {
                Box(modifier = Modifier.fillMaxWidth(), contentAlignment = Alignment.Center) {
                    AssistChip(
                        onClick = { showSafetyDialog = true },
                        leadingIcon = {
                            Icon(
                                Icons.Default.Lock,
                                contentDescription = null,
                                modifier = Modifier.size(14.dp),
                                tint = MaterialTheme.colorScheme.primary
                            )
                        },
                        label = {
                            Text(
                                if (isE2EE) "Messages & calls are end-to-end encrypted. Tap to verify."
                                else "Tap to view encryption details.",
                                fontSize = 11.sp
                            )
                        }
                    )
                }
            }

            items(messages, key = { it.id }) { msg ->
                val isSelf = msg.senderId == selfUser.id
                val bodyText = when {
                    msg.isDeleted -> "This message was deleted"
                    msg.isEncrypted -> decryptedTexts[msg.id] ?: "Decrypting…"
                    else -> msg.content
                }
                val isRead = msg.readBy.any { it != selfUser.id } || msg.deliveryStatus == "read"
                val isDelivered = msg.deliveredTo.any { it != selfUser.id } || msg.deliveryStatus == "delivered"

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = if (isSelf) Arrangement.End else Arrangement.Start
                ) {
                    Surface(
                        shape = RoundedCornerShape(
                            topStart = 16.dp,
                            topEnd = 16.dp,
                            bottomStart = if (isSelf) 16.dp else 4.dp,
                            bottomEnd = if (isSelf) 4.dp else 16.dp
                        ),
                        color = if (isSelf) GeoBubbleSelf else MaterialTheme.colorScheme.surface,
                        tonalElevation = if (isSelf) 0.dp else 1.dp,
                        modifier = Modifier.widthIn(max = 290.dp)
                    ) {
                        Column(modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp)) {
                            Text(
                                text = bodyText,
                                color = if (isSelf) Color.White else MaterialTheme.colorScheme.onSurface,
                                style = MaterialTheme.typography.bodyMedium
                            )
                            Spacer(Modifier.height(3.dp))
                            Row(
                                modifier = Modifier.align(Alignment.End),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(4.dp)
                            ) {
                                if (msg.isEncrypted && !msg.isDeleted) {
                                    Icon(
                                        Icons.Default.Lock,
                                        contentDescription = "Encrypted",
                                        tint = if (isSelf) Color.White.copy(alpha = 0.7f) else MaterialTheme.colorScheme.onSurfaceVariant,
                                        modifier = Modifier.size(11.dp)
                                    )
                                }
                                Text(
                                    text = msg.createdAt.take(16).takeLast(5),
                                    fontSize = 10.sp,
                                    color = if (isSelf) Color.White.copy(alpha = 0.7f) else MaterialTheme.colorScheme.onSurfaceVariant
                                )
                                if (isSelf && !msg.isDeleted) {
                                    when {
                                        isRead -> Icon(
                                            Icons.Default.DoneAll,
                                            contentDescription = "Read",
                                            tint = GeoBlueTick,
                                            modifier = Modifier.size(15.dp)
                                        )
                                        isDelivered -> Icon(
                                            Icons.Default.DoneAll,
                                            contentDescription = "Delivered",
                                            tint = Color.White.copy(alpha = 0.7f),
                                            modifier = Modifier.size(15.dp)
                                        )
                                        else -> Icon(
                                            Icons.Default.Done,
                                            contentDescription = "Sent",
                                            tint = Color.White.copy(alpha = 0.65f),
                                            modifier = Modifier.size(14.dp)
                                        )
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    if (showSafetyDialog) {
        SafetyCodeDialog(
            title = "Encryption with $title",
            selfPublicKey = selfUser.e2eePublicKey,
            peerPublicKey = peer?.e2eePublicKey,
            isActive = isE2EE,
            onDismiss = { showSafetyDialog = false }
        )
    }
}
