package app.geochat.nativeapp.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import app.geochat.nativeapp.data.*
import app.geochat.nativeapp.ui.components.WhatsAppAvatar
import coil.compose.AsyncImage

private val STATUS_COLORS = listOf("#075E54", "#128C7E", "#1E3A5F", "#5B3758", "#8B3A3A", "#374151")

@Composable
fun StatusTab(
    selfUser: UserDTO,
    myStatuses: List<StatusItemDTO>,
    contactStatuses: List<ContactStatusGroupDTO>,
    apiBaseUrl: String,
    onPostTextStatus: (String, String) -> Unit,
    onMarkViewed: (String) -> Unit,
    onDeleteStatus: (String) -> Unit
) {
    var showComposer by remember { mutableStateOf(false) }
    var activeViewerGroup by remember { mutableStateOf<Triple<String, Boolean, List<StatusItemDTO>>?>(null) }

    Column(modifier = Modifier.fillMaxSize()) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 16.dp, vertical = 10.dp),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically
        ) {
            Text(
                "Privacy: ${selfUser.privacySettings.showStatus}",
                style = MaterialTheme.typography.labelMedium,
                color = MaterialTheme.colorScheme.primary
            )
            Button(
                onClick = { showComposer = true },
                contentPadding = PaddingValues(horizontal = 14.dp, vertical = 8.dp)
            ) {
                Icon(Icons.Default.Edit, contentDescription = null, modifier = Modifier.size(16.dp))
                Spacer(Modifier.width(6.dp))
                Text("Add Status")
            }
        }

        LazyColumn(modifier = Modifier.fillMaxSize()) {
            item {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clickable {
                            if (myStatuses.isNotEmpty()) {
                                activeViewerGroup = Triple("My status", true, myStatuses)
                            } else {
                                showComposer = true
                            }
                        }
                        .padding(horizontal = 16.dp, vertical = 12.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(12.dp)
                ) {
                    WhatsAppAvatar(
                        imageUrl = selfUser.profilePicture,
                        apiBaseUrl = apiBaseUrl,
                        name = selfUser.fullName,
                        size = 48.dp,
                        ringColor = if (myStatuses.isNotEmpty()) MaterialTheme.colorScheme.primary else null
                    )
                    Column(modifier = Modifier.weight(1f)) {
                        Text("My status", fontWeight = FontWeight.SemiBold)
                        Text(
                            text = if (myStatuses.isNotEmpty()) "${myStatuses.size} active update(s)" else "Tap to post a 24h status",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    }
                    if (myStatuses.isNotEmpty()) {
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                            Icon(Icons.Default.Visibility, contentDescription = null, modifier = Modifier.size(15.dp))
                            Text(myStatuses.last().viewCount.toString(), style = MaterialTheme.typography.labelMedium)
                        }
                    }
                }
                HorizontalDivider()
            }

            if (contactStatuses.isEmpty()) {
                item {
                    Box(modifier = Modifier.fillMaxWidth().padding(32.dp), contentAlignment = Alignment.Center) {
                        Text(
                            "No recent status updates from your contacts.",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    }
                }
            } else {
                items(contactStatuses, key = { it.user.id }) { grp ->
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clickable { activeViewerGroup = Triple(grp.user.fullName, false, grp.statuses) }
                            .padding(horizontal = 16.dp, vertical = 12.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(12.dp)
                    ) {
                        WhatsAppAvatar(
                            imageUrl = grp.user.profilePicture,
                            apiBaseUrl = apiBaseUrl,
                            name = grp.user.fullName,
                            size = 48.dp,
                            ringColor = if (grp.hasUnviewed) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.outline
                        )
                        Column(modifier = Modifier.weight(1f)) {
                            Text(grp.user.fullName, fontWeight = FontWeight.Medium, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            Text("${grp.statuses.size} update(s)", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                    }
                }
            }
        }
    }

    if (showComposer) {
        var text by remember { mutableStateOf("") }
        var colorIdx by remember { mutableIntStateOf(0) }
        val bg = Color(android.graphics.Color.parseColor(STATUS_COLORS[colorIdx]))

        Dialog(
            onDismissRequest = { showComposer = false },
            properties = DialogProperties(usePlatformDefaultWidth = false)
        ) {
            Box(modifier = Modifier.fillMaxSize().background(bg).padding(20.dp)) {
                Row(
                    modifier = Modifier.fillMaxWidth().align(Alignment.TopCenter),
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    IconButton(onClick = { showComposer = false }) {
                        Icon(Icons.Default.Close, contentDescription = "Close", tint = Color.White)
                    }
                    IconButton(onClick = { colorIdx = (colorIdx + 1) % STATUS_COLORS.size }) {
                        Icon(Icons.Default.Palette, contentDescription = "Switch color", tint = Color.White)
                    }
                }

                TextField(
                    value = text,
                    onValueChange = { text = it },
                    placeholder = { Text("Type a status…", color = Color.White.copy(alpha = 0.6f)) },
                    colors = TextFieldDefaults.colors(
                        focusedContainerColor = Color.Transparent,
                        unfocusedContainerColor = Color.Transparent,
                        focusedTextColor = Color.White,
                        unfocusedTextColor = Color.White,
                        focusedIndicatorColor = Color.Transparent,
                        unfocusedIndicatorColor = Color.Transparent
                    ),
                    textStyle = MaterialTheme.typography.headlineSmall.copy(textAlign = TextAlign.Center),
                    modifier = Modifier.align(Alignment.Center).fillMaxWidth()
                )

                Button(
                    onClick = {
                        if (text.isNotBlank()) {
                            onPostTextStatus(text, STATUS_COLORS[colorIdx])
                            showComposer = false
                        }
                    },
                    enabled = text.isNotBlank(),
                    modifier = Modifier.align(Alignment.BottomEnd)
                ) {
                    Text("Post Status")
                }
            }
        }
    }

    activeViewerGroup?.let { (ownerName, isOwn, items) ->
        var idx by remember(items) { mutableIntStateOf(0) }
        val current = items.getOrNull(idx)
        if (current == null) {
            activeViewerGroup = null
        } else {
            LaunchedEffect(current.id) {
                if (!isOwn && !current.viewedByMe) onMarkViewed(current.id)
            }
            Dialog(
                onDismissRequest = { activeViewerGroup = null },
                properties = DialogProperties(usePlatformDefaultWidth = false)
            ) {
                val bgColor = if (current.type == "text") {
                    runCatching { Color(android.graphics.Color.parseColor(current.backgroundColor)) }.getOrDefault(Color(0xFF075E54))
                } else Color.Black

                Box(modifier = Modifier.fillMaxSize().background(bgColor).padding(16.dp)) {
                    Column(modifier = Modifier.fillMaxWidth().align(Alignment.TopCenter)) {
                        Row(horizontalArrangement = Arrangement.spacedBy(4.dp), modifier = Modifier.fillMaxWidth()) {
                            items.forEachIndexed { i, _ ->
                                Box(
                                    modifier = Modifier
                                        .weight(1f)
                                        .height(3.dp)
                                        .clip(CircleShape)
                                        .background(if (i <= idx) Color.White else Color.White.copy(alpha = 0.35f))
                                )
                            }
                        }
                        Spacer(Modifier.height(10.dp))
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Text(ownerName, color = Color.White, fontWeight = FontWeight.SemiBold)
                            Row {
                                if (isOwn) {
                                    IconButton(onClick = {
                                        onDeleteStatus(current.id)
                                        activeViewerGroup = null
                                    }) {
                                        Icon(Icons.Default.Delete, contentDescription = "Delete", tint = Color.White)
                                    }
                                }
                                IconButton(onClick = { activeViewerGroup = null }) {
                                    Icon(Icons.Default.Close, contentDescription = "Close", tint = Color.White)
                                }
                            }
                        }
                    }

                    Box(
                        modifier = Modifier.fillMaxSize().clickable {
                            if (idx + 1 < items.size) idx++ else activeViewerGroup = null
                        },
                        contentAlignment = Alignment.Center
                    ) {
                        if (current.type == "image" && !current.mediaUrl.isNullOrBlank()) {
                            val url = if (current.mediaUrl.startsWith("http")) current.mediaUrl else "$apiBaseUrl${current.mediaUrl}"
                            AsyncImage(model = url, contentDescription = current.content, contentScale = ContentScale.Fit, modifier = Modifier.fillMaxSize())
                        } else {
                            Text(current.content, color = Color.White, style = MaterialTheme.typography.headlineSmall, textAlign = TextAlign.Center)
                        }
                    }

                    if (isOwn) {
                        Text(
                            "Viewed by ${current.viewCount}",
                            color = Color.White,
                            modifier = Modifier.align(Alignment.BottomCenter).padding(bottom = 16.dp)
                        )
                    }
                }
            }
        }
    }
}

@Composable
fun ContactsTab(
    contacts: List<ContactDTO>,
    discoverResults: List<PublicUserDTO>,
    apiBaseUrl: String,
    onSearch: (String) -> Unit,
    onAddContact: (PublicUserDTO, String) -> Unit,
    onStartChat: (String) -> Unit,
    onStartCall: (PublicUserDTO, String) -> Unit,
    onToggleBlock: (ContactDTO) -> Unit,
    onRemoveContact: (String) -> Unit
) {
    var search by remember { mutableStateOf("") }

    Column(modifier = Modifier.fillMaxSize()) {
        Row(
            modifier = Modifier.fillMaxWidth().padding(14.dp),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            OutlinedTextField(
                value = search,
                onValueChange = { search = it },
                placeholder = { Text("Phone or @username") },
                singleLine = true,
                shape = RoundedCornerShape(14.dp),
                modifier = Modifier.weight(1f)
            )
            Button(onClick = { onSearch(search) }, enabled = search.trim().length >= 3) {
                Text("Find")
            }
        }

        LazyColumn(modifier = Modifier.fillMaxSize()) {
            if (discoverResults.isNotEmpty()) {
                item {
                    Text(
                        "SEARCH RESULTS",
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.primary,
                        modifier = Modifier.padding(horizontal = 16.dp, vertical = 4.dp)
                    )
                }
                items(discoverResults, key = { "disc_${it.id}" }) { u ->
                    val already = contacts.any { it.contactUserId == u.id }
                    Row(
                        modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 10.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(10.dp)
                    ) {
                        WhatsAppAvatar(u.profilePicture, apiBaseUrl, u.fullName, size = 40.dp)
                        Column(modifier = Modifier.weight(1f)) {
                            Text(u.fullName, fontWeight = FontWeight.Medium, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            Text("@${u.username}", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                        if (!already) {
                            Button(onClick = { onAddContact(u, u.fullName) }) { Text("Add") }
                        } else {
                            Text("Saved", color = MaterialTheme.colorScheme.primary, style = MaterialTheme.typography.labelMedium)
                        }
                    }
                }
                item { HorizontalDivider() }
            }

            items(contacts, key = { it.id }) { contact ->
                Row(
                    modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 10.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    WhatsAppAvatar(
                        imageUrl = contact.user.profilePicture,
                        apiBaseUrl = apiBaseUrl,
                        name = contact.customName,
                        size = 44.dp,
                        isOnline = contact.user.isOnline == true && !contact.isBlocked
                    )
                    Column(modifier = Modifier.weight(1f)) {
                        Text(contact.customName, fontWeight = FontWeight.Medium, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        Text(
                            text = if (contact.isBlocked) "Blocked" else (contact.user.phoneNumber ?: "@${contact.user.username}"),
                            style = MaterialTheme.typography.bodySmall,
                            color = if (contact.isBlocked) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.onSurfaceVariant,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                    }
                    if (!contact.isBlocked) {
                        IconButton(onClick = { onStartChat(contact.contactUserId) }) {
                            Icon(Icons.Default.ChatBubbleOutline, contentDescription = "Message")
                        }
                        IconButton(onClick = { onStartCall(contact.user, "audio") }) {
                            Icon(Icons.Default.Call, contentDescription = "Voice Call")
                        }
                        IconButton(onClick = { onStartCall(contact.user, "video") }) {
                            Icon(Icons.Default.Videocam, contentDescription = "Video Call")
                        }
                    }
                    IconButton(onClick = { onToggleBlock(contact) }) {
                        Icon(Icons.Default.Block, contentDescription = "Block/Unblock")
                    }
                    IconButton(onClick = { onRemoveContact(contact.id) }) {
                        Icon(Icons.Default.DeleteOutline, contentDescription = "Remove")
                    }
                }
                HorizontalDivider(color = MaterialTheme.colorScheme.outline.copy(alpha = 0.4f))
            }
        }
    }
}

@Composable
fun CallsTab(
    selfUserId: String,
    calls: List<CallDTO>,
    apiBaseUrl: String,
    onCallPeer: (PublicUserDTO, String) -> Unit
) {
    if (calls.isEmpty()) {
        Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
            Text("No recent calls", color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
        return
    }
    LazyColumn(modifier = Modifier.fillMaxSize()) {
        items(calls, key = { it.id }) { call ->
            val peer = call.participants.firstOrNull { it.id != selfUserId } ?: call.caller
            val name = if (call.callMode == "group") "Group Call" else peer?.fullName ?: "Unknown"
            val isMissed = call.status in listOf("missed", "rejected", "busy")

            Row(
                modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 12.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                WhatsAppAvatar(peer?.profilePicture, apiBaseUrl, name, size = 44.dp)
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        name,
                        fontWeight = FontWeight.Medium,
                        color = if (isMissed) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.onSurface,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                    Text(
                        "${call.callType.uppercase()} · ${call.status}",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                }
                if (peer != null && call.callMode == "private") {
                    IconButton(onClick = { onCallPeer(peer, call.callType) }) {
                        Icon(
                            if (call.callType == "video") Icons.Default.Videocam else Icons.Default.Call,
                            contentDescription = "Call back",
                            tint = MaterialTheme.colorScheme.primary
                        )
                    }
                }
            }
            HorizontalDivider(color = MaterialTheme.colorScheme.outline.copy(alpha = 0.4f))
        }
    }
}
