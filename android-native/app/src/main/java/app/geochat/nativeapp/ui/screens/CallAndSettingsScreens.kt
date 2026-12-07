package app.geochat.nativeapp.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import app.geochat.nativeapp.data.PrivacySettings
import app.geochat.nativeapp.data.SessionStore
import app.geochat.nativeapp.data.UserDTO
import app.geochat.nativeapp.rtc.WebRtcCallManager
import app.geochat.nativeapp.ui.CallPhase
import app.geochat.nativeapp.ui.CallUiState
import app.geochat.nativeapp.ui.components.WhatsAppAvatar
import org.webrtc.SurfaceViewRenderer
import org.webrtc.VideoTrack

@Composable
fun CallScreen(
    callUi: CallUiState,
    rtcManager: WebRtcCallManager,
    localTrack: VideoTrack?,
    remoteTrack: VideoTrack?,
    apiBaseUrl: String,
    onAccept: () -> Unit,
    onReject: () -> Unit,
    onEndOrCancel: () -> Unit,
    onToggleMic: () -> Unit,
    onToggleVideo: () -> Unit,
    onToggleSpeaker: () -> Unit,
    onSwitchCamera: () -> Unit
) {
    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(Color(0xFF0D1013))
    ) {
        if (callUi.callType == "video" && remoteTrack != null && callUi.phase == CallPhase.ACTIVE) {
            AndroidView(
                factory = { ctx ->
                    SurfaceViewRenderer(ctx).apply {
                        init(rtcManager.eglBase.eglBaseContext, null)
                        setEnableHardwareScaler(true)
                        remoteTrack.addSink(this)
                    }
                },
                onRelease = { view ->
                    remoteTrack.removeSink(view)
                    view.release()
                },
                modifier = Modifier.fillMaxSize()
            )
        } else {
            Column(
                modifier = Modifier.align(Alignment.Center),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                WhatsAppAvatar(
                    imageUrl = callUi.peer?.profilePicture,
                    apiBaseUrl = apiBaseUrl,
                    name = callUi.peer?.fullName ?: "Caller",
                    size = 96.dp
                )
                Text(
                    callUi.peer?.fullName ?: "Unknown",
                    color = Color.White,
                    style = MaterialTheme.typography.headlineSmall,
                    fontWeight = FontWeight.SemiBold
                )
                Text(
                    text = when (callUi.phase) {
                        CallPhase.INCOMING -> "Incoming ${callUi.callType} call…"
                        CallPhase.OUTGOING -> "Ringing…"
                        CallPhase.CONNECTING -> "Connecting encrypted media…"
                        CallPhase.ACTIVE -> String.format("%02d:%02d", callUi.durationSec / 60, callUi.durationSec % 60)
                        CallPhase.IDLE -> ""
                    },
                    color = Color.White.copy(alpha = 0.75f)
                )
                AssistChip(
                    onClick = {},
                    leadingIcon = { Icon(Icons.Default.Lock, contentDescription = null, tint = Color(0xFF6EE7B7), modifier = Modifier.size(14.dp)) },
                    label = { Text("End-to-end encrypted DTLS-SRTP", color = Color(0xFF6EE7B7)) }
                )
            }
        }

        if (callUi.callType == "video" && localTrack != null && !callUi.videoMuted) {
            AndroidView(
                factory = { ctx ->
                    SurfaceViewRenderer(ctx).apply {
                        init(rtcManager.eglBase.eglBaseContext, null)
                        setMirror(true)
                        setZOrderMediaOverlay(true)
                        localTrack.addSink(this)
                    }
                },
                onRelease = { view ->
                    localTrack.removeSink(view)
                    view.release()
                },
                modifier = Modifier
                    .align(Alignment.TopEnd)
                    .padding(top = 48.dp, end = 16.dp)
                    .size(width = 110.dp, height = 160.dp)
                    .clip(RoundedCornerShape(14.dp))
            )
        }

        Row(
            modifier = Modifier
                .align(Alignment.BottomCenter)
                .navigationBarsPadding()
                .padding(bottom = 32.dp),
            horizontalArrangement = Arrangement.spacedBy(18.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            if (callUi.phase == CallPhase.INCOMING) {
                FloatingActionButton(
                    onClick = onReject,
                    containerColor = Color(0xFFC83E3B),
                    contentColor = Color.White
                ) {
                    Icon(Icons.Default.CallEnd, contentDescription = "Decline")
                }
                FloatingActionButton(
                    onClick = onAccept,
                    containerColor = Color(0xFF146B52),
                    contentColor = Color.White
                ) {
                    Icon(Icons.Default.Call, contentDescription = "Accept")
                }
            } else {
                IconButton(
                    onClick = onToggleMic,
                    modifier = Modifier.size(52.dp).clip(CircleShape).background(Color.White.copy(alpha = if (callUi.audioMuted) 0.9f else 0.18f))
                ) {
                    Icon(
                        if (callUi.audioMuted) Icons.Default.MicOff else Icons.Default.Mic,
                        contentDescription = "Mute",
                        tint = if (callUi.audioMuted) Color.Black else Color.White
                    )
                }
                IconButton(
                    onClick = onToggleSpeaker,
                    modifier = Modifier.size(52.dp).clip(CircleShape).background(Color.White.copy(alpha = if (callUi.speakerOn) 0.35f else 0.18f))
                ) {
                    Icon(Icons.Default.VolumeUp, contentDescription = "Speaker", tint = Color.White)
                }
                if (callUi.callType == "video") {
                    IconButton(
                        onClick = onToggleVideo,
                        modifier = Modifier.size(52.dp).clip(CircleShape).background(Color.White.copy(alpha = if (callUi.videoMuted) 0.9f else 0.18f))
                    ) {
                        Icon(
                            if (callUi.videoMuted) Icons.Default.VideocamOff else Icons.Default.Videocam,
                            contentDescription = "Camera",
                            tint = if (callUi.videoMuted) Color.Black else Color.White
                        )
                    }
                    IconButton(
                        onClick = onSwitchCamera,
                        modifier = Modifier.size(52.dp).clip(CircleShape).background(Color.White.copy(alpha = 0.18f))
                    ) {
                        Icon(Icons.Default.Cameraswitch, contentDescription = "Switch Camera", tint = Color.White)
                    }
                }
                FloatingActionButton(
                    onClick = onEndOrCancel,
                    containerColor = Color(0xFFC83E3B),
                    contentColor = Color.White
                ) {
                    Icon(Icons.Default.CallEnd, contentDescription = "End Call")
                }
            }
        }
    }
}

