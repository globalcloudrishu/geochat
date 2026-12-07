package app.geochat.nativeapp.ui.components

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Lock
import androidx.compose.material.icons.filled.Person
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import app.geochat.nativeapp.crypto.E2EECrypto
import coil.compose.AsyncImage

@Composable
fun WhatsAppAvatar(
    imageUrl: String?,
    apiBaseUrl: String,
    name: String,
    size: Dp = 44.dp,
    isOnline: Boolean = false,
    ringColor: Color? = null
) {
    val dark = isSystemInDarkTheme()
    val bgColor = if (dark) Color(0xFF374248) else Color(0xFFDFE5E7)
    val fgColor = if (dark) Color(0xFFAEBAC1) else Color(0xFFFFFFFF)
    val resolvedUrl = imageUrl?.let { if (it.startsWith("http")) it else "$apiBaseUrl$it" }

    Box(
        contentAlignment = Alignment.Center,
        modifier = Modifier
            .size(if (ringColor != null) size + 6.dp else size)
            .then(
                if (ringColor != null) {
                    Modifier
                        .border(2.dp, ringColor, CircleShape)
                        .padding(3.dp)
                } else {
                    Modifier
                }
            )
    ) {
        Box(
            contentAlignment = Alignment.Center,
            modifier = Modifier
                .size(size)
                .clip(CircleShape)
                .background(bgColor)
        ) {
            Icon(
                imageVector = Icons.Default.Person,
                contentDescription = name,
                tint = fgColor,
                modifier = Modifier.size(size * 0.65f)
            )
            if (!resolvedUrl.isNullOrBlank()) {
                AsyncImage(
                    model = resolvedUrl,
                    contentDescription = name,
                    contentScale = ContentScale.Crop,
                    modifier = Modifier.fillMaxSize()
                )
            }
        }

        if (isOnline) {
            Box(
                modifier = Modifier
                    .align(Alignment.BottomEnd)
                    .size((size.value * 0.27f).dp.coerceAtLeast(10.dp))
                    .clip(CircleShape)
                    .background(MaterialTheme.colorScheme.primary)
                    .border(1.5.dp, MaterialTheme.colorScheme.surface, CircleShape)
            )
        }
    }
}

@Composable
fun SafetyCodeDialog(
    title: String,
    selfPublicKey: String?,
    peerPublicKey: String?,
    isActive: Boolean,
    onDismiss: () -> Unit
) {
    val blocks = E2EECrypto.computeSafetyNumber(selfPublicKey, peerPublicKey ?: selfPublicKey)

    AlertDialog(
        onDismissRequest = onDismiss,
        icon = {
            Icon(
                imageVector = Icons.Default.Lock,
                contentDescription = null,
                tint = MaterialTheme.colorScheme.primary
            )
        },
        title = { Text(title, style = MaterialTheme.typography.titleMedium) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Text(
                    text = if (isActive) {
                        "Messages and calls use ECDH P-256 + AES-256-GCM end-to-end encryption. Compare this 60-digit safety code with your contact:"
                    } else {
                        "Transport encryption is active. Both contacts need device keys published for full E2EE verification."
                    },
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )

                Surface(
                    shape = RoundedCornerShape(12.dp),
                    color = MaterialTheme.colorScheme.surfaceVariant
                ) {
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(12.dp),
                        verticalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        for (rowIdx in 0 until 3) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween
                            ) {
                                for (colIdx in 0 until 4) {
                                    Text(
                                        text = blocks[rowIdx * 4 + colIdx],
                                        fontFamily = FontFamily.Monospace,
                                        fontSize = 12.sp,
                                        fontWeight = FontWeight.SemiBold,
                                        textAlign = TextAlign.Center
                                    )
                                }
                            }
                        }
                    }
                }
                Spacer(Modifier.height(2.dp))
            }
        },
        confirmButton = {
            TextButton(onClick = onDismiss) { Text("Done") }
        }
    )
}
