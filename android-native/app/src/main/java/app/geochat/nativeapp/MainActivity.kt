package app.geochat.nativeapp

import android.Manifest
import android.content.Intent
import android.os.Build
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.result.contract.ActivityResultContracts
import androidx.activity.viewModels
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import app.geochat.nativeapp.ui.CallPhase
import app.geochat.nativeapp.ui.GeoChatViewModel
import app.geochat.nativeapp.ui.MainTab
import app.geochat.nativeapp.ui.components.WhatsAppAvatar
import app.geochat.nativeapp.ui.screens.*
import app.geochat.nativeapp.ui.theme.GeoChatTheme

class MainActivity : ComponentActivity() {
    private val vm: GeoChatViewModel by viewModels()

    private val permissionsLauncher = registerForActivityResult(
        ActivityResultContracts.RequestMultiplePermissions()
    ) { }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        val perms = mutableListOf(
            Manifest.permission.CAMERA,
            Manifest.permission.RECORD_AUDIO
        )
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            perms.add(Manifest.permission.POST_NOTIFICATIONS)
        }
        permissionsLauncher.launch(perms.toTypedArray())

        intent?.getStringExtra("conversationId")?.let { cid ->
            vm.openConversation(cid)
        }

        setContent {
            GeoChatTheme {
                val state by vm.state.collectAsState()
                val snackbarHostState = remember { SnackbarHostState() }

                LaunchedEffect(state.toastMessage) {
                    state.toastMessage?.let { msg ->
                        snackbarHostState.showSnackbar(msg)
                        vm.showToast(null)
                    }
                }

                when {
                    state.checkingSession -> {
                        Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                            CircularProgressIndicator()
                        }
                    }

                    state.callUi.phase != CallPhase.IDLE -> {
                        CallScreen(
                            callUi = state.callUi,
                            rtcManager = vm.rtcManager,
                            localTrack = state.localVideoTrack,
                            remoteTrack = state.remoteVideoTrack,
                            apiBaseUrl = vm.sessionStore.apiBaseUrl,
                            onAccept = vm::acceptIncomingCall,
                            onReject = vm::rejectIncomingCall,
                            onEndOrCancel = vm::endOrCancelCall,
                            onToggleMic = vm::toggleMic,
                            onToggleVideo = vm::toggleVideo,
                            onToggleSpeaker = vm::toggleSpeaker,
                            onSwitchCamera = vm::switchCamera
                        )
                    }

                    state.currentUser == null -> {
                        AuthScreen(
                            state = state,
                            initialApiUrl = vm.sessionStore.apiBaseUrl,
                            initialSignalingUrl = vm.sessionStore.signalingBaseUrl,
                            onRequestOtp = vm::requestOtp,
                            onVerifyOtp = vm::verifyOtp,
                            onRegister = vm::completeRegistration,
                            onBackToPhone = vm::backToPhoneStep,
                            onSaveServerUrls = vm::updateServerUrls
                        )
                    }

                    state.activeConversationId != null -> {
                        val activeConv = state.conversations.firstOrNull { it.id == state.activeConversationId }
                        if (activeConv != null) {
                            ChatThreadScreen(
                                selfUser = state.currentUser!!,
                                conversation = activeConv,
                                messages = state.messagesByConv[activeConv.id].orEmpty(),
                                decryptedTexts = state.decryptedTexts,
                                typingText = state.typingByConv[activeConv.id],
                                apiBaseUrl = vm.sessionStore.apiBaseUrl,
                                onBack = vm::closeConversation,
                                onSendMessage = { text -> vm.sendMessage(activeConv.id, text) },
                                onStartCall = { peer, type -> vm.startPrivateCall(peer, type, activeConv.id) }
                            )
                        }
                    }

                    else -> {
                        val user = state.currentUser!!
                        val totalUnread = state.conversations.sumOf { it.unreadCount }

                        @OptIn(ExperimentalMaterial3Api::class)
                        Scaffold(
                            snackbarHost = { SnackbarHost(snackbarHostState) },
                            topBar = {
                                TopAppBar(
                                    title = {
                                        Text(
                                            when (state.activeTab) {
                                                MainTab.CHATS -> "GeoChat"
                                                MainTab.STATUS -> "Status"
                                                MainTab.CALLS -> "Calls"
                                                MainTab.CONTACTS -> "Contacts"
                                                MainTab.SETTINGS -> "Settings"
                                            }
                                        )
                                    },
                                    actions = {
                                        // Top-right profile avatar opens Profile directly, matching mobile web
                                        Box(
                                            modifier = Modifier
                                                .padding(end = 12.dp)
                                                .clickable { vm.selectTab(MainTab.SETTINGS) }
                                        ) {
                                            WhatsAppAvatar(
                                                imageUrl = user.profilePicture,
                                                apiBaseUrl = vm.sessionStore.apiBaseUrl,
                                                name = user.fullName,
                                                size = 34.dp,
                                                isOnline = true
                                            )
                                        }
                                    }
                                )
                            },
                            bottomBar = {
                                NavigationBar {
                                    NavigationBarItem(
                                        selected = state.activeTab == MainTab.CHATS,
                                        onClick = { vm.selectTab(MainTab.CHATS) },
                                        icon = {
                                            BadgedBox(badge = {
                                                if (totalUnread > 0) Badge { Text("$totalUnread") }
                                            }) {
                                                Icon(Icons.Default.Chat, contentDescription = "Chats")
                                            }
                                        },
                                        label = { Text("Chats") }
                                    )
                                    NavigationBarItem(
                                        selected = state.activeTab == MainTab.STATUS,
                                        onClick = { vm.selectTab(MainTab.STATUS) },
                                        icon = { Icon(Icons.Default.DonutLarge, contentDescription = "Status") },
                                        label = { Text("Status") }
                                    )
                                    NavigationBarItem(
                                        selected = state.activeTab == MainTab.CALLS,
                                        onClick = { vm.selectTab(MainTab.CALLS) },
                                        icon = { Icon(Icons.Default.Call, contentDescription = "Calls") },
                                        label = { Text("Calls") }
                                    )
                                    NavigationBarItem(
                                        selected = state.activeTab == MainTab.CONTACTS,
                                        onClick = { vm.selectTab(MainTab.CONTACTS) },
                                        icon = { Icon(Icons.Default.Contacts, contentDescription = "Contacts") },
                                        label = { Text("Contacts") }
                                    )
                                    NavigationBarItem(
                                        selected = state.activeTab == MainTab.SETTINGS,
                                        onClick = { vm.selectTab(MainTab.SETTINGS) },
                                        icon = { Icon(Icons.Default.Settings, contentDescription = "Settings") },
                                        label = { Text("Settings") }
                                    )
                                }
                            }
                        ) { padding ->
                            Box(modifier = Modifier.fillMaxSize().padding(padding)) {
                                when (state.activeTab) {
                                    MainTab.CHATS -> ChatsTab(
                                        selfUser = user,
                                        conversations = state.conversations,
                                        decryptedTexts = state.decryptedTexts,
                                        apiBaseUrl = vm.sessionStore.apiBaseUrl,
                                        onOpenConversation = vm::openConversation,
                                        onGoToContacts = { vm.selectTab(MainTab.CONTACTS) }
                                    )
                                    MainTab.STATUS -> StatusTab(
                                        selfUser = user,
                                        myStatuses = state.myStatuses,
                                        contactStatuses = state.contactStatuses,
                                        apiBaseUrl = vm.sessionStore.apiBaseUrl,
                                        onPostTextStatus = vm::postTextStatus,
                                        onMarkViewed = vm::markStatusViewed,
                                        onDeleteStatus = vm::deleteStatus
                                    )
                                    MainTab.CALLS -> CallsTab(
                                        selfUserId = user.id,
                                        calls = state.calls,
                                        apiBaseUrl = vm.sessionStore.apiBaseUrl,
                                        onCallPeer = { peer, type -> vm.startPrivateCall(peer, type) }
                                    )
                                    MainTab.CONTACTS -> ContactsTab(
                                        contacts = state.contacts,
                                        discoverResults = state.discoverResults,
                                        apiBaseUrl = vm.sessionStore.apiBaseUrl,
                                        onSearch = vm::discoverUsers,
                                        onAddContact = vm::addContact,
                                        onStartChat = vm::startChatWithUser,
                                        onStartCall = { peer, type -> vm.startPrivateCall(peer, type) },
                                        onToggleBlock = vm::toggleBlockContact,
                                        onRemoveContact = vm::removeContact
                                    )
                                    MainTab.SETTINGS -> SettingsScreen(
                                        user = user,
                                        e2eeFingerprint = state.e2eeFingerprint,
                                        sessionStore = vm.sessionStore,
                                        onUpdateProfile = vm::updateProfile,
                                        onUpdatePrivacy = vm::updatePrivacy,
                                        onRotateKeys = vm::rotateE2EEKeys,
                                        onUpdateServers = vm::updateServerUrls,
                                        onLogout = vm::logout
                                    )
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        intent.getStringExtra("conversationId")?.let { cid ->
            vm.openConversation(cid)
        }
    }
}
