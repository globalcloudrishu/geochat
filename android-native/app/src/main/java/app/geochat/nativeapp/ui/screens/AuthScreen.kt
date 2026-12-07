package app.geochat.nativeapp.ui.screens

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Lock
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import app.geochat.nativeapp.ui.AuthStep
import app.geochat.nativeapp.ui.GeoChatUiState

@Composable
fun AuthScreen(
    state: GeoChatUiState,
    initialApiUrl: String,
    initialSignalingUrl: String,
    onRequestOtp: (phone: String, country: String) -> Unit,
    onVerifyOtp: (code: String) -> Unit,
    onRegister: (fullName: String, username: String, about: String) -> Unit,
    onBackToPhone: () -> Unit,
    onSaveServerUrls: (apiUrl: String, signalingUrl: String) -> Unit
) {
    var countryCode by remember { mutableStateOf("IN") }
    var phoneInput by remember { mutableStateOf("") }
    var otpInput by remember { mutableStateOf("") }
    var fullName by remember { mutableStateOf("") }
    var username by remember { mutableStateOf("") }
    var about by remember { mutableStateOf("Available") }
    var showServerDialog by remember { mutableStateOf(false) }

    Surface(
        modifier = Modifier.fillMaxSize(),
        color = MaterialTheme.colorScheme.background
    ) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(24.dp),
            verticalArrangement = Arrangement.Center,
            horizontalAlignment = Alignment.CenterHorizontally
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    Icon(
                        imageVector = Icons.Default.Lock,
                        contentDescription = null,
                        tint = MaterialTheme.colorScheme.primary
                    )
                    Text(
                        "GeoChat Native",
                        style = MaterialTheme.typography.titleLarge,
                        fontWeight = FontWeight.Bold
                    )
                }
                IconButton(onClick = { showServerDialog = true }) {
                    Icon(Icons.Default.Settings, contentDescription = "Server Settings")
                }
            }

            Spacer(Modifier.height(24.dp))

            Card(
                shape = RoundedCornerShape(20.dp),
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                modifier = Modifier.fillMaxWidth()
            ) {
                Column(
                    modifier = Modifier.padding(20.dp),
                    verticalArrangement = Arrangement.spacedBy(14.dp)
                ) {
                    when (state.authStep) {
                        AuthStep.PHONE -> {
                            Text(
                                "Sign in with phone",
                                style = MaterialTheme.typography.titleMedium,
                                fontWeight = FontWeight.SemiBold
                            )
                            Text(
                                "Enter your country code and mobile number to receive a 6-digit OTP.",
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                            OutlinedTextField(
                                value = countryCode,
                                onValueChange = { countryCode = it.uppercase().take(3) },
                                label = { Text("Country Code (e.g. IN, US)") },
                                singleLine = true,
                                modifier = Modifier.fillMaxWidth()
                            )
                            OutlinedTextField(
                                value = phoneInput,
                                onValueChange = { phoneInput = it },
                                label = { Text("Phone Number") },
                                placeholder = { Text("+919876543210") },
                                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Phone),
                                singleLine = true,
                                modifier = Modifier.fillMaxWidth()
                            )
                            Button(
                                onClick = { onRequestOtp(phoneInput, countryCode) },
                                enabled = !state.authLoading && phoneInput.trim().length >= 6,
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .height(48.dp)
                            ) {
                                Text(if (state.authLoading) "Sending OTP…" else "Continue")
                            }
                        }

                        AuthStep.OTP -> {
                            Text(
                                "Verify ${state.pendingPhone}",
                                style = MaterialTheme.typography.titleMedium,
                                fontWeight = FontWeight.SemiBold
                            )
                            OutlinedTextField(
                                value = otpInput,
                                onValueChange = { otpInput = it.filter(Char::isDigit).take(6) },
                                label = { Text("6-Digit Verification Code") },
                                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                                singleLine = true,
                                modifier = Modifier.fillMaxWidth()
                            )
                            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                                OutlinedButton(
                                    onClick = onBackToPhone,
                                    modifier = Modifier.weight(1f).height(48.dp)
                                ) {
                                    Text("Back")
                                }
                                Button(
                                    onClick = { onVerifyOtp(otpInput) },
                                    enabled = !state.authLoading && otpInput.length == 6,
                                    modifier = Modifier.weight(1.5f).height(48.dp)
                                ) {
                                    Text(if (state.authLoading) "Verifying…" else "Verify")
                                }
                            }
                        }

                        AuthStep.PROFILE -> {
                            Text(
                                "Create your GeoChat profile",
                                style = MaterialTheme.typography.titleMedium,
                                fontWeight = FontWeight.SemiBold
                            )
                            OutlinedTextField(
                                value = fullName,
                                onValueChange = { fullName = it },
                                label = { Text("Full Name") },
                                singleLine = true,
                                modifier = Modifier.fillMaxWidth()
                            )
                            OutlinedTextField(
                                value = username,
                                onValueChange = {
                                    username = it.lowercase().filter { ch ->
                                        ch in 'a'..'z' || ch in '0'..'9' || ch == '_' || ch == '.'
                                    }
                                },
                                label = { Text("Username") },
                                singleLine = true,
                                modifier = Modifier.fillMaxWidth()
                            )
                            OutlinedTextField(
                                value = about,
                                onValueChange = { about = it },
                                label = { Text("About") },
                                singleLine = true,
                                modifier = Modifier.fillMaxWidth()
                            )
                            Button(
                                onClick = { onRegister(fullName, username, about) },
                                enabled = !state.authLoading && fullName.trim().length >= 2 && username.trim().length >= 3,
                                modifier = Modifier.fillMaxWidth().height(48.dp)
                            ) {
                                Text(if (state.authLoading) "Creating…" else "Finish Setup")
                            }
                        }
                    }

                    if (!state.authError.isNullOrBlank()) {
                        Text(
                            state.authError,
                            color = MaterialTheme.colorScheme.error,
                            style = MaterialTheme.typography.bodySmall
                        )
                    }
                }
            }
        }
    }

    if (showServerDialog) {
        var apiUrl by remember { mutableStateOf(initialApiUrl) }
        var sigUrl by remember { mutableStateOf(initialSignalingUrl) }
        AlertDialog(
            onDismissRequest = { showServerDialog = false },
            title = { Text("GeoChat Server URLs") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Text(
                        "Use 10.0.2.2 for Android Emulator, or your computer's LAN IP / HTTPS domain on a real phone.",
                        style = MaterialTheme.typography.bodySmall
                    )
                    OutlinedTextField(
                        value = apiUrl,
                        onValueChange = { apiUrl = it },
                        label = { Text("Web / REST API URL") },
                        singleLine = true
                    )
                    OutlinedTextField(
                        value = sigUrl,
                        onValueChange = { sigUrl = it },
                        label = { Text("Socket.IO Signaling URL") },
                        singleLine = true
                    )
                }
            },
            confirmButton = {
                Button(onClick = {
                    onSaveServerUrls(apiUrl, sigUrl)
                    showServerDialog = false
                }) { Text("Save") }
            },
            dismissButton = {
                TextButton(onClick = { showServerDialog = false }) { Text("Cancel") }
            }
        )
    }
}