@Composable
fun SettingsScreen(
    user: UserDTO,
    e2eeFingerprint: String,
    sessionStore: SessionStore,
    onUpdateProfile: (fullName: String, username: String, about: String) -> Unit,
    onUpdatePrivacy: (PrivacySettings) -> Unit,
    onRotateKeys: () -> Unit,
    onUpdateServers: (apiUrl: String, signalingUrl: String) -> Unit,
    onLogout: () -> Unit
) {
    var section by remember { mutableIntStateOf(0) } // 0 Profile, 1 Privacy, 2 Notifications

    var fullName by remember(user) { mutableStateOf(user.fullName) }
    var username by remember(user) { mutableStateOf(user.username) }
    var about by remember(user) { mutableStateOf(user.about) }
    var privacy by remember(user) { mutableStateOf(user.privacySettings) }

    var msgNotif by remember { mutableStateOf(sessionStore.messageNotificationsEnabled) }
    var callNotif by remember { mutableStateOf(sessionStore.callNotificationsEnabled) }
    var previewNotif by remember { mutableStateOf(sessionStore.showNotificationPreview) }
    var apiUrl by remember { mutableStateOf(sessionStore.apiBaseUrl) }
    var sigUrl by remember { mutableStateOf(sessionStore.signalingBaseUrl) }

    val profileDirty = fullName.trim() != user.fullName || username.trim().lowercase() != user.username || about.trim() != user.about
    val privacyDirty = privacy != user.privacySettings

    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp)
    ) {
        TabRow(selectedTabIndex = section) {
            Tab(selected = section == 0, onClick = { section = 0 }, text = { Text("Profile") })
            Tab(selected = section == 1, onClick = { section = 1 }, text = { Text("Privacy") })
            Tab(selected = section == 2, onClick = { section = 2 }, text = { Text("Alerts & App") })
        }

        when (section) {
            0 -> {
                Card(shape = RoundedCornerShape(16.dp)) {
                    Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(14.dp)) {
                            WhatsAppAvatar(user.profilePicture, sessionStore.apiBaseUrl, user.fullName, size = 64.dp)
                            Column {
                                Text(user.fullName, fontWeight = FontWeight.SemiBold)
                                Text(user.phoneNumber, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                            }
                        }
                        OutlinedTextField(value = fullName, onValueChange = { fullName = it }, label = { Text("Your Name") }, modifier = Modifier.fillMaxWidth())
                        OutlinedTextField(value = username, onValueChange = { username = it.lowercase() }, label = { Text("Username") }, modifier = Modifier.fillMaxWidth())
                        OutlinedTextField(value = about, onValueChange = { about = it }, label = { Text("About / Bio") }, modifier = Modifier.fillMaxWidth())

                        Button(
                            onClick = { onUpdateProfile(fullName, username, about) },
                            enabled = profileDirty,
                            modifier = Modifier.fillMaxWidth().alpha(if (profileDirty) 1f else 0.45f)
                        ) {
                            Text("Save Changes")
                        }
                    }
                }
            }

            1 -> {
                Card(shape = RoundedCornerShape(16.dp)) {
                    Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        Text("Who can see my personal info", fontWeight = FontWeight.SemiBold)
                        VisibilityCycleRow("Last seen & online", privacy.showLastSeen) { privacy = privacy.copy(showLastSeen = it) }
                        VisibilityCycleRow("Profile photo", privacy.showProfilePhoto) { privacy = privacy.copy(showProfilePhoto = it) }
                        VisibilityCycleRow("About / Bio", privacy.showAbout) { privacy = privacy.copy(showAbout = it) }
                        VisibilityCycleRow("Status updates", privacy.showStatus) { privacy = privacy.copy(showStatus = it) }

                        SwitchRow("Read receipts", privacy.readReceipts) { privacy = privacy.copy(readReceipts = it) }
                        SwitchRow("Discoverable by phone", privacy.discoverableByPhone) { privacy = privacy.copy(discoverableByPhone = it) }
                        SwitchRow("End-to-end encryption", privacy.e2eeEnabled) { privacy = privacy.copy(e2eeEnabled = it) }

                        Button(
                            onClick = { onUpdatePrivacy(privacy) },
                            enabled = privacyDirty,
                            modifier = Modifier.fillMaxWidth().alpha(if (privacyDirty) 1f else 0.45f)
                        ) {
                            Text("Save Privacy")
                        }
                    }
                }

                Card(shape = RoundedCornerShape(16.dp)) {
                    Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Text("Device Identity Key (ECDH P-256)", style = MaterialTheme.typography.labelMedium)
                        Text(e2eeFingerprint, fontFamily = FontFamily.Monospace, style = MaterialTheme.typography.bodySmall)
                        OutlinedButton(onClick = onRotateKeys) { Text("Rotate Device Keys") }
                    }
                }
            }

            2 -> {
                Card(shape = RoundedCornerShape(16.dp)) {
                    Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        Text("Notifications", fontWeight = FontWeight.SemiBold)
                        SwitchRow("Message notifications", msgNotif) {
                            msgNotif = it
                            sessionStore.messageNotificationsEnabled = it
                        }
                        SwitchRow("Call notifications", callNotif) {
                            callNotif = it
                            sessionStore.callNotificationsEnabled = it
                        }
                        SwitchRow("Show message preview", previewNotif) {
                            previewNotif = it
                            sessionStore.showNotificationPreview = it
                        }
                    }
                }

                Card(shape = RoundedCornerShape(16.dp)) {
                    Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        Text("Server Connection", fontWeight = FontWeight.SemiBold)
                        OutlinedTextField(value = apiUrl, onValueChange = { apiUrl = it }, label = { Text("REST API URL") }, modifier = Modifier.fillMaxWidth())
                        OutlinedTextField(value = sigUrl, onValueChange = { sigUrl = it }, label = { Text("Signaling URL") }, modifier = Modifier.fillMaxWidth())
                        Button(onClick = { onUpdateServers(apiUrl, sigUrl) }, modifier = Modifier.fillMaxWidth()) {
                            Text("Save Server Endpoints")
                        }
                    }
                }
            }
        }

        OutlinedButton(
            onClick = onLogout,
            colors = ButtonDefaults.outlinedButtonColors(contentColor = MaterialTheme.colorScheme.error),
            modifier = Modifier.fillMaxWidth()
        ) {
            Text("Sign Out")
        }
    }
}

@Composable
private fun VisibilityCycleRow(label: String, current: String, onSelect: (String) -> Unit) {
    val options = listOf("everyone", "contacts", "nobody")
    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically
    ) {
        Text(label, style = MaterialTheme.typography.bodyMedium)
        TextButton(onClick = {
            val next = options[(options.indexOf(current).coerceAtLeast(0) + 1) % options.size]
            onSelect(next)
        }) {
            Text(current.replaceFirstChar { it.uppercase() })
        }
    }
}

@Composable
private fun SwitchRow(label: String, checked: Boolean, onCheckedChange: (Boolean) -> Unit) {
    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically
    ) {
        Text(label, style = MaterialTheme.typography.bodyMedium, modifier = Modifier.weight(1f))
        Switch(checked = checked, onCheckedChange = onCheckedChange)
    }
}
